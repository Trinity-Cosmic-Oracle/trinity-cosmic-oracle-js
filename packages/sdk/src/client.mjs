/** ethers v6 client for placing and managing orders. Nothing here holds or asks for keys:
 * you pass your own ethers Signer (wallet, browser wallet, smart account...). */
import { Contract, Signature, getAddress, hexlify, isHexString } from "ethers";
import { ORACLE_ADDRESS, SOURCE_TERMS_HASH, DEFAULT_DEADLINE_SECONDS, ORDER_STATES, chainFor } from "./constants.mjs";

export const ORACLE_HUMAN_ABI = Object.freeze([
  "function serviceChainId() view returns (uint256)",
  "function usdc() view returns (address)",
  "function usdFeeMicros() view returns (uint256)",
  "function quoteEthFee() view returns (uint256)",
  "function ethUsdMicros() view returns (uint256 price,bool fromPool)",
  "function request(bytes32 nonce,bytes32 requestHash,uint64 deadline) payable returns (bytes32)",
  "function requestWithUsdc(bytes32 nonce,bytes32 requestHash,uint64 deadline) returns (bytes32)",
  "function requestWithUsdcPermit(bytes32 nonce,bytes32 requestHash,uint64 deadline,uint256 permitDeadline,uint8 v,bytes32 r,bytes32 s) returns (bytes32)",
  "function requestFromCredit(uint8 asset,bytes32 nonce,bytes32 requestHash,uint64 deadline) returns (bytes32)",
  "function depositEth() payable",
  "function depositUsdc(uint256 amount)",
  "function claimRefund(bytes32 requestId)",
  "function withdrawCredit(uint8 asset,uint256 amount)",
  "function requests(bytes32 requestId) view returns (address payer,bytes32 requestHash,bytes32 paymentId,bytes32 resultHash,uint128 amount,uint64 observedAt,uint64 paidAt,uint64 deliveryDeadline,uint64 challengeUntil,uint8 asset,uint8 state)",
  "event Requested(bytes32 indexed requestId,address indexed payer,bytes32 indexed paymentId,bytes32 requestHash,uint64 paidAt,uint64 deliveryDeadline,uint8 asset,uint256 amount)",
]);
const USDC_ABI = [
  "function allowance(address,address) view returns (uint256)", "function approve(address,uint256) returns (bool)",
  "function name() view returns (string)", "function version() view returns (string)",
  "function nonces(address) view returns (uint256)",
];
const randomNonce = () => hexlify(globalThis.crypto.getRandomValues(new Uint8Array(32)));

/** Connect to the live contract on the signer's (or provider's) chain and check it is Base or Arbitrum One. */
export async function connectOracle({ signer, provider, address = ORACLE_ADDRESS } = {}) {
  const runner = signer ?? provider;
  if (!runner) throw new Error("pass an ethers signer (to pay) or provider (to read)");
  const net = await (runner.provider ?? runner).getNetwork();
  const chain = chainFor(net.chainId);
  const oracle = new Contract(getAddress(address), ORACLE_HUMAN_ABI, runner);
  if (await oracle.serviceChainId() !== BigInt(chain.chainId)) throw new Error("contract chain id mismatch");
  return { oracle, chain };
}
function args(o, block) {
  const nonce = o.nonce ?? randomNonce();
  if (!isHexString(nonce, 32) || BigInt(nonce) === 0n) throw new Error("nonce must be a nonzero bytes32");
  const deadline = o.deadline ?? (block + (o.deadlineSeconds ?? DEFAULT_DEADLINE_SECONDS));
  return [nonce, SOURCE_TERMS_HASH, deadline];
}
async function chainTime(oracle) {
  const blk = await oracle.runner.provider.getBlock("latest");
  return Number(blk.timestamp);
}
async function placed(oracle, tx) {
  const receipt = await tx.wait();
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== oracle.target.toLowerCase()) continue;
    let ev; try { ev = oracle.interface.parseLog(log); } catch { continue; }
    if (ev?.name === "Requested") return { requestId: ev.args.requestId, paymentTx: tx.hash, deadline: Number(ev.args.deliveryDeadline), receipt };
  }
  throw new Error("transaction succeeded but placed no order");
}
async function approveIfNeeded(oracle, signer, amount) {
  const token = new Contract(await oracle.usdc(), USDC_ABI, signer);
  if (await token.allowance(await signer.getAddress(), oracle.target) < amount)
    await (await token.approve(oracle.target, amount)).wait();
}

