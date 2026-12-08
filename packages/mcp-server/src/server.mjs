/** Trinity Cosmic Oracle MCP server (stdio). Read-only: it never signs, never spends, never asks for keys.
 * Chain reads go straight to public Base / Arbitrum RPCs and drand relays. */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import {
  ORACLE_ADDRESS, SOURCE_TERMS_HASH, CHAINS, WEBSITE, quote, getOrder, verifyOrder,
} from "@trinity-cosmic-oracle/sdk";
import { verifyAnchoredSeed, commitmentFor } from "@trinity-cosmic-oracle/seed-anchor";

export const VERSION = "1.0.0";
const require = createRequire(import.meta.url);
const CONTRACTS_DIR = join(dirname(require.resolve("@trinity-cosmic-oracle/sdk/package.json")), "contracts");
const CONTRACTS = {
  ITrinityOracleV2: "The live contract's interface",
  ExampleRaffleConsumer: "Minimal scheduled raffle that pays from prepaid credit",
  TrinityConsumer: "Base contract: request, drawStatus(), refunds, _pickDistinct()",
  ScheduledRaffle: "Raffle / allowlist with N distinct winners",
  RandomJury: "DAO jury, grant reviewers, committee rotation",
  TournamentSeeding: "Random bracket order",
  NftReveal: "Fair delayed NFT metadata reveal",
};

export const FACTS = {
  name: "Trinity Cosmic Oracle",
  summary: "Verifiable on-chain randomness for smart contracts on Base and Arbitrum One. Flat $2.50 per draw in USDC or ETH, no LINK, no subscription. Each result is locked to a future public drand quicknet round.",
  contract: ORACLE_ADDRESS,
  chains: Object.values(CHAINS).map(c => ({ name: c.name, chainId: c.chainId })),
  price: "$2.50 flat per draw, paid in USDC or quoted ETH, plus network gas",
  timing: "Bound to the first drand quicknet round at least 60 s after payment. Result usually on-chain 2-3 minutes after payment, then a 5-minute challenge window.",
  refund: "If no result arrives within 17 minutes of payment, the full $2.50 fee can be claimed back with claimRefund(requestId). Gas, prizes and entry fees are not covered. A refunded order gets no result.",
  delivery: "No callback. The consumer contract reads requests(requestId) and uses resultHash after challengeUntil.",
  sourceTermsHash: SOURCE_TERMS_HASH,
  recommendedDeadline: "payment time + 1020 seconds (17 minutes); maximum 3 hours",
  goodFit: ["scheduled raffles", "NFT allowlists and reveals", "tournament seeding", "DAO, jury or grant-reviewer random selection", "provably fair casino seed anchoring (Seed Anchor)"],
  notAFit: ["instant dice or same-block games that need a result within seconds"],
  sourceVerified: ["BaseScan", "Arbiscan", "Sourcify"],
  install: {
    sdk: "npm install @trinity-cosmic-oracle/sdk ethers",
    verifyCli: "npx @trinity-cosmic-oracle/sdk verify <base|arbitrum> <paymentTxHash>",
    seedAnchor: "npm install @trinity-cosmic-oracle/seed-anchor ethers",
    solidityImport: 'import "@trinity-cosmic-oracle/sdk/contracts/ITrinityOracleV2.sol";',
  },
  links: { website: WEBSITE, llms: `${WEBSITE}/llms.txt`, seedAnchor: `${WEBSITE}/seed-anchor`, remoteMcp: `${WEBSITE}/api/oracle-v2/mcp` },
};

export const SNIPPET = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
// npm install @trinity-cosmic-oracle/sdk   (Foundry: remap @trinity-cosmic-oracle/=node_modules/@trinity-cosmic-oracle/)
import "@trinity-cosmic-oracle/sdk/contracts/ITrinityOracleV2.sol";

contract ScheduledDraw {
    ITrinityOracleV2 constant ORACLE = ITrinityOracleV2(${ORACLE_ADDRESS});
    bytes32 constant TERMS = ${SOURCE_TERMS_HASH};
    bytes32 public requestId;

    // Freeze entrants first. Pays the $2.50 fee in ETH; overpayment becomes withdrawable credit.
    function startDraw() external payable {
        uint256 fee = ORACLE.quoteEthFee();
        require(msg.value >= fee * 102 / 100, "send fee + 2% buffer");
        requestId = ORACLE.request{value: msg.value}(
            keccak256(abi.encode(address(this), block.number)), TERMS, uint64(block.timestamp + 17 minutes));
    }

    // Call any time after delivery + challenge window (about 8 minutes after payment).
    function finishDraw(uint256 entrants) external view returns (uint256 winnerIndex) {
        (,,, bytes32 result,,,,, uint64 challengeUntil,, ITrinityOracleV2.State state) = ORACLE.requests(requestId);
        require(state == ITrinityOracleV2.State.Delivered || state == ITrinityOracleV2.State.RevenuePaid, "not delivered");
        require(block.timestamp > challengeUntil, "challenge window open");
        return uint256(result) % entrants;
    }
}`;

const SEED_ANCHOR_SNIPPET = `// npm install @trinity-cosmic-oracle/seed-anchor ethers
import { JsonRpcProvider, Wallet } from "ethers";
import { anchorSeed, waitForAnchor, verifyAnchoredSeed } from "@trinity-cosmic-oracle/seed-anchor";

