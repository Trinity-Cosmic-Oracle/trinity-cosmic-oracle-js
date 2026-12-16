import { Interface, getAddress } from "ethers";
import { ORACLE_ADDRESS, FAST_LANE_ADDRESS, ORDER_STATES, FAST_LANE_STATES, chainFor } from "./constants.mjs";

export const readInterface = new Interface([
  "function quoteEthFee() view returns (uint256)",
  "function usdFeeMicros() view returns (uint256)",
  "function requests(bytes32) view returns (address payer,bytes32 requestHash,bytes32 paymentId,bytes32 resultHash,uint128 amount,uint64 observedAt,uint64 paidAt,uint64 deliveryDeadline,uint64 challengeUntil,uint8 asset,uint8 state)",
  "event Requested(bytes32 indexed requestId,address indexed payer,bytes32 indexed paymentId,bytes32 requestHash,uint64 paidAt,uint64 deliveryDeadline,uint8 asset,uint256 amount)",
]);
export const fastLaneReadInterface = new Interface([
  "function quoteEthPack(uint256 packCount) view returns (uint256)",
  "function quoteEthSingleDraw() view returns (uint256)",
  "function drawCredits(address account) view returns (uint256)",
  "function verifiedRounds(uint64 round) view returns (bytes32)",
  "function requests(uint256 requestId) view returns (address consumer,uint64 targetRound,uint64 requestedAt,uint64 refundAfter,uint32 callbackGasLimit,uint8 status,uint8 asset,uint128 paidAmount,bytes32 randomWord)",
  "event FastRequestCreated(uint256 indexed requestId,address indexed consumer,uint64 indexed targetRound,uint64 roundPublishTime,uint32 callbackGasLimit,uint64 refundAfter)",
]);
const HASH = /^0x[0-9a-fA-F]{64}$/;
const FAST_ASSET_NAMES = ["Credit", "ETH", "USDC"];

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
const callFast = async (urls, name, args = []) => fastLaneReadInterface.decodeFunctionResult(name,
  await rpcCall(urls, "eth_call", [{ to: FAST_LANE_ADDRESS, data: fastLaneReadInterface.encodeFunctionData(name, args) }, "latest"]));

/** Live price of one Scheduled v2 draw on a chain, read straight from the contract. */
export async function quote({ chain = "base", rpc } = {}) {
  const c = chainFor(chain), urls = urlsFor(c, rpc);
  const [[ethFeeWei], [usdFeeMicros]] = await Promise.all([call(urls, "quoteEthFee"), call(urls, "usdFeeMicros")]);
  return { chain: c.key, chainId: c.chainId, usd: Number(usdFeeMicros) / 1e6, usdFeeMicros, ethFeeWei };
}

/** Live ETH price for Fast Lane v1 (50-draw pack and single draw), read straight from TrinityFastLaneV1. */
export async function quoteFastLane({ chain = "base", packCount = 1, rpc } = {}) {
  const c = chainFor(chain), urls = urlsFor(c, rpc);
  const count = BigInt(packCount);
  if (count < 1n) throw new Error("packCount must be >= 1");
  const [[packEthWei], [singleDrawEthWei]] = await Promise.all([
    callFast(urls, "quoteEthPack", [count]),
    callFast(urls, "quoteEthSingleDraw"),
  ]);
  return {
    chain: c.key, chainId: c.chainId, contract: FAST_LANE_ADDRESS,
    packCount: Number(count), draws: Number(count) * 50,
    packUsd: Number(count) * 2.5, singleDrawUsd: 0.05,
    packEthWei, singleDrawEthWei,
  };
}

/** Read prepaid Fast Lane draw credit balance for an account. */
export async function getFastLaneCredits({ chain = "base", account, rpc } = {}) {
  const c = chainFor(chain), urls = urlsFor(c, rpc);
  const [credits] = await callFast(urls, "drawCredits", [getAddress(account)]);
  return { chain: c.key, chainId: c.chainId, account: getAddress(account), credits };
}

/** Find the Scheduled v2 order a payment transaction placed. Returns null when it placed none. */
export async function requestIdFromPayment({ chain = "base", paymentTx, rpc } = {}) {
  if (!HASH.test(paymentTx ?? "")) throw new Error("paymentTx must be a 0x-prefixed 32-byte hash");
  const c = chainFor(chain);
  const receipt = await rpcCall(urlsFor(c, rpc), "eth_getTransactionReceipt", [paymentTx]);
  const topic = readInterface.getEvent("Requested").topicHash;
  const log = receipt?.status === "0x1" && receipt.logs.find(l =>
    l.address.toLowerCase() === ORACLE_ADDRESS.toLowerCase() && l.topics[0] === topic);
  return log ? log.topics[1].toLowerCase() : null;
}

/** Find the numeric Fast Lane v1 requestId created by a transaction. Returns null when none was created. */
export async function fastLaneRequestIdFromTx({ chain = "base", requestTx, rpc } = {}) {
  if (!HASH.test(requestTx ?? "")) throw new Error("requestTx must be a 0x-prefixed 32-byte hash");
  const c = chainFor(chain);
  const receipt = await rpcCall(urlsFor(c, rpc), "eth_getTransactionReceipt", [requestTx]);
  const topic = fastLaneReadInterface.getEvent("FastRequestCreated").topicHash;
  const log = receipt?.status === "0x1" && receipt.logs.find(l =>
    l.address.toLowerCase() === FAST_LANE_ADDRESS.toLowerCase() && l.topics[0] === topic);
  if (!log) return null;
  return BigInt(fastLaneReadInterface.parseLog(log).args.requestId);
}

/** Read one Scheduled v2 order. `final` is true only after delivery AND after the challenge window closed. */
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

/** Read one Fast Lane v1 request by numeric requestId or requestTx hash. */
export async function getFastLaneOrder({ chain = "base", requestId, requestTx, rpc, nowSeconds = Math.floor(Date.now() / 1000) } = {}) {
  const c = chainFor(chain);
  let id = requestId !== undefined && requestId !== null ? BigInt(requestId) : null;
  if (id === null) {
    if (!requestTx) throw new Error("give numeric requestId or 0x requestTx");
    id = await fastLaneRequestIdFromTx({ chain, requestTx, rpc });
    if (id === null) return { chain: c.key, chainId: c.chainId, found: false, reason: "that transaction did not emit FastRequestCreated" };
  }
  const r = await callFast(urlsFor(c, rpc), "requests", [id]);
  const statusNum = Number(r.status);
  if (statusNum === 0) return { chain: c.key, chainId: c.chainId, found: false, requestId: id.toString(), reason: "no Fast Lane request with that id" };
  const fulfilled = statusNum === 2;
  const refundAfter = Number(r.refundAfter);
  return {
    chain: c.key, chainId: c.chainId, found: true, requestId: id.toString(),
    status: FAST_LANE_STATES[statusNum] ?? String(statusNum),
    consumer: getAddress(r.consumer),
    targetRound: Number(r.targetRound),
    requestedAt: Number(r.requestedAt),
    refundAfter,
    callbackGasLimit: Number(r.callbackGasLimit),
    asset: FAST_ASSET_NAMES[Number(r.asset)] ?? "Credit",
    paidAmount: r.paidAmount,
    randomWord: fulfilled ? r.randomWord.toLowerCase() : null,
    refundable: statusNum === 1 && nowSeconds >= refundAfter,
    explorer: `${c.explorer}/address/${FAST_LANE_ADDRESS}`,
  };
}
