/** Seed Anchor: anchor a provably fair server seed to one Trinity Cosmic Oracle draw.
 *
 * The rule (frozen; every past anchor depends on these exact bytes):
 *   commitment = "0x" + SHA-256(utf8(serverSeed))           -> publish it; it is also the order nonce
 *   gameSeed   = HMAC-SHA256(key = utf8(serverSeed),
 *                            message = utf8(lowercase 0x resultHash))   -> use only after challengeUntil
 * The contract stores paymentId = keccak256(abi.encode(keccak256("TRINITY_ORACLE_V2"), chainId,
 * contract, payer, nonce, requestHash)), so anyone can tie a revealed seed to its on-chain order. */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { AbiCoder, Contract, Interface, getAddress, keccak256, toUtf8Bytes } from "ethers";

export const ORACLE_ADDRESS = "0xf6D7335C95239DD697518e575cb0caFD5560099c";
export const SOURCE_TERMS_HASH = "0x3d823e84110f9acee2dc0c0108d24732c8817cff92d838b32ac7e61bcd02f083";
export const DEFAULT_DEADLINE_SECONDS = 1020;
export const CHAINS = Object.freeze({
  base: Object.freeze({ key: "base", chainId: 8453, rpc: Object.freeze(["https://base-rpc.publicnode.com", "https://mainnet.base.org"]) }),
  arbitrum: Object.freeze({ key: "arbitrum", chainId: 42161, rpc: Object.freeze(["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"]) }),
});
const DOMAIN = keccak256(toUtf8Bytes("TRINITY_ORACLE_V2"));
const HASH = /^0x[0-9a-f]{64}$/i;
const abi = new Interface([
  "function quoteEthFee() view returns (uint256)",
  "function usdFeeMicros() view returns (uint256)",
  "function usdc() view returns (address)",
  "function request(bytes32 nonce,bytes32 requestHash,uint64 deadline) payable returns (bytes32)",
  "function requestWithUsdc(bytes32 nonce,bytes32 requestHash,uint64 deadline) returns (bytes32)",
  "function requests(bytes32) view returns (address payer,bytes32 requestHash,bytes32 paymentId,bytes32 resultHash,uint128 amount,uint64 observedAt,uint64 paidAt,uint64 deliveryDeadline,uint64 challengeUntil,uint8 asset,uint8 state)",
  "event Requested(bytes32 indexed requestId,address indexed payer,bytes32 indexed paymentId,bytes32 requestHash,uint64 paidAt,uint64 deliveryDeadline,uint8 asset,uint256 amount)",
]);

export function chainFor(input) {
  const s = String(input ?? "").toLowerCase().trim();
  if (s === "base" || s === "8453") return CHAINS.base;
  if (s === "arbitrum" || s === "arbitrum-one" || s === "42161") return CHAINS.arbitrum;
  throw new Error(`Unsupported chain "${input}": use base (8453) or arbitrum (42161)`);
}
const seedText = serverSeed => {
  if (typeof serverSeed !== "string" || serverSeed.length === 0) throw new Error("serverSeed must be a non-empty string");
  return serverSeed;
};
const resultText = resultHash => {
  if (typeof resultHash !== "string" || !HASH.test(resultHash)) throw new Error("resultHash must be a 0x-prefixed 32-byte hex value");
  return resultHash.toLowerCase();
};

// ------------------------------------------------------------------ pure, offline

/** A fresh 32-byte server seed as 64 hex characters. */
export const newServerSeed = () => randomBytes(32).toString("hex");
/** Public commitment and order nonce: "0x" + SHA-256(utf8(serverSeed)). */
export const commitmentFor = serverSeed => "0x" + createHash("sha256").update(seedText(serverSeed), "utf8").digest("hex");
/** The game seed nobody could choose: HMAC-SHA256(key = serverSeed, message = lowercase 0x resultHash), hex. */
export const anchoredSeed = (serverSeed, resultHash) =>
  createHmac("sha256", Buffer.from(seedText(serverSeed), "utf8")).update(resultText(resultHash), "utf8").digest("hex");
