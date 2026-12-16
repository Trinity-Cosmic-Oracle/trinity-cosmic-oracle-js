/** ethers v6 client for placing and managing Scheduled v2 and Fast Lane v1 orders.
 * Nothing here holds or asks for keys: you pass your own ethers Signer. */
import { Contract, Signature, getAddress, hexlify, isHexString } from "ethers";
import {
  ORACLE_ADDRESS, FAST_LANE_ADDRESS, SOURCE_TERMS_HASH, DEFAULT_DEADLINE_SECONDS,
  ORDER_STATES, FAST_LANE_STATES, FAST_LANE_MAX_CALLBACK_GAS, FAST_LANE_PACK_USD_MICROS,
  FAST_LANE_DRAW_USD_MICROS, chainFor,
} from "./constants.mjs";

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

export const FAST_LANE_HUMAN_ABI = Object.freeze([
  "function serviceChainId() view returns (uint256)",
  "function usdc() view returns (address)",
  "function acceptingRequests() view returns (bool)",
  "function PACK_DRAWS() view returns (uint256)",
  "function PACK_USD_MICROS() view returns (uint256)",
  "function DRAW_USD_MICROS() view returns (uint256)",
  "function MAX_CALLBACK_GAS_LIMIT() view returns (uint32)",
  "function REFUND_DELAY() view returns (uint64)",
  "function ethUsdMicros() view returns (uint256 price,bool fromPool)",
  "function quoteEthPack(uint256 packCount) view returns (uint256 feeWei)",
  "function quoteEthSingleDraw() view returns (uint256 feeWei)",
  "function drawCredits(address account) view returns (uint256)",
  "function ethRefundCredit(address account) view returns (uint256)",
  "function usdcRefundCredit(address account) view returns (uint256)",
  "function verifiedRounds(uint64 round) view returns (bytes32)",
  "function requests(uint256 requestId) view returns (address consumer,uint64 targetRound,uint64 requestedAt,uint64 refundAfter,uint32 callbackGasLimit,uint8 status,uint8 asset,uint128 paidAmount,bytes32 randomWord)",
  "function buyPackWithEth(uint256 packCount) payable",
  "function buyPackWithUsdc(uint256 packCount)",
  "function buyPackWithUsdcPermit(uint256 packCount,uint256 permitDeadline,uint8 v,bytes32 r,bytes32 s)",
  "function requestFast(uint32 callbackGasLimit) returns (uint256 requestId)",
  "function requestFastWithEth(uint32 callbackGasLimit) payable returns (uint256 requestId)",
  "function requestFastWithUsdc(uint32 callbackGasLimit) returns (uint256 requestId)",
  "function claimFastRefund(uint256 requestId)",
  "function withdrawRefundCredit(uint8 asset,uint256 amount)",
  "event PackPurchased(address indexed buyer,uint256 packCount,uint256 drawsAdded,uint8 asset,uint256 amountPaid)",
  "event FastRequestCreated(uint256 indexed requestId,address indexed consumer,uint64 indexed targetRound,uint64 roundPublishTime,uint32 callbackGasLimit,uint64 refundAfter)",
  "event FastRequestFulfilled(uint256 indexed requestId,address indexed consumer,uint64 indexed round,bytes32 randomWord)",
  "event FastRefunded(uint256 indexed requestId,address indexed consumer,uint8 asset,uint256 amount)",
]);

const USDC_ABI = [
  "function allowance(address,address) view returns (uint256)", "function approve(address,uint256) returns (bool)",
  "function name() view returns (string)", "function version() view returns (string)",
  "function nonces(address) view returns (uint256)",
];
const randomNonce = () => hexlify(globalThis.crypto.getRandomValues(new Uint8Array(32)));

/** Connect to the live Scheduled v2 contract on the signer's (or provider's) chain. */
export async function connectOracle({ signer, provider, address = ORACLE_ADDRESS } = {}) {
  const runner = signer ?? provider;
  if (!runner) throw new Error("pass an ethers signer (to pay) or provider (to read)");
  const net = await (runner.provider ?? runner).getNetwork();
  const chain = chainFor(net.chainId);
  const oracle = new Contract(getAddress(address), ORACLE_HUMAN_ABI, runner);
  if (await oracle.serviceChainId() !== BigInt(chain.chainId)) throw new Error("contract chain id mismatch");
  return { oracle, chain };
}

