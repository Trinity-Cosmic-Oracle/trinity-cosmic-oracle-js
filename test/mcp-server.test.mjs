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
test("stdio handshake, tool list and offline tools", async () => {
  const r = await session([
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_solidity_contract", arguments: { name: "ITrinityOracleV2" } } },
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "seed_anchor", arguments: { server_seed: "abc", result_hash: "0x" + "ab".repeat(32) } } },
    { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "get_order_status", arguments: { chain: "solana" } } },
  ]);
  const byId = Object.fromEntries(r.map(x => [x.id, x]));
  assert.equal(r.length, 5);
  assert.equal(byId[1].result.protocolVersion, "2025-06-18");
  assert.deepEqual(byId[2].result.tools.map(t => t.name).sort(),
    ["get_integration_snippet", "get_order_status", "get_service_info", "get_solidity_contract", "seed_anchor", "verify_order"]);
  assert.match(byId[3].result.content[0].text, /interface ITrinityOracleV2/);
  assert.equal(JSON.parse(byId[4].result.content[0].text).commitment, "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(byId[5].result.isError, true);
});
