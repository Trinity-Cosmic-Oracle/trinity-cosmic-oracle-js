import { Interface } from "ethers";
import { ORACLE_ADDRESS, ORDER_STATES, chainFor } from "./constants.mjs";

export const readInterface = new Interface([
  "function quoteEthFee() view returns (uint256)",
  "function usdFeeMicros() view returns (uint256)",
  "function requests(bytes32) view returns (address payer,bytes32 requestHash,bytes32 paymentId,bytes32 resultHash,uint128 amount,uint64 observedAt,uint64 paidAt,uint64 deliveryDeadline,uint64 challengeUntil,uint8 asset,uint8 state)",
  "event Requested(bytes32 indexed requestId,address indexed payer,bytes32 indexed paymentId,bytes32 requestHash,uint64 paidAt,uint64 deliveryDeadline,uint8 asset,uint256 amount)",
]);
const HASH = /^0x[0-9a-fA-F]{64}$/;

/** Minimal JSON-RPC over fetch. Tries each URL in turn; no API keys, no Trinity servers. */
export async function rpcCall(urls, method, params, { timeoutMs = 10000 } = {}) {
  let last;
  for (const url of urls) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(timeoutMs) });
      const j = await r.json();
      if (j.error) throw new Error(j.error.message);
      return j.result;
    } catch (e) { last = e; }
  }
  throw last ?? new Error("RPC_UNAVAILABLE");
}
const urlsFor = (chain, rpc) => rpc ? [].concat(rpc) : chain.rpc;
const call = async (urls, name, args = []) => readInterface.decodeFunctionResult(name,
  await rpcCall(urls, "eth_call", [{ to: ORACLE_ADDRESS, data: readInterface.encodeFunctionData(name, args) }, "latest"]));

/** Live price of one draw on a chain, read straight from the contract. */
export async function quote({ chain = "base", rpc } = {}) {
  const c = chainFor(chain), urls = urlsFor(c, rpc);
  const [[ethFeeWei], [usdFeeMicros]] = await Promise.all([call(urls, "quoteEthFee"), call(urls, "usdFeeMicros")]);
  return { chain: c.key, chainId: c.chainId, usd: Number(usdFeeMicros) / 1e6, usdFeeMicros, ethFeeWei };
}

/** Find the order a payment transaction placed. Returns null when it placed none. */
export async function requestIdFromPayment({ chain = "base", paymentTx, rpc } = {}) {
  if (!HASH.test(paymentTx ?? "")) throw new Error("paymentTx must be a 0x-prefixed 32-byte hash");
  const c = chainFor(chain);
  const receipt = await rpcCall(urlsFor(c, rpc), "eth_getTransactionReceipt", [paymentTx]);
  const topic = readInterface.getEvent("Requested").topicHash;
  const log = receipt?.status === "0x1" && receipt.logs.find(l =>
    l.address.toLowerCase() === ORACLE_ADDRESS.toLowerCase() && l.topics[0] === topic);
  return log ? log.topics[1].toLowerCase() : null;
}

/** Read one order. `final` is true only after delivery AND after the challenge window closed. */
export async function getOrder({ chain = "base", requestId, paymentTx, rpc, nowSeconds = Math.floor(Date.now() / 1000) } = {}) {
  const c = chainFor(chain);
  const id = requestId ?? await requestIdFromPayment({ chain, paymentTx, rpc });
  if (!id) return { chain: c.key, chainId: c.chainId, found: false, reason: "that transaction did not place a Trinity Cosmic Oracle order" };
  if (!HASH.test(id)) throw new Error("requestId must be a 0x-prefixed 32-byte hash");
  const r = await call(urlsFor(c, rpc), "requests", [id]);
  const state = Number(r.state);
  if (state === 0) return { chain: c.key, chainId: c.chainId, found: false, requestId: id, reason: "no order with that request id" };
  const delivered = state === 2 || state === 4;
  const challengeUntil = Number(r.challengeUntil);
  return {
    chain: c.key, chainId: c.chainId, found: true, requestId: id.toLowerCase(),
    state: ORDER_STATES[state], payer: r.payer, requestHash: r.requestHash, paymentId: r.paymentId,
    asset: Number(r.asset) === 1 ? "USDC" : "ETH", amount: r.amount,
    paidAt: Number(r.paidAt), deliveryDeadline: Number(r.deliveryDeadline),
    result: delivered ? r.resultHash.toLowerCase() : null,
    challengeUntil: delivered ? challengeUntil : null,
    final: delivered && nowSeconds > challengeUntil,
    refundable: state === 3 || (state === 1 && nowSeconds > Number(r.deliveryDeadline)),
    explorer: `${c.explorer}/address/${ORACLE_ADDRESS}`,
  };
}