/** Pay the $2.50 fee in ETH (quote + 2% buffer; the excess becomes your withdrawable credit). */
export async function requestWithEth(options) {
  const { oracle } = await connectOracle(options);
  const fee = await oracle.quoteEthFee();
  return placed(oracle, await oracle.request(...args(options, await chainTime(oracle)), { value: (fee * 102n + 99n) / 100n }));
}
/** Pay the $2.50 fee in USDC (approves the exact fee first if needed). */
export async function requestWithUsdc(options) {
  const { oracle } = await connectOracle(options);
  await approveIfNeeded(oracle, options.signer, await oracle.usdFeeMicros());
  return placed(oracle, await oracle.requestWithUsdc(...args(options, await chainTime(oracle))));
}
/** Pay in USDC with an EIP-2612 permit signature instead of a separate approve transaction. */
export async function requestWithUsdcPermit(options) {
  const { oracle, chain } = await connectOracle(options);
  const now = await chainTime(oracle), permitDeadline = options.permitDeadline ?? now + 600;
  const token = new Contract(await oracle.usdc(), USDC_ABI, options.signer);
  const owner = await options.signer.getAddress();
  const [name, version, nonce, value] = await Promise.all([token.name(), token.version(), token.nonces(owner), oracle.usdFeeMicros()]);
  const sig = Signature.from(await options.signer.signTypedData(
    { name, version, chainId: chain.chainId, verifyingContract: token.target },
    { Permit: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" },
      { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" }] },
    { owner, spender: oracle.target, value, nonce, deadline: permitDeadline }));
  return placed(oracle, await oracle.requestWithUsdcPermit(...args(options, now), permitDeadline, sig.v, sig.r, sig.s));
}
/** Pay from prepaid credit (asset 0 = ETH, 1 = USDC). Fund it with depositEth / depositUsdc. */
export async function requestFromCredit(options) {
  const { oracle } = await connectOracle(options);
  return placed(oracle, await oracle.requestFromCredit(options.asset ?? 0, ...args(options, await chainTime(oracle))));
}
export async function depositEth(options) {
  const { oracle } = await connectOracle(options);
  return (await oracle.depositEth({ value: options.amount })).wait();
}
export async function depositUsdc(options) {
  const { oracle } = await connectOracle(options);
  await approveIfNeeded(oracle, options.signer, BigInt(options.amount));
  return (await oracle.depositUsdc(options.amount)).wait();
}
/** Take back the fee of a refunded or overdue order. Only the payer receives the money. */
export async function claimRefund(options) {
  const { oracle } = await connectOracle(options);
  return (await oracle.claimRefund(options.requestId)).wait();
}
export async function withdrawCredit(options) {
  const { oracle } = await connectOracle(options);
  return (await oracle.withdrawCredit(options.asset, options.amount)).wait();
}
/** Read an order through your own provider. `final` = delivered and past the challenge window. */
export async function readOrder(options) {
  const { oracle } = await connectOracle(options);
  const [r, now] = await Promise.all([oracle.requests(options.requestId), chainTime(oracle)]);
  const delivered = r.state === 2n || r.state === 4n;
  return { state: ORDER_STATES[Number(r.state)], result: delivered ? r.resultHash : null,
    challengeUntil: Number(r.challengeUntil), final: delivered && now > Number(r.challengeUntil),
    payer: r.payer, asset: Number(r.asset) === 1 ? "USDC" : "ETH", amount: r.amount, deliveryDeadline: Number(r.deliveryDeadline) };
}