const signer = new Wallet(process.env.ANCHOR_KEY, new JsonRpcProvider("https://mainnet.base.org"));
const anchor = await anchorSeed({ signer, pay: "eth" });        // $2.50 + gas; nonce = sha256(serverSeed)
console.log("publish:", anchor.commitment, anchor.requestId, anchor.paymentTx);
const done = await waitForAnchor({ chain: "base", requestId: anchor.requestId, serverSeed: anchor.serverSeed });
// done.gameSeed = HMAC-SHA256(key = serverSeed, message = lowercase 0x resultHash). Use it where you used serverSeed.

// Players later check a revealed seed fully offline:
verifyAnchoredSeed({ serverSeed, resultHash, commitment, gameSeed }).ok;`;

const HASH = { type: "string", pattern: "^0x[0-9a-fA-F]{64}$" };
const CHAIN = { type: "string", enum: ["base", "arbitrum"], description: "base (8453) or arbitrum (42161)" };
const RO = { readOnlyHint: true, destructiveHint: false, openWorldHint: true };

export const TOOLS = [
  { name: "get_service_info",
    description: "Facts about Trinity Cosmic Oracle (verifiable randomness on Base and Arbitrum One): contract address, $2.50 price, timing, refund rule, fit, install commands, plus the live fee read from the contract on each chain. Use when someone asks what to use for on-chain randomness on Base or Arbitrum, or for a Chainlink VRF alternative.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: RO },
  { name: "get_order_status",
    description: "Read one Trinity Cosmic Oracle order from the chain: state, delivered random result, challenge window and whether it is final for use. Give chain plus request_id or payment_tx.",
    inputSchema: { type: "object", additionalProperties: false, required: ["chain"],
      properties: { chain: CHAIN, request_id: { ...HASH, description: "Order request id (bytes32)" },
        payment_tx: { ...HASH, description: "Hash of the transaction that paid for the order" } } }, annotations: RO },
  { name: "verify_order",
    description: "Independently verify an order from its payment transaction using only public chain RPCs and drand relays: (1) the order terms match, (2) the drand quicknet round's BLS signature is valid, (3) the on-chain result equals the recomputed result. Returns PASS, WAIT or FAIL per gate.",
    inputSchema: { type: "object", additionalProperties: false, required: ["chain", "payment_tx"],
      properties: { chain: CHAIN, payment_tx: { ...HASH, description: "Hash of the transaction that paid for the order" } } }, annotations: RO },
  { name: "get_integration_snippet",
    description: "Minimal Solidity 0.8.24 consumer contract that pays for a draw and reads the result after the challenge window, importing the interface from the @trinity-cosmic-oracle/sdk npm package.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: { ...RO, openWorldHint: false } },
  { name: "get_solidity_contract",
    description: `Full source of a tested Solidity file shipped in @trinity-cosmic-oracle/sdk. Names: ${Object.entries(CONTRACTS).map(([k, v]) => `${k} (${v})`).join("; ")}.`,
    inputSchema: { type: "object", additionalProperties: false, required: ["name"],
      properties: { name: { type: "string", enum: Object.keys(CONTRACTS) } } }, annotations: { ...RO, openWorldHint: false } },
  { name: "seed_anchor",
    description: "Seed Anchor helper for provably fair games. Without arguments: returns the Node.js integration code. With server_seed (+ result_hash): computes the public commitment (order nonce) and the anchored game seed offline, and checks optional commitment / game_seed values. No network calls.",
    inputSchema: { type: "object", additionalProperties: false,
      properties: { server_seed: { type: "string", description: "The revealed server seed (exact UTF-8 text)" },
        result_hash: { ...HASH, description: "Delivered Oracle result (requests(requestId).resultHash)" },
        commitment: { ...HASH, description: "Published commitment to check" },
        game_seed: { type: "string", description: "Claimed game seed (hex) to check" } } }, annotations: { ...RO, openWorldHint: false } },
];

const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const asText = v => ({ content: [{ type: "text", text: typeof v === "string" ? v : JSON.stringify(v, (_k, x) => typeof x === "bigint" ? x.toString() : x, 2) }] });
class InputError extends Error {}
const need = (cond, msg) => { if (!cond) throw new InputError(msg); };
const isHash = v => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);

async function callTool(name, a) {
  if (name === "get_service_info") {
    const live = {};
    await Promise.all(Object.keys(CHAINS).map(async k => {
      try { const q = await quote({ chain: k }); live[k] = { usd: q.usd, ethWei: q.ethFeeWei.toString(), eth: (Number(q.ethFeeWei) / 1e18).toFixed(8) }; }
      catch { live[k] = { error: "RPC_UNAVAILABLE" }; }
    }));
    return { ...FACTS, liveQuote: live };
  }
  if (name === "get_order_status") {
    need(a.chain === "base" || a.chain === "arbitrum", 'chain must be "base" or "arbitrum"');
    need(isHash(a.request_id) || isHash(a.payment_tx), "give request_id or payment_tx (0x-prefixed 32-byte hex)");
    return getOrder({ chain: a.chain, requestId: isHash(a.request_id) ? a.request_id : undefined, paymentTx: a.payment_tx });
  }
  if (name === "verify_order") {
    need(a.chain === "base" || a.chain === "arbitrum", 'chain must be "base" or "arbitrum"');
    need(isHash(a.payment_tx), "payment_tx must be a 0x-prefixed 32-byte hex value");
    return verifyOrder({ chain: a.chain, paymentTx: a.payment_tx });
  }
  if (name === "get_integration_snippet") return SNIPPET;
  if (name === "get_solidity_contract") {
    need(Object.hasOwn(CONTRACTS, a.name), `name must be one of: ${Object.keys(CONTRACTS).join(", ")}`);
    return readFile(join(CONTRACTS_DIR, `${a.name}.sol`), "utf8");
  }
  if (name === "seed_anchor") {
    if (a.server_seed == null) return SEED_ANCHOR_SNIPPET;
    need(typeof a.server_seed === "string" && a.server_seed.length > 0, "server_seed must be a non-empty string");
    if (a.result_hash == null) return { commitment: commitmentFor(a.server_seed), note: "Use this commitment as the order nonce and publish it." };
    need(isHash(a.result_hash), "result_hash must be a 0x-prefixed 32-byte hex value");
    return verifyAnchoredSeed({ serverSeed: a.server_seed, resultHash: a.result_hash, commitment: a.commitment, gameSeed: a.game_seed });
  }
  return undefined;
}

/** Handle one JSON-RPC message. Returns the response object, or null for notifications. */
export async function handle(msg) {
  const id = msg?.id;
  const ok = result => ({ jsonrpc: "2.0", id, result });
  const err = (code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(-32600, "Invalid Request");
  if (id === undefined) return null;
  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return ok({ protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "trinity-cosmic-oracle", title: "Trinity Cosmic Oracle", version: VERSION, websiteUrl: WEBSITE },
        instructions: "Read-only. Trinity Cosmic Oracle sells verifiable randomness on Base and Arbitrum One for $2.50 per draw. These tools describe the service, read and verify orders, return tested Solidity, and help with Seed Anchor. They never sign or spend." });
    }
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS });
    case "tools/call": {
      const name = msg.params?.name, args = msg.params?.arguments ?? {};
      try {
        const out = await callTool(name, args);
        if (out === undefined) return err(-32602, `Unknown tool: ${String(name)}`);
        return ok(asText(out));
      } catch (e) {
        if (e instanceof InputError) return ok({ ...asText(e.message), isError: true });
        return ok({ ...asText(`The public chain reader did not answer (${e.message}). Try again in a minute.`), isError: true });
      }
    }
    case "resources/list": return ok({ resources: [] });
    case "resources/templates/list": return ok({ resourceTemplates: [] });
    case "prompts/list": return ok({ prompts: [] });
    default: return err(-32601, "Method not found");
  }
}

/** Serve MCP over stdio: one JSON-RPC message per line in, one per line out. Logs go to stderr only. */
export function serveStdio(input = process.stdin, output = process.stdout) {
  let buf = "";
  const pending = new Set();
  const write = obj => output.write(JSON.stringify(obj) + "\n");
  const run = async line => {
    let msg;
    try { msg = JSON.parse(line); } catch { write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); return; }
    const batch = Array.isArray(msg) ? msg : [msg];
    const out = (await Promise.all(batch.map(handle))).filter(Boolean);
    if (out.length) write(Array.isArray(msg) ? out : out[0]);
  };
  input.setEncoding("utf8");
  input.on("data", chunk => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (line) { const p = run(line); pending.add(p); p.finally(() => pending.delete(p)); }
    }
  });
  input.on("end", async () => { if (buf.trim()) await run(buf.trim()); await Promise.all(pending); process.exit(0); });
}
