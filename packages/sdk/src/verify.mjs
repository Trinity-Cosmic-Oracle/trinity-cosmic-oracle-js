/** Independent order verifiers for Scheduled v2 and Fast Lane v1. Reads only public chain RPCs
 * and drand's public relays; never asks Trinity's servers. */
import { AbiCoder, Interface, concat, getAddress, keccak256, sha256, toUtf8Bytes } from "ethers";
import { fetchBeacon } from "drand-client";
import { ORACLE_ADDRESS, FAST_LANE_ADDRESS, SOURCE_TERMS_HASH, chainFor } from "./constants.mjs";
import { rpcCall, fastLaneReadInterface, fastLaneRequestIdFromTx } from "./rpc.mjs";

export const LEGACY_TERMS_HASH = "0x74b78218e6f278b32e373d07afdfeeadf015ed1bcd23a4d4f56b71a49b0f853b";
export const ORACLE_V2_DOMAIN = keccak256(toUtf8Bytes("TRINITY_ORACLE_V2")).toLowerCase();
export const COSMIC_SALT_DOMAIN = "TRINITY_COSMIC_SALT_V1";
export const COSMIC_SALT_BOUNDARY = "League of Entropy drand quicknet supplies 100% of unpredictability and unbiasability; pre-committed 7-satellite NOAA Cosmic Beacon telemetry supplies verifiable physical-world provenance without smart-contract redeployment.";

function normalizeBytes32(value, label) {
  const cleaned = String(value ?? "").trim().toLowerCase();
  const prefixed = cleaned.startsWith("0x") ? cleaned : `0x${cleaned}`;
  if (!/^0x[0-9a-f]{64}$/.test(prefixed)) throw new Error(`INVALID_${label}`);
  return prefixed;
}

/** Pre-Committed Cosmic Salting nonce: keccak256(abi.encode("TRINITY_COSMIC_SALT_V1", beaconPacketHash, userSalt)). */
export function cosmicSaltNonce(beaconPacketHash, userSalt) {
  return keccak256(AbiCoder.defaultAbiCoder().encode(
    ["string", "bytes32", "bytes32"],
    [COSMIC_SALT_DOMAIN, normalizeBytes32(beaconPacketHash, "BEACON_PACKET_HASH"), normalizeBytes32(userSalt, "USER_SALT")],
  )).toLowerCase();
}

/** Recompute the on-chain Scheduled v2 paymentId from chainId, service, payer, nonce, and requestHash. */
export function paymentIdFor({ chainId, service = ORACLE_ADDRESS, payer, nonce, requestHash = SOURCE_TERMS_HASH }) {
  return keccak256(AbiCoder.defaultAbiCoder().encode(
    ["bytes32", "uint256", "address", "address", "bytes32", "bytes32"],
    [ORACLE_V2_DOMAIN, BigInt(chainId), getAddress(service), getAddress(payer), normalizeBytes32(nonce, "NONCE"), normalizeBytes32(requestHash, "REQUEST_HASH")],
  )).toLowerCase();
}
export const QUICKNET = Object.freeze({
  hash: "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971",
  public_key: "83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a",
  period: 3, genesis_time: 1692803367,
  groupHash: "f477d5c89f21a17c863a7f937c6a6d15859414d2be09cd448d4279af331c5d3e",
  schemeID: "bls-unchained-g1-rfc9380", metadata: Object.freeze({ beaconID: "quicknet" }),
});
const SOURCE = "DRAND_QUICKNET_PUBLIC_V1";
export const DRAND_RELAYS = Object.freeze(["https://api.drand.sh", "https://api2.drand.sh"]);
const abi = new Interface([
  "function requests(bytes32) view returns(address payer,bytes32 requestHash,bytes32 paymentId,bytes32 resultHash,uint128 amount,uint64 observedAt,uint64 paidAt,uint64 deliveryDeadline,uint64 challengeUntil,uint8 asset,uint8 state)",
  "event Requested(bytes32 indexed requestId,address indexed payer,bytes32 indexed paymentId,bytes32 requestHash,uint64 paidAt,uint64 deliveryDeadline,uint8 asset,uint256 amount)",
]);

