import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { commitmentFor, anchoredSeed, verifyAnchoredSeed, paymentIdFor, buildCrashChain, crashChainCommitment, crashPoint } from "@trinity-cosmic-oracle/seed-anchor";

const seed = "6f1c0a5e3b9d4c2a8e7f1b0d9c3a5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d";
const result = "0x" + "AB".repeat(32);

test("frozen rule: nonce = sha256(utf8(seed)), gameSeed = HMAC(seed, lowercase result)", () => {
  assert.equal(commitmentFor(seed), "0x" + createHash("sha256").update(seed, "utf8").digest("hex"));
  assert.equal(anchoredSeed(seed, result), createHmac("sha256", seed).update(result.toLowerCase()).digest("hex"));
  assert.equal(commitmentFor("abc"), "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
test("offline verification passes and fails correctly", () => {
  const payer = "0x00000000000000000000000000000000000000a1";
  const c = commitmentFor(seed), g = anchoredSeed(seed, result);
  const paymentId = paymentIdFor({ chainId: 8453, payer, commitment: c });
  assert.equal(verifyAnchoredSeed({ serverSeed: seed, resultHash: result, commitment: c, gameSeed: g, chainId: "base", payer, paymentId }).ok, true);
  assert.equal(verifyAnchoredSeed({ serverSeed: seed + "x", resultHash: result, commitment: c }).ok, false);
  assert.equal(verifyAnchoredSeed({ serverSeed: seed, resultHash: result, chainId: 42161, payer, paymentId }).checks.paymentId, false);
  assert.throws(() => anchoredSeed(seed, "0x1234"));
});
test("crash chain links and commitment", () => {
  const chain = buildCrashChain("keep-this-secret", 5);
  for (let i = 0; i < 4; i++) assert.equal(createHash("sha256").update(chain[i + 1]).digest("hex"), chain[i]);
  const { terminatingHash, commitment } = crashChainCommitment(chain);
  assert.equal(commitment, commitmentFor(terminatingHash));
  assert.ok(crashPoint(chain[0], result) >= 1);
});