/** The paymentId the contract stores for an order placed by `payer` with this commitment as nonce. */
export function paymentIdFor({ chainId, payer, commitment, requestHash = SOURCE_TERMS_HASH, contract = ORACLE_ADDRESS }) {
  return keccak256(AbiCoder.defaultAbiCoder().encode(["bytes32", "uint256", "address", "address", "bytes32", "bytes32"],
    [DOMAIN, BigInt(chainFor(chainId).chainId), getAddress(contract), getAddress(payer), commitment, requestHash])).toLowerCase();
}

/**
 * Offline check of a revealed seed. No network calls.
 * Always: recomputes the commitment and the game seed.
 * Optional: compares a published commitment, a claimed game seed, and (with chainId + payer + paymentId)
 * proves the seed belongs to that exact on-chain order.
 */
export function verifyAnchoredSeed({ serverSeed, resultHash, commitment, gameSeed, chainId, payer, paymentId }) {
  const c = commitmentFor(serverSeed), g = anchoredSeed(serverSeed, resultHash);
  const checks = {};
  if (commitment != null) checks.commitment = c === String(commitment).toLowerCase();
  if (gameSeed != null) checks.gameSeed = g === String(gameSeed).toLowerCase().replace(/^0x/, "");
  if (paymentId != null) {
    if (chainId == null || payer == null) throw new Error("paymentId check needs chainId and payer");
    checks.paymentId = paymentIdFor({ chainId, payer, commitment: c }) === String(paymentId).toLowerCase();
  }
  return { ok: Object.values(checks).every(Boolean), checks, commitment: c, gameSeed: g };
}

// ------------------------------------------------------------------ crash hash chains

const sha = s => createHash("sha256").update(s).digest("hex");
/** Bustabit-style chain: chain[0] is played first; each game hash is sha256 of the next one. */
export function buildCrashChain(secret, length) {
  if (!Number.isInteger(length) || length < 1) throw new Error("length must be a positive integer");
  const chain = [sha(seedText(secret))];
  for (let i = 1; i < length; i++) chain.push(sha(chain[i - 1]));
  return chain.reverse();
}
/** Terminating hash of a chain (publish before anchoring) and its anchor commitment. */
export function crashChainCommitment(chain) {
  const terminatingHash = sha(chain[0]);
  return { terminatingHash, commitment: commitmentFor(terminatingHash) };
}
/** Illustrative crash point salted with the anchored result. Keep your own formula and house edge. */
export function crashPoint(gameHash, resultHash) {
  const h = createHmac("sha256", gameHash).update(resultText(resultHash)).digest("hex");
  const n = parseInt(h.slice(0, 13), 16), e = 2 ** 52;
  return Math.floor((100 * e - n) / (e - n)) / 100;
}

// ------------------------------------------------------------------ online

async function rpcCall(urls, method, params) {
  let last;
  for (const url of urls) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(10000) });
      const j = await r.json();
      if (j.error) throw new Error(j.error.message);
      return j.result;
    } catch (e) { last = e; }
  }
  throw last ?? new Error("RPC_UNAVAILABLE");
}

/** Read an anchor's order from public RPCs by payment transaction or request id. */
export async function readAnchor({ chain = "base", paymentTx, requestId, rpc, nowSeconds = Math.floor(Date.now() / 1000) }) {
  const c = chainFor(chain), urls = rpc ? [].concat(rpc) : c.rpc;
  let id = requestId;
  if (!id) {
    if (!HASH.test(paymentTx ?? "")) throw new Error("give paymentTx or requestId (0x-prefixed 32-byte hex)");
    const receipt = await rpcCall(urls, "eth_getTransactionReceipt", [paymentTx]);
    const log = receipt?.status === "0x1" && receipt.logs.find(l => l.address.toLowerCase() === ORACLE_ADDRESS.toLowerCase()
      && l.topics[0] === abi.getEvent("Requested").topicHash);
    if (!log) return { found: false, chain: c.key, reason: "that transaction did not place a Trinity Cosmic Oracle order" };
    id = log.topics[1];
  }
  const r = abi.decodeFunctionResult("requests", await rpcCall(urls, "eth_call",
    [{ to: ORACLE_ADDRESS, data: abi.encodeFunctionData("requests", [id]) }, "latest"]));
  const state = Number(r.state), delivered = state === 2 || state === 4;
  if (state === 0) return { found: false, chain: c.key, requestId: id, reason: "no order with that request id" };
  return { found: true, chain: c.key, chainId: c.chainId, requestId: id.toLowerCase(), payer: getAddress(r.payer),
    paymentId: r.paymentId.toLowerCase(), requestHash: r.requestHash.toLowerCase(),
    resultHash: delivered ? r.resultHash.toLowerCase() : null, challengeUntil: delivered ? Number(r.challengeUntil) : null,
    final: delivered && nowSeconds > Number(r.challengeUntil), failed: state === 3 || state === 5,
    deliveryDeadline: Number(r.deliveryDeadline) };
}

