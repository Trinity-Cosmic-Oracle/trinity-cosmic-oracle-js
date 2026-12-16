/**
 * Zero-trust BigInt + Web Crypto verifier for Trinity Cosmic Entropy Beacon
 * packets (cosmic-entropy-beacon/v1 + cosmic-quantization/v1).
 *
 * Bit-for-bit identical to the Python backend (cosmic_quantization.py) and
 * the browser verifier on https://trinityoracle.dev/beacon.
 * Never calls our server to judge validity.
 */

export const BEACON_CONTRACT_VERSION = "cosmic-entropy-beacon/v1";
export const QUANTIZATION_VERSION = "cosmic-quantization/v1";
export const BEACON_EXPECTED_KEY_ID = "ed25519:35990a67d1f6e2a1";
export const BEACON_EXPECTED_PUBLIC_KEY = "iExKEdaKdT/WSQ0XHqp+KwBLdzEocJTyIq0sK/8L9Y8=";

const Q = 4294967295n; // 2^32 - 1
const RAW_SCALE = 1_000_000n;
const encoder = new TextEncoder();

const METRICS = [
  { metric: "solar_wind_speed", key: "speed_km_s", unit: "km/s", min: 0n, max: 3000n },
  { metric: "planetary_kp", key: "kp_index", unit: "index", min: 0n, max: 9n },
  { metric: "proton_flux", key: "proton_flux", unit: "particles/cm2/s/sr (>=10 MeV)", min: 0n, max: 1_000_000n },
  { metric: "electron_flux", key: "electron_flux", unit: "particles/cm2/s/sr (>=2 MeV)", min: 0n, max: 100_000_000n },
  { metric: "imf_bz", key: "bz_nt", unit: "nT (GSM)", min: -200n, max: 200n },
];

const QUANTIZATION_PARAMETERS = {
  version: QUANTIZATION_VERSION,
  raw_scale: 1_000_000,
  normalized_max: 4294967295,
  rounds: 8,
  initial_state: 1431655765,
  rounding: "raw decimal to integer: half-even; normalization and map: floor",
  map: "x=(4*x*(Q-x)//Q + normalized[i] + round*5+i+1) % Q",
  normalization: METRICS.map((m) => ({
    metric: m.metric,
    unit: m.unit,
    minimum: Number(m.min),
    maximum: Number(m.max),
  })),
  calibration: "Fixed public policy; not optimized or certified entropy extraction",
  freshness_seconds: 900,
  maximum_observation_skew_seconds: 600,
};

function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

function hexToBytes(hex) {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) throw new Error("Invalid hex string");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

function base64ToBytes(b64) {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(b64, "base64"));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(...parts) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let offset = 0;
  for (const p of parts) { out.set(p, offset); offset += p.length; }
  return out;
}

async function sha256Bytes(data) {
  return new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", data));
}

async function sha256Hex(data) {
  return bytesToHex(await sha256Bytes(typeof data === "string" ? encoder.encode(data) : data));
}

function int64ToBeBytes(n) {
  const masked = BigInt.asUintN(64, n);
  const out = new Uint8Array(8);
  for (let i = 7; i >= 0; i--) out[i] = Number((masked >> BigInt((7 - i) * 8)) & 0xffn);
  return out;
}

function uint256ToBeBytes(n) {
  const out = new Uint8Array(32);
  let v = n;
  for (let i = 31; i >= 0; i--) { out[i] = Number(v & 0xffn); v >>= 8n; }
  return out;
}

function decimalToFixedBigInt(rawInput) {
  const s = String(rawInput).trim();
  const match = /^([+-]?)(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!match) throw new Error(`Invalid decimal measurement: ${s}`);
  const sign = match[1] === "-" ? -1n : 1n;
  const digits = BigInt(match[2] + (match[3] || ""));
  const shift = (match[4] ? parseInt(match[4], 10) : 0) - (match[3] || "").length + 6;
  if (shift >= 0) return sign * digits * 10n ** BigInt(shift);
  const divisor = 10n ** BigInt(-shift);
  const q = digits / divisor;
  const r = digits % divisor;
  const twiceR = r * 2n;
  const rounded = twiceR > divisor || (twiceR === divisor && (q & 1n) === 1n) ? q + 1n : q;
  return sign * rounded;
}

