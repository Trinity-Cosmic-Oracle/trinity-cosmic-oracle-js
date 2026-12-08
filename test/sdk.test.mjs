// Offline tests: a real delivered Base order, re-derived from its fixed public inputs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { manifestFor, resultHashFor, verifyPulse, chainFor, deadlineFromNow, ORACLE_ADDRESS, ORACLE_ABI, SOURCE_TERMS_HASH } from "@trinity-cosmic-oracle/sdk";

const f = JSON.parse(readFileSync(new URL("./fixture-base-order.json", import.meta.url)));

test("constants", () => {
  assert.equal(ORACLE_ADDRESS, "0xf6D7335C95239DD697518e575cb0caFD5560099c");
  assert.equal(SOURCE_TERMS_HASH, "0x3d823e84110f9acee2dc0c0108d24732c8817cff92d838b32ac7e61bcd02f083");
  assert.equal(chainFor("base").chainId, 8453);
  assert.equal(chainFor(42161n).key, "arbitrum");
  assert.throws(() => chainFor("ethereum"));
  assert.equal(deadlineFromNow(1020, 100), 1120);
  assert.ok(ORACLE_ABI.some(x => x.name === "requestWithUsdc"));
});
test("manifest picks the drand round at least 60 s after payment", () => {
  const m = manifestFor(f.binding);
  assert.equal(m.round, f.round);
  assert.equal(m.publishTime, f.publishTime);
  assert.ok(m.publishTime >= f.binding.paidAt + 60);
});
test("drand BLS signature verifies against the pinned quicknet key", async () => {
  await verifyPulse(f.pulse, f.round);
  const bad = { ...f.pulse, signature: f.pulse.signature.replace(/^a/, "b") };
  await assert.rejects(verifyPulse(bad, f.round));
});
test("recomputed result equals the on-chain result", () => {
  assert.equal(resultHashFor(manifestFor(f.binding), f.pulse.randomness), f.resultHash);
});
test("unknown terms are rejected", () => {
  assert.throws(() => manifestFor({ ...f.binding, requestHash: "0x" + "11".repeat(32) }), /TERMS_NOT_SUPPORTED/);
});