/** Connect to the live Fast Lane v1 contract on the signer's (or provider's) chain. */
export async function connectFastLane({ signer, provider, address = FAST_LANE_ADDRESS } = {}) {
  const runner = signer ?? provider;
  if (!runner) throw new Error("pass an ethers signer (to pay) or provider (to read)");
  const net = await (runner.provider ?? runner).getNetwork();
  const chain = chainFor(net.chainId);
  const fastLane = new Contract(getAddress(address), FAST_LANE_HUMAN_ABI, runner);
  if (await fastLane.serviceChainId() !== BigInt(chain.chainId)) throw new Error("contract chain id mismatch");
  return { fastLane, chain };
}

function args(o, block) {
  const nonce = o.nonce ?? randomNonce();
  if (!isHexString(nonce, 32) || BigInt(nonce) === 0n) throw new Error("nonce must be a nonzero bytes32");
  const deadline = o.deadline ?? (block + (o.deadlineSeconds ?? DEFAULT_DEADLINE_SECONDS));
  return [nonce, SOURCE_TERMS_HASH, deadline];
}
async function chainTime(contract) {
  const blk = await contract.runner.provider.getBlock("latest");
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
async function placedFast(fastLane, tx) {
  const receipt = await tx.wait();
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== fastLane.target.toLowerCase()) continue;
    let ev; try { ev = fastLane.interface.parseLog(log); } catch { continue; }
    if (ev?.name === "FastRequestCreated") {
      return {
        requestId: ev.args.requestId.toString(),
        requestTx: tx.hash,
        targetRound: Number(ev.args.targetRound),
        roundPublishTime: Number(ev.args.roundPublishTime),
        refundAfter: Number(ev.args.refundAfter),
        receipt,
      };
    }
  }
  throw new Error("transaction succeeded but emitted no FastRequestCreated event");
}
async function approveIfNeeded(contract, signer, amount) {
  const token = new Contract(await contract.usdc(), USDC_ABI, signer);
  if (await token.allowance(await signer.getAddress(), contract.target) < amount)
    await (await token.approve(contract.target, amount)).wait();
}
function checkGasLimit(gasLimit) {
  const g = gasLimit ?? 0;
  if (!Number.isInteger(g) || g < 0 || g > FAST_LANE_MAX_CALLBACK_GAS) {
    throw new Error(`callbackGasLimit must be an integer between 0 and ${FAST_LANE_MAX_CALLBACK_GAS}`);
  }
  return g;
}

/** Pay the $2.50 Scheduled v2 fee in ETH (quote + 2% buffer; excess becomes withdrawable credit). */
export async function requestWithEth(options) {
  const { oracle } = await connectOracle(options);
  const fee = await oracle.quoteEthFee();
  return placed(oracle, await oracle.request(...args(options, await chainTime(oracle)), { value: (fee * 102n + 99n) / 100n }));
}
/** Pay the $2.50 Scheduled v2 fee in USDC (approves the exact fee first if needed). */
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
/** Take back the fee of a refunded or overdue Scheduled v2 order. Only the payer receives the money. */
export async function claimRefund(options) {
  const { oracle } = await connectOracle(options);
  return (await oracle.claimRefund(options.requestId)).wait();
}
export async function withdrawCredit(options) {
  const { oracle } = await connectOracle(options);
  return (await oracle.withdrawCredit(options.asset, options.amount)).wait();
}
/** Read a Scheduled v2 order through your own provider. `final` = delivered and past the challenge window. */
export async function readOrder(options) {
  const { oracle } = await connectOracle(options);
  const [r, now] = await Promise.all([oracle.requests(options.requestId), chainTime(oracle)]);
  const delivered = r.state === 2n || r.state === 4n;
  return { state: ORDER_STATES[Number(r.state)], result: delivered ? r.resultHash : null,
    challengeUntil: Number(r.challengeUntil), final: delivered && now > Number(r.challengeUntil),
    payer: r.payer, asset: Number(r.asset) === 1 ? "USDC" : "ETH", amount: r.amount, deliveryDeadline: Number(r.deliveryDeadline) };
}

// ---- Fast Lane v1 helpers (50-draw $2.50 packs / $0.05 single draws) ----

