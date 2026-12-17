// Offline tests: Scheduled v2 Base order fixture + Fast Lane v1 constants, ABI, and randomWord derivation.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AbiCoder, keccak256 } from "ethers";
import {
  manifestFor, resultHashFor, verifyPulse, chainFor, deadlineFromNow,
  ORACLE_ADDRESS, FAST_LANE_ADDRESS, ORACLE_ABI, FAST_LANE_ABI, SOURCE_TERMS_HASH,
  FAST_LANE_PACK_DRAWS, FAST_LANE_MAX_CALLBACK_GAS, FAST_LANE_REFUND_DELAY_SECONDS,
  fastLaneRandomWordFor, cosmicSaltNonce, paymentIdFor, COSMIC_SALT_DOMAIN, ORACLE_V2_DOMAIN,
} from "@trinity-cosmic-oracle/sdk";

const f = JSON.parse(readFileSync(new URL("./fixture-base-order.json", import.meta.url)));

test("constants and ABIs", () => {
  assert.equal(ORACLE_ADDRESS, "0xf6D7335C95239DD697518e575cb0caFD5560099c");
  assert.equal(FAST_LANE_ADDRESS, "0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3");
  assert.equal(SOURCE_TERMS_HASH, "0x3d823e84110f9acee2dc0c0108d24732c8817cff92d838b32ac7e61bcd02f083");
  assert.equal(FAST_LANE_PACK_DRAWS, 50);
  assert.equal(FAST_LANE_MAX_CALLBACK_GAS, 150_000);
  assert.equal(FAST_LANE_REFUND_DELAY_SECONDS, 180);
  assert.equal(chainFor("base").chainId, 8453);
  assert.equal(chainFor(42161n).key, "arbitrum");
  assert.throws(() => chainFor("ethereum"));
  assert.equal(deadlineFromNow(1020, 100), 1120);
  assert.ok(ORACLE_ABI.some(x => x.name === "requestWithUsdc"));
  assert.ok(FAST_LANE_ABI.some(x => x.name === "buyPackWithEth"));
  assert.ok(FAST_LANE_ABI.some(x => x.name === "requestFast"));
  assert.ok(FAST_LANE_ABI.some(x => x.name === "claimFastRefund"));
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
test("recomputed Scheduled v2 result equals the on-chain result", () => {
  assert.equal(resultHashFor(manifestFor(f.binding), f.pulse.randomness), f.resultHash);
});
test("recomputed Fast Lane v1 randomWord matches Solidity abi.encode formula", () => {
  const consumer = "0x000000000000000000000000000000000000bEEF";
  const got = fastLaneRandomWordFor({
    chainId: 8453, requestId: 7, consumer, round: f.round, randomnessHex: f.pulse.randomness,
  });
  const expected = keccak256(AbiCoder.defaultAbiCoder().encode(
    ["uint256", "address", "uint256", "address", "uint64", "bytes32"],
    [8453n, FAST_LANE_ADDRESS, 7n, consumer, BigInt(f.round), "0x" + f.pulse.randomness],
  )).toLowerCase();
  assert.equal(got, expected);
});
test("unknown terms are rejected", () => {
  assert.throws(() => manifestFor({ ...f.binding, requestHash: "0x" + "11".repeat(32) }), /TERMS_NOT_SUPPORTED/);
});
test("cosmicSaltNonce and paymentIdFor match Solidity abi.encode formulas", () => {
  const beaconHash = "0x" + "aa".repeat(32);
  const userSalt = "0x" + "bb".repeat(32);
  const nonce = cosmicSaltNonce(beaconHash, userSalt);
  const expectedNonce = keccak256(AbiCoder.defaultAbiCoder().encode(
    ["string", "bytes32", "bytes32"],
    [COSMIC_SALT_DOMAIN, beaconHash, userSalt],
  )).toLowerCase();
  assert.equal(nonce, expectedNonce);
  assert.equal(cosmicSaltNonce("aa".repeat(32), "bb".repeat(32)), expectedNonce);
  assert.throws(() => cosmicSaltNonce("0x1234", userSalt), /INVALID_BEACON_PACKET_HASH/);
  assert.throws(() => cosmicSaltNonce(beaconHash, "not-hex"), /INVALID_USER_SALT/);

  const payer = "0x000000000000000000000000000000000000bEEF";
  const pid = paymentIdFor({ chainId: 8453, payer, nonce });
  const expectedPid = keccak256(AbiCoder.defaultAbiCoder().encode(
    ["bytes32", "uint256", "address", "address", "bytes32", "bytes32"],
    [ORACLE_V2_DOMAIN, 8453n, ORACLE_ADDRESS, payer, nonce, SOURCE_TERMS_HASH],
  )).toLowerCase();
  assert.equal(pid, expectedPid);
});