/** Online check: the order exists, its nonce is this seed's commitment, it is final, and the game seed. */
export async function checkAnchor({ chain = "base", paymentTx, requestId, serverSeed, rpc }) {
  const a = await readAnchor({ chain, paymentTx, requestId, rpc });
  if (!a.found) return { ok: false, ...a };
  const commitment = commitmentFor(serverSeed);
  const boundToSeed = paymentIdFor({ chainId: a.chainId, payer: a.payer, commitment, requestHash: a.requestHash }) === a.paymentId;
  const termsOk = a.requestHash === SOURCE_TERMS_HASH;
  return { ok: boundToSeed && termsOk && a.final, boundToSeed, termsOk, final: a.final, commitment,
    gameSeed: a.final ? anchoredSeed(serverSeed, a.resultHash) : null, order: a };
}

/**
 * Place one anchor with your own ethers v6 signer ($2.50 in ETH or USDC, plus gas).
 * Returns { serverSeed, commitment, requestId, paymentTx, chainId }. Keep serverSeed secret until you retire it;
 * publish commitment, requestId and paymentTx immediately.
 */
export async function anchorSeed({ signer, serverSeed = newServerSeed(), pay = "eth", deadlineSeconds = DEFAULT_DEADLINE_SECONDS }) {
  if (!signer?.provider) throw new Error("anchorSeed needs an ethers v6 signer connected to Base or Arbitrum One");
  const c = chainFor((await signer.provider.getNetwork()).chainId);
  const oracle = new Contract(ORACLE_ADDRESS, abi, signer);
  const commitment = commitmentFor(serverSeed);
  const now = Number((await signer.provider.getBlock("latest")).timestamp);
  let tx;
  if (pay === "usdc") {
    const fee = await oracle.usdFeeMicros();
    const token = new Contract(await oracle.usdc(), ["function allowance(address,address) view returns (uint256)", "function approve(address,uint256) returns (bool)"], signer);
    if (await token.allowance(await signer.getAddress(), ORACLE_ADDRESS) < fee) await (await token.approve(ORACLE_ADDRESS, fee)).wait();
    tx = await oracle.requestWithUsdc(commitment, SOURCE_TERMS_HASH, now + deadlineSeconds);
  } else if (pay === "eth") {
    const fee = await oracle.quoteEthFee();
    tx = await oracle.request(commitment, SOURCE_TERMS_HASH, now + deadlineSeconds, { value: (fee * 102n + 99n) / 100n });
  } else throw new Error('pay must be "eth" or "usdc"');
  const receipt = await tx.wait();
  const ev = receipt.logs.map(l => { try { return l.address.toLowerCase() === ORACLE_ADDRESS.toLowerCase() ? abi.parseLog(l) : null; } catch { return null; } })
    .find(e => e?.name === "Requested");
  if (!ev) throw new Error("transaction succeeded but placed no order");
  return { serverSeed, commitment, requestId: ev.args.requestId.toLowerCase(), paymentTx: tx.hash, chainId: c.chainId };
}

/** Poll until the anchor is final (delivered and past its challenge window), then return the game seed. */
export async function waitForAnchor({ chain = "base", requestId, paymentTx, serverSeed, rpc, timeoutMs = 25 * 60_000, intervalMs = 15_000 }) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const a = await readAnchor({ chain, requestId, paymentTx, rpc });
    if (a.found && a.final) return { ...a, gameSeed: serverSeed ? anchoredSeed(serverSeed, a.resultHash) : null };
    if (a.found && a.failed) throw new Error("ANCHOR_REFUNDED: this order was refunded; place a new anchor");
    if (Date.now() + intervalMs > until) throw new Error("ANCHOR_NOT_FINAL_YET");
    await new Promise(r => setTimeout(r, intervalMs));
  }
}