function quantizeBigInt(rawFixed) {
  if (rawFixed.length !== 5) throw new Error("Exactly five measurements required");
  const normalized = [];
  for (let i = 0; i < 5; i++) {
    const m = METRICS[i];
    const lo = m.min * RAW_SCALE;
    const hi = m.max * RAW_SCALE;
    const v = rawFixed[i];
    if (v < lo || v > hi) throw new Error(`${m.metric} outside published bounds`);
    normalized.push(((v - lo) * Q) / (hi - lo));
  }
  let state = Q / 3n;
  for (let round = 0; round < 8; round++) {
    for (let i = 0; i < 5; i++) {
      state = ((4n * state * (Q - state)) / Q + normalized[i] + BigInt(round * 5 + i + 1)) % Q;
    }
  }
  return { normalized, state };
}

function extractCanonicalObservationStrings(canonicalPayload) {
  try {
    const dIdx = canonicalPayload.indexOf('"cosmic_derivation":');
    if (dIdx < 0) return null;
    const obsKey = '"observations":[';
    const oIdx = canonicalPayload.indexOf(obsKey, dIdx);
    if (oIdx < 0) return null;
    let pos = oIdx + obsKey.length;
    const out = [];
    while (pos < canonicalPayload.length && out.length < 5) {
      while (pos < canonicalPayload.length && (canonicalPayload[pos] === "," || canonicalPayload[pos] === " ")) pos++;
      if (canonicalPayload[pos] !== "{") break;
      const start = pos;
      let depth = 0, inStr = false, esc = false;
      for (; pos < canonicalPayload.length; pos++) {
        const ch = canonicalPayload[pos];
        if (inStr) {
          if (esc) { esc = false; continue; }
          if (ch === "\\") { esc = true; continue; }
          if (ch === '"') inStr = false;
        } else {
          if (ch === '"') inStr = true;
          else if (ch === "{") depth++;
          else if (ch === "}") {
            depth--;
            if (depth === 0) { out.push(canonicalPayload.slice(start, pos + 1)); pos++; break; }
          }
        }
      }
    }
    return out.length === 5 ? out : null;
  } catch {
    return null;
  }
}

async function computeMerkleTree(leaves) {
  const levels = [leaves];
  while (levels[levels.length - 1].length > 1) {
    const row = levels[levels.length - 1];
    const next = [];
    for (let i = 0; i < row.length; i += 2) {
      next.push(await sha256Bytes(concatBytes(new Uint8Array([0x01]), row[i], row[Math.min(i + 1, row.length - 1)])));
    }
    levels.push(next);
  }
  const proofs = [];
  for (let i = 0; i < leaves.length; i++) {
    let idx = i;
    const siblings = [];
    for (let lvl = 0; lvl < levels.length - 1; lvl++) {
      const row = levels[lvl];
      siblings.push(bytesToHex(row[Math.min(idx ^ 1, row.length - 1)]));
      idx = Math.floor(idx / 2);
    }
    proofs.push({ index: i, siblings });
  }
  return { root: levels[levels.length - 1][0], proofs };
}

async function verifyMerkleInclusion(leafHex, proof, expectedRootHex) {
  try {
    let idx = proof.index;
    let acc = hexToBytes(leafHex);
    if (acc.length !== 32 || !Number.isInteger(idx) || idx < 0 || idx >= 7 || proof.siblings.length !== 3) return false;
    for (const sibHex of proof.siblings) {
      const sib = hexToBytes(sibHex);
      if (sib.length !== 32) return false;
      acc = await sha256Bytes(concatBytes(new Uint8Array([0x01]), (idx & 1) ? sib : acc, (idx & 1) ? acc : sib));
      idx = Math.floor(idx / 2);
    }
    return bytesToHex(acc) === expectedRootHex;
  } catch {
    return false;
  }
}

async function verifyEd25519(publicKeyB64, messageUtf8, signatureB64) {
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    base64ToBytes(publicKeyB64),
    { name: "Ed25519" },
    false,
    ["verify"],
  );
  return globalThis.crypto.subtle.verify("Ed25519", key, base64ToBytes(signatureB64), encoder.encode(messageUtf8));
}

/**
 * Independently verify a Cosmic Entropy Beacon packet locally using BigInt + Web Crypto.
 * Returns { ok, sequence, steps, computed }.
 */