/** Buy one or more 50-draw Fast Lane packs ($2.50 each) in ETH (quote + 2% buffer; excess becomes refund credit). */
export async function buyFastLanePackWithEth(options) {
  const packCount = BigInt(options.packCount ?? 1);
  if (packCount < 1n) throw new Error("packCount must be >= 1");
  const { fastLane } = await connectFastLane(options);
  const fee = await fastLane.quoteEthPack(packCount);
  const receipt = await (await fastLane.buyPackWithEth(packCount, { value: (fee * 102n + 99n) / 100n })).wait();
  return { packCount: Number(packCount), drawsAdded: Number(packCount) * 50, txHash: receipt.hash, receipt };
}
/** Buy one or more 50-draw Fast Lane packs ($2.50 each) in Circle USDC. */
export async function buyFastLanePackWithUsdc(options) {
  const packCount = BigInt(options.packCount ?? 1);
  if (packCount < 1n) throw new Error("packCount must be >= 1");
  const { fastLane } = await connectFastLane(options);
  await approveIfNeeded(fastLane, options.signer, packCount * FAST_LANE_PACK_USD_MICROS);
  const receipt = await (await fastLane.buyPackWithUsdc(packCount)).wait();
  return { packCount: Number(packCount), drawsAdded: Number(packCount) * 50, txHash: receipt.hash, receipt };
}
/** Buy 50-draw Fast Lane packs in USDC with an EIP-2612 permit signature. */
export async function buyFastLanePackWithUsdcPermit(options) {
  const packCount = BigInt(options.packCount ?? 1);
  if (packCount < 1n) throw new Error("packCount must be >= 1");
  const { fastLane, chain } = await connectFastLane(options);
  const now = await chainTime(fastLane), permitDeadline = options.permitDeadline ?? now + 600;
  const token = new Contract(await fastLane.usdc(), USDC_ABI, options.signer);
  const owner = await options.signer.getAddress();
  const value = packCount * FAST_LANE_PACK_USD_MICROS;
  const [name, version, nonce] = await Promise.all([token.name(), token.version(), token.nonces(owner)]);
  const sig = Signature.from(await options.signer.signTypedData(
    { name, version, chainId: chain.chainId, verifyingContract: token.target },
    { Permit: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" },
      { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" }] },
    { owner, spender: fastLane.target, value, nonce, deadline: permitDeadline }));
  const receipt = await (await fastLane.buyPackWithUsdcPermit(packCount, permitDeadline, sig.v, sig.r, sig.s)).wait();
  return { packCount: Number(packCount), drawsAdded: Number(packCount) * 50, txHash: receipt.hash, receipt };
}
/** Request 1 Fast Lane draw using 1 prepaid credit. Pass callbackGasLimit=0 for pull-only EOA reads (max 150000). */
export async function requestFast(options) {
  const { fastLane } = await connectFastLane(options);
  return placedFast(fastLane, await fastLane.requestFast(checkGasLimit(options.callbackGasLimit)));
}
/** Request 1 Fast Lane draw paying $0.05 directly in ETH (+2% buffer). */
export async function requestFastWithEth(options) {
  const { fastLane } = await connectFastLane(options);
  const fee = await fastLane.quoteEthSingleDraw();
  return placedFast(fastLane, await fastLane.requestFastWithEth(checkGasLimit(options.callbackGasLimit), { value: (fee * 102n + 99n) / 100n }));
}
/** Request 1 Fast Lane draw paying $0.05 directly in Circle USDC. */
export async function requestFastWithUsdc(options) {
  const { fastLane } = await connectFastLane(options);
  await approveIfNeeded(fastLane, options.signer, FAST_LANE_DRAW_USD_MICROS);
  return placedFast(fastLane, await fastLane.requestFastWithUsdc(checkGasLimit(options.callbackGasLimit)));
}
/** Claim automatic 3-minute refund for an unfulfilled Fast Lane draw. */
export async function claimFastRefund(options) {
  const { fastLane } = await connectFastLane(options);
  return (await fastLane.claimFastRefund(BigInt(options.requestId))).wait();
}
/** Withdraw ETH (asset=1) or USDC (asset=2) overpayment/refund credit from Fast Lane. */
export async function withdrawFastRefundCredit(options) {
  const { fastLane } = await connectFastLane(options);
  return (await fastLane.withdrawRefundCredit(options.asset, BigInt(options.amount))).wait();
}
/** Read one Fast Lane v1 request through your own ethers provider. */
export async function readFastLaneRequest(options) {
  const { fastLane } = await connectFastLane(options);
  const [r, now] = await Promise.all([fastLane.requests(BigInt(options.requestId)), chainTime(fastLane)]);
  const statusNum = Number(r.status);
  const fulfilled = statusNum === 2;
  return {
    status: FAST_LANE_STATES[statusNum] ?? String(statusNum),
    consumer: getAddress(r.consumer),
    targetRound: Number(r.targetRound),
    requestedAt: Number(r.requestedAt),
    refundAfter: Number(r.refundAfter),
    callbackGasLimit: Number(r.callbackGasLimit),
    randomWord: fulfilled ? r.randomWord.toLowerCase() : null,
    refundable: statusNum === 1 && now >= Number(r.refundAfter),
  };
}