export const canonical = value => JSON.stringify(value, (_k, item) =>
  item && !Array.isArray(item) && typeof item === "object"
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const roundAtOrAfter = t => Math.ceil((t - QUICKNET.genesis_time) / QUICKNET.period) + 1;
const publishTimeOf = round => QUICKNET.genesis_time + (round - 1) * QUICKNET.period;

/** The public manifest that fixes which drand round a Scheduled v2 order uses. */
export function manifestFor(binding) {
  const hash = binding.requestHash.toLowerCase();
  let target;
  if (hash === SOURCE_TERMS_HASH) target = binding.paidAt + 60;
  else if (hash === LEGACY_TERMS_HASH)
    target = binding.paidAt + Math.max(30, Math.floor((binding.observationDeadline - binding.paidAt) / 2));
  else throw new Error("TERMS_NOT_SUPPORTED");
  const round = roundAtOrAfter(target), publishTime = publishTimeOf(round);
  if (publishTime > binding.observationDeadline) throw new Error("DRAW_AFTER_DEADLINE");
  return { source: SOURCE, network: QUICKNET.hash, rule: "KECCAK256_DOMAIN_CANONICAL_MANIFEST_RANDOMNESS_V1",
    binding, round, publishTime };
}
/** Recompute a Scheduled v2 order's result from its manifest and the drand randomness (hex, no 0x). */
export const resultHashFor = (manifest, randomnessHex) =>
  keccak256(concat([toUtf8Bytes("TRINITY_QUICKNET_PUBLIC_RESULT_V1\0"),
    toUtf8Bytes(canonical(manifest)), "0x" + randomnessHex])).toLowerCase();

/** Recompute a Fast Lane v1 randomWord from its chainId, contract, requestId, consumer, round, and drand randomness. */
export function fastLaneRandomWordFor({ chainId, contract = FAST_LANE_ADDRESS, requestId, consumer, round, randomnessHex }) {
  const cleanSeed = randomnessHex.startsWith("0x") ? randomnessHex : "0x" + randomnessHex;
  const encoded = AbiCoder.defaultAbiCoder().encode(
    ["uint256", "address", "uint256", "address", "uint64", "bytes32"],
    [BigInt(chainId), getAddress(contract), BigInt(requestId), getAddress(consumer), BigInt(round), cleanSeed],
  );
  return keccak256(encoded).toLowerCase();
}

/** Check a drand quicknet pulse against the pinned League of Entropy public key. Throws on failure. */
export async function verifyPulse(pulse, round) {
  if (pulse.round !== round) throw new Error("PULSE_ROUND_MISMATCH");
  if (!/^[0-9a-f]{96}$/.test(pulse.signature) || !/^[0-9a-f]{64}$/.test(pulse.randomness)) throw new Error("PULSE_MALFORMED");
  if (sha256("0x" + pulse.signature).slice(2) !== pulse.randomness) throw new Error("RANDOMNESS_SIGNATURE_MISMATCH");
  try {
    await fetchBeacon({ options: { disableBeaconVerification: false },
      chain: () => ({ info: async () => QUICKNET }),
      get: async () => ({ round: pulse.round, randomness: pulse.randomness, signature: pulse.signature }) }, round);
  } catch { throw new Error("BLS_SIGNATURE_INVALID"); }
}
export async function fetchPulse(round, relays = DRAND_RELAYS) {
  for (const relay of relays) {
    try {
      const r = await fetch(`${relay}/${QUICKNET.hash}/public/${round}`, { signal: AbortSignal.timeout(8000) });
      if (r.ok) { const j = await r.json(); return { round: j.round, randomness: j.randomness, signature: j.signature }; }
    } catch { /* same round, next relay */ }
  }
  throw new Error("PULSE_UNAVAILABLE");
}

/**
 * Verify one Scheduled v2 order from its payment transaction.
 * Optionally pass { beaconPacketHash, userSalt } to verify Pre-Committed Cosmic Salting against paymentId.
 * Returns { verdict: "PASS" | "WAIT" | "FAIL", gates: [{ gate, status, detail }], requestId?, round?, result?, cosmicSalt? }.
 */
export async function verifyOrder({ chain = "base", paymentTx, rpc, nowSeconds = Math.floor(Date.now() / 1000), beaconPacketHash, userSalt } = {}) {
  const c = chainFor(chain);
  if (!/^0x[0-9a-fA-F]{64}$/.test(paymentTx ?? "")) throw new Error("paymentTx must be a 0x-prefixed 32-byte hash");
  const hasBeacon = beaconPacketHash !== undefined && beaconPacketHash !== null && String(beaconPacketHash).trim() !== "";
  const hasSalt = userSalt !== undefined && userSalt !== null && String(userSalt).trim() !== "";
  if (hasBeacon !== hasSalt) throw new Error("Both beaconPacketHash and userSalt are required for Cosmic-Salt verification");
  const urls = rpc ? [].concat(rpc) : c.rpc;
  const gates = [];
  const done = (verdict, extra = {}) => ({ chain: c.key, chainId: c.chainId, paymentTx: paymentTx.toLowerCase(), verdict, gates, ...extra });
  const receipt = await rpcCall(urls, "eth_getTransactionReceipt", [paymentTx]);
  const log = receipt?.status === "0x1" && receipt.logs.find(l =>
    l.address.toLowerCase() === ORACLE_ADDRESS.toLowerCase() && l.topics[0] === abi.getEvent("Requested").topicHash);
  if (!log) { gates.push({ gate: 1, status: "FAIL", detail: "no Trinity Cosmic Oracle order in this payment" }); return done("FAIL"); }
  const ev = abi.parseLog(log), requestId = ev.args.requestId.toLowerCase();
  const r = abi.decodeFunctionResult("requests", await rpcCall(urls, "eth_call",
    [{ to: ORACLE_ADDRESS, data: abi.encodeFunctionData("requests", [requestId]) }, "latest"]));
  const s = { payer: getAddress(r.payer).toLowerCase(), requestHash: r.requestHash.toLowerCase(),
    paymentId: r.paymentId.toLowerCase(), resultHash: r.resultHash.toLowerCase(), amount: r.amount.toString(),
    observedAt: Number(r.observedAt), paidAt: Number(r.paidAt), deadline: Number(r.deliveryDeadline), state: Number(r.state) };
  if (s.payer !== ev.args.payer.toLowerCase() || s.paymentId !== ev.args.paymentId.toLowerCase()
    || s.requestHash !== ev.args.requestHash.toLowerCase() || s.paidAt !== Number(ev.args.paidAt)
    || s.deadline !== Number(ev.args.deliveryDeadline) || s.amount !== ev.args.amount.toString()) {
    gates.push({ gate: 1, status: "FAIL", detail: "ORDER_TERMS_MISMATCH" }); return done("FAIL", { requestId });
  }
  let cosmicSalt;
  if (hasBeacon && hasSalt) {
    const normBeacon = normalizeBytes32(beaconPacketHash, "BEACON_PACKET_HASH");
    const normSalt = normalizeBytes32(userSalt, "USER_SALT");
    const expectedNonce = cosmicSaltNonce(normBeacon, normSalt);
    const expectedPaymentId = paymentIdFor({
      chainId: c.chainId, service: ORACLE_ADDRESS, payer: s.payer, nonce: expectedNonce, requestHash: s.requestHash,
    });
    const matched = expectedPaymentId === s.paymentId;
    cosmicSalt = {
      domain: COSMIC_SALT_DOMAIN,
      matched,
      beaconPacketHash: normBeacon,
      userSalt: normSalt,
      expectedNonce,
      expectedPaymentId,
      onChainPaymentId: s.paymentId,
      boundary: COSMIC_SALT_BOUNDARY,
    };
    if (!matched) {
      gates.push({ gate: 1, status: "FAIL", detail: `COSMIC_SALT_MISMATCH: expected paymentId ${expectedPaymentId}, on-chain ${s.paymentId}` });
      return done("FAIL", { requestId, cosmicSalt });
    }
  }
  let manifest;
  try {
    manifest = manifestFor({ chainId: c.chainId, service: ORACLE_ADDRESS.toLowerCase(), payer: s.payer, requestId,
      paymentId: s.paymentId, paymentTransactionHash: paymentTx.toLowerCase(), requestHash: s.requestHash,
      paidAt: s.paidAt, observationNotBefore: s.paidAt, observationDeadline: s.deadline, serviceFeeWei: s.amount });
  } catch (e) { gates.push({ gate: 1, status: "FAIL", detail: e.message }); return done("FAIL", { requestId, ...(cosmicSalt ? { cosmicSalt } : {}) }); }
  gates.push({
    gate: 1,
    status: "PASS",
    detail: cosmicSalt
      ? `order ${requestId} is locked to drand quicknet round ${manifest.round} (Cosmic Salt pre-commitment verified)`
      : `order ${requestId} is locked to drand quicknet round ${manifest.round}`,
  });
  if (nowSeconds < manifest.publishTime) {
    gates.push({ gate: 2, status: "WAIT", detail: "that drand round is not published yet" });
    return done("WAIT", { requestId, round: manifest.round, ...(cosmicSalt ? { cosmicSalt } : {}) });
  }
  const pulse = await fetchPulse(manifest.round);
  try { await verifyPulse(pulse, manifest.round); }
  catch (e) { gates.push({ gate: 2, status: "FAIL", detail: e.message }); return done("FAIL", { requestId, round: manifest.round, ...(cosmicSalt ? { cosmicSalt } : {}) }); }
  gates.push({ gate: 2, status: "PASS", detail: "drand signature checks against the pinned quicknet public key" });
  if (s.state !== 2 && s.state !== 4) {
    gates.push({ gate: 3, status: "WAIT", detail: `order state ${s.state}: not delivered` });
    return done("WAIT", { requestId, round: manifest.round, ...(cosmicSalt ? { cosmicSalt } : {}) });
  }
  const expected = resultHashFor(manifest, pulse.randomness);
  if (expected !== s.resultHash || s.observedAt !== manifest.publishTime) {
    gates.push({ gate: 3, status: "FAIL", detail: `on-chain ${s.resultHash}, expected ${expected}` });
    return done("FAIL", { requestId, round: manifest.round, ...(cosmicSalt ? { cosmicSalt } : {}) });
  }
  gates.push({ gate: 3, status: "PASS", detail: `result ${expected}` });
  return done("PASS", { requestId, round: manifest.round, result: expected, ...(cosmicSalt ? { cosmicSalt } : {}) });
}

/**
 * Independently verify one Fast Lane v1 draw by numeric requestId or requestTx hash.
 * Checks on-chain request, BLS signature of the locked drand quicknet round, and recomputed randomWord.
 */
export async function verifyFastLaneOrder({ chain = "base", requestId, requestTx, rpc, nowSeconds = Math.floor(Date.now() / 1000) } = {}) {
  const c = chainFor(chain);
  const urls = rpc ? [].concat(rpc) : c.rpc;
  const gates = [];
  const done = (verdict, extra = {}) => ({ chain: c.key, chainId: c.chainId, contract: FAST_LANE_ADDRESS, verdict, gates, ...extra });

  let id = requestId !== undefined && requestId !== null ? BigInt(requestId) : null;
  if (id === null) {
    if (!requestTx) throw new Error("give numeric requestId or 0x requestTx");
    id = await fastLaneRequestIdFromTx({ chain, requestTx, rpc });
    if (id === null) {
      gates.push({ gate: 1, status: "FAIL", detail: "no FastRequestCreated event in this transaction" });
      return done("FAIL");
    }
  }
  const r = fastLaneReadInterface.decodeFunctionResult("requests", await rpcCall(urls, "eth_call",
    [{ to: FAST_LANE_ADDRESS, data: fastLaneReadInterface.encodeFunctionData("requests", [id]) }, "latest"]));
  const status = Number(r.status);
  if (status === 0) {
    gates.push({ gate: 1, status: "FAIL", detail: `no Fast Lane request #${id.toString()}` });
    return done("FAIL", { requestId: id.toString() });
  }
  const round = Number(r.targetRound);
  const publishTime = publishTimeOf(round);
  const consumer = getAddress(r.consumer);
  gates.push({ gate: 1, status: "PASS", detail: `Fast Lane request #${id.toString()} is locked to drand quicknet round ${round}` });

  if (nowSeconds < publishTime) {
    gates.push({ gate: 2, status: "WAIT", detail: "that drand round is not published yet" });
    return done("WAIT", { requestId: id.toString(), round });
  }
  const pulse = await fetchPulse(round);
  try { await verifyPulse(pulse, round); }
  catch (e) { gates.push({ gate: 2, status: "FAIL", detail: e.message }); return done("FAIL", { requestId: id.toString(), round }); }
  gates.push({ gate: 2, status: "PASS", detail: "drand signature checks against the pinned quicknet public key" });

  if (status !== 2) {
    gates.push({ gate: 3, status: "WAIT", detail: `request status ${status}: not fulfilled` });
    return done("WAIT", { requestId: id.toString(), round });
  }
  const expected = fastLaneRandomWordFor({
    chainId: c.chainId, contract: FAST_LANE_ADDRESS, requestId: id, consumer, round, randomnessHex: pulse.randomness,
  });
  const onChainWord = r.randomWord.toLowerCase();
  if (expected !== onChainWord) {
    gates.push({ gate: 3, status: "FAIL", detail: `on-chain ${onChainWord}, expected ${expected}` });
    return done("FAIL", { requestId: id.toString(), round });
  }
  gates.push({ gate: 3, status: "PASS", detail: `randomWord ${expected}` });
  return done("PASS", { requestId: id.toString(), round, randomWord: expected });
}