export async function verifyBeaconPacket(packet, publicKeyB64 = BEACON_EXPECTED_PUBLIC_KEY, options = {}) {
  const steps = [];
  const seq = packet?.signed_payload?.sequence ?? null;

  // 1. Key ID fingerprint
  let keyIdActual = null;
  try {
    const keyHash = await sha256Hex(base64ToBytes(publicKeyB64));
    keyIdActual = `ed25519:${keyHash.slice(0, 16)}`;
    const claimed = packet?.signature?.key_id ?? "";
    const passed = keyIdActual === claimed;
    steps.push({ id: "key_id", title: "1. Signing key fingerprint", passed, detail: passed ? `Matched ${claimed}` : `Expected ${keyIdActual}, got ${claimed}` });
  } catch (err) {
    steps.push({ id: "key_id", title: "1. Signing key fingerprint", passed: false, detail: err.message });
  }

  // 2. Payload SHA-256
  let payloadSha = null;
  try {
    payloadSha = await sha256Hex(packet.canonical_payload);
    const passed = payloadSha === packet.payload_sha256;
    steps.push({ id: "payload_sha256", title: "2. Canonical payload SHA-256", passed, detail: passed ? payloadSha : "Payload hash mismatch" });
  } catch (err) {
    steps.push({ id: "payload_sha256", title: "2. Canonical payload SHA-256", passed: false, detail: err.message });
  }

  // 3. Ed25519 signature
  try {
    const passed = await verifyEd25519(publicKeyB64, packet.canonical_payload, packet.signature.value);
    steps.push({ id: "ed25519_sig", title: "3. Ed25519 signature", passed, detail: passed ? "Valid Ed25519 signature" : "Invalid Ed25519 signature" });
  } catch (err) {
    steps.push({ id: "ed25519_sig", title: "3. Ed25519 signature", passed: false, detail: err.message });
  }

  // 4. Packet hash
  let packetHash = null;
  try {
    packetHash = await sha256Hex(canonicalJson({
      canonical_payload: packet.canonical_payload,
      payload_sha256: packet.payload_sha256,
      signature: packet.signature,
    }));
    const passed = packetHash === packet.packet_hash;
    steps.push({ id: "packet_hash", title: "4. Packet hash envelope", passed, detail: passed ? packetHash : "Packet hash mismatch" });
  } catch (err) {
    steps.push({ id: "packet_hash", title: "4. Packet hash envelope", passed: false, detail: err.message });
  }

  // 5. Chain link
  const prevHash = packet?.signed_payload?.previous_packet_hash ?? "";
  if (options.previousPacket) {
    const passed = seq === options.previousPacket.signed_payload.sequence + 1 && prevHash === options.previousPacket.packet_hash;
    steps.push({ id: "chain_link", title: "5. Sequential hash-chain link", passed, detail: passed ? `Linked to #${seq - 1}` : "Previous packet link mismatch" });
  } else {
    const passed = seq === 1 ? prevHash === "GENESIS" : /^[0-9a-f]{64}$/.test(prevHash);
    steps.push({ id: "chain_link", title: "5. Sequential hash-chain link", passed, detail: passed ? `previous_packet_hash=${prevHash.slice(0, 16)}...` : "Malformed previous_packet_hash" });
  }

  // 6 & 7. cosmic-quantization/v1 + 7-leaf Merkle tree
  const deriv = packet?.signed_payload?.cosmic_derivation;
  let quantizedUint32 = null, merkleRoot = null, valueHex = null;
  if (!deriv) {
    steps.push({ id: "quantization_bigint", title: "6. cosmic-quantization/v1 BigInt map", passed: true, skipped: true, detail: "No derivation attached" });
    steps.push({ id: "merkle_root", title: "7. 7-leaf Merkle root & value_hex", passed: true, skipped: true, detail: "Skipped" });
  } else if (deriv.status === "PAUSED") {
    const validPaused = Array.isArray(deriv.reasons) && deriv.reasons.length > 0 && !deriv.merkle_root && !deriv.value_hex;
    steps.push({ id: "quantization_bigint", title: "6. cosmic-quantization/v1 BigInt map", passed: validPaused, detail: validPaused ? "Valid fail-closed PAUSED state" : "Malformed PAUSED state" });
    steps.push({ id: "merkle_root", title: "7. 7-leaf Merkle root & value_hex", passed: validPaused, detail: validPaused ? "Correctly omitted while PAUSED" : "Unexpected fields while PAUSED" });
  } else if (deriv.status === "READY" && Array.isArray(deriv.observations) && deriv.observations.length === 5) {
    try {
      const rawFixed = deriv.observations.map((o) => decimalToFixedBigInt(o.raw_value));
      const { normalized, state } = quantizeBigInt(rawFixed);
      quantizedUint32 = Number(state);
      const step6 = rawFixed.every((v, i) => Number(v) === deriv.raw_fixed?.[i])
        && normalized.every((v, i) => Number(v) === deriv.normalized?.[i])
        && quantizedUint32 === deriv.quantized_uint32;
      steps.push({ id: "quantization_bigint", title: "6. cosmic-quantization/v1 BigInt map", passed: step6, detail: step6 ? `quantized_uint32=${quantizedUint32}` : "Quantization mismatch" });

      const paramHash = await sha256Hex(canonicalJson(QUANTIZATION_PARAMETERS));
      const rawObs = extractCanonicalObservationStrings(packet.canonical_payload);
      const obsDigests = await Promise.all(deriv.observations.map((o, i) => sha256Hex(rawObs ? rawObs[i] : canonicalJson(o))));
      const leaves = [];
      for (let i = 0; i < 5; i++) {
        leaves.push(await sha256Bytes(concatBytes(new Uint8Array([0x00, 0x4f, 0x42, 0x53, 0x31, i]), int64ToBeBytes(rawFixed[i]), hexToBytes(obsDigests[i]))));
      }
      leaves.push(await sha256Bytes(concatBytes(new Uint8Array([0x00, 0x50, 0x41, 0x52, 0x31]), hexToBytes(paramHash))));
      leaves.push(await sha256Bytes(concatBytes(new Uint8Array([0x00, 0x4f, 0x55, 0x54, 0x31]), uint256ToBeBytes(state))));

      const { root, proofs } = await computeMerkleTree(leaves);
      merkleRoot = bytesToHex(root);
      valueHex = await sha256Hex(concatBytes(encoder.encode("COSMIC-ORACLE-V1\x00"), root, hexToBytes(paramHash), uint256ToBeBytes(state)));
      const proofsOk = (await Promise.all(leaves.map((l, i) => verifyMerkleInclusion(bytesToHex(l), proofs[i], merkleRoot)))).every(Boolean);
      const step7 = leaves.every((l, i) => bytesToHex(l) === deriv.leaves?.[i])
        && proofsOk && merkleRoot === deriv.merkle_root && valueHex === deriv.value_hex && paramHash === deriv.parameter_sha256;
      steps.push({ id: "merkle_root", title: "7. 7-leaf Merkle root & value_hex", passed: step7, detail: step7 ? `merkle_root=${merkleRoot}` : "Merkle or value_hex mismatch" });
    } catch (err) {
      steps.push({ id: "quantization_bigint", title: "6. cosmic-quantization/v1 BigInt map", passed: false, detail: err.message });
      steps.push({ id: "merkle_root", title: "7. 7-leaf Merkle root & value_hex", passed: false, detail: "Skipped due to quantization error" });
    }
  } else {
    steps.push({ id: "quantization_bigint", title: "6. cosmic-quantization/v1 BigInt map", passed: false, detail: `Unexpected status: ${deriv.status}` });
    steps.push({ id: "merkle_root", title: "7. 7-leaf Merkle root & value_hex", passed: false, detail: "Invalid derivation" });
  }

  return {
    ok: steps.every((s) => s.passed),
    sequence: seq,
    steps,
    computed: { keyId: keyIdActual, payloadSha256: payloadSha, packetHash, quantizedUint32, merkleRoot, valueHex },
  };
}

/** Fetch a live or historical Beacon packet and verify it locally. */
export async function fetchAndVerifyBeacon({ sequence, baseUrl = "https://trinityoracle.dev" } = {}) {
  const root = baseUrl.replace(/\/$/, "");
  const pktUrl = sequence != null ? `${root}/api/beacon/packet/${sequence}` : `${root}/api/beacon/current`;
  const [pktRes, pkRes] = await Promise.all([
    fetch(pktUrl, { signal: AbortSignal.timeout(15000) }),
    fetch(`${root}/api/beacon/public-key`, { signal: AbortSignal.timeout(15000) }),
  ]);
  if (!pktRes.ok) throw new Error(`Failed to fetch Beacon packet (${pktRes.status})`);
  if (!pkRes.ok) throw new Error(`Failed to fetch Beacon public key (${pkRes.status})`);
  const packet = await pktRes.json();
  const pkDoc = await pkRes.json();
  return verifyBeaconPacket(packet, pkDoc.public_key);
}
