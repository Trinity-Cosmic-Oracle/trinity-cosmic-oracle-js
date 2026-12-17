import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const bin = createRequire(import.meta.url).resolve("@trinity-cosmic-oracle/mcp-server/package.json").replace(/package\.json$/, "bin/mcp-server.mjs");

function session(messages) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [bin], { stdio: ["pipe", "pipe", "inherit"] });
    let out = "";
    p.stdout.on("data", d => { out += d; });
    p.on("error", reject);
    p.on("close", () => resolve(out.trim().split("\n").map(l => JSON.parse(l))));
    for (const m of messages) p.stdin.write(JSON.stringify(m) + "\n");
    p.stdin.end();
  });
}
test("stdio handshake, tool list and offline tools (including Fast Lane & Cosmic Salting)", async () => {
  const beaconHash = "0x" + "11".repeat(32);
  const userSalt = "0x" + "22".repeat(32);
  const payer = "0x000000000000000000000000000000000000bEEF";
  const r = await session([
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_solidity_contract", arguments: { name: "ITrinityFastLaneV1" } } },
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "get_integration_snippet", arguments: { topic: "fast_lane" } } },
    { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "prepare_fast_lane_tx", arguments: { chain: "base", action: "request_fast", callback_gas_limit: 100000 } } },
    { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "seed_anchor", arguments: { server_seed: "abc", result_hash: "0x" + "ab".repeat(32) } } },
    { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "get_order_status", arguments: { chain: "solana" } } },
    { jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "verify_cosmic_draw", arguments: { chain: "base", beacon_packet_hash: beaconHash, user_salt: userSalt, payer } } },
    { jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "verify_cosmic_draw", arguments: { chain: "base", beacon_packet_hash: beaconHash, user_salt: userSalt, payer, expected_payment_id: "0x" + "ff".repeat(32) } } },
    { jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "get_integration_snippet", arguments: { topic: "cosmic_salt" } } },
  ]);
  const byId = Object.fromEntries(r.map(x => [x.id, x]));
  assert.equal(r.length, 10);
  assert.equal(byId[1].result.protocolVersion, "2025-06-18");
  assert.equal(byId[1].result.serverInfo.version, "1.3.0");
  assert.deepEqual(byId[2].result.tools.map(t => t.name).sort(), [
    "get_beacon_health",
    "get_cosmic_beacon_latest",
    "get_fast_lane_status",
    "get_integration_snippet",
    "get_order_status",
    "get_service_info",
    "get_solidity_contract",
    "prepare_fast_lane_tx",
    "seed_anchor",
    "verify_cosmic_draw",
    "verify_fast_lane_order",
    "verify_order",
  ]);
  assert.match(byId[3].result.content[0].text, /interface ITrinityFastLaneV1/);
  assert.match(byId[4].result.content[0].text, /0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3/);
  const tx = JSON.parse(byId[5].result.content[0].text);
  assert.equal(tx.transactions[0].to, "0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3");
  assert.equal(tx.transactions[0].chainId, 8453);
  assert.equal(JSON.parse(byId[6].result.content[0].text).commitment, "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(byId[7].result.isError, true);
  const cs = JSON.parse(byId[8].result.content[0].text);
  assert.equal(cs.mode, "offline");
  assert.equal(cs.domain, "TRINITY_COSMIC_SALT_V1");
  assert.match(cs.computedNonce, /^0x[0-9a-f]{64}$/);
  assert.match(cs.computedPaymentId, /^0x[0-9a-f]{64}$/);
  assert.match(cs.boundary, /drand quicknet supplies 100% of unpredictability/i);
  const csBad = JSON.parse(byId[9].result.content[0].text);
  assert.equal(csBad.paymentIdMatched, false);
  assert.equal(csBad.verdict, "FAIL");
  assert.match(byId[10].result.content[0].text, /TRINITY_COSMIC_SALT_V1/);
});
