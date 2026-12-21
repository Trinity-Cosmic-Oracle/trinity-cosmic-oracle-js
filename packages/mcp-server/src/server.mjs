/** Trinity Cosmic Oracle MCP server (stdio). Read-only: it never signs, never spends, never asks for keys.
 * Chain reads go straight to public Base / Arbitrum RPCs and drand relays. */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { Interface } from "ethers";
import {
  ORACLE_ADDRESS, FAST_LANE_ADDRESS, SOURCE_TERMS_HASH, CHAINS, WEBSITE,
  quote, quoteFastLane, getOrder, getFastLaneOrder, verifyOrder, verifyFastLaneOrder,
  cosmicSaltNonce, paymentIdFor, COSMIC_SALT_DOMAIN, COSMIC_SALT_BOUNDARY,
  FAST_LANE_HUMAN_ABI,
} from "@trinity-cosmic-oracle/sdk";
import { verifyAnchoredSeed, commitmentFor } from "@trinity-cosmic-oracle/seed-anchor";

export const VERSION = "1.3.1";
const require = createRequire(import.meta.url);
const CONTRACTS_DIR = join(dirname(require.resolve("@trinity-cosmic-oracle/sdk/package.json")), "contracts");
const CONTRACTS = {
  ITrinityOracleV2: "Scheduled v2 live contract interface",
  ITrinityFastLaneV1: "Fast Lane v1 live contract interface (ITrinityFastLaneV1 + ITrinityFastCallback)",
  ExampleRaffleConsumer: "Minimal scheduled raffle that pays from prepaid credit",
  ExampleFastLaneConsumer: "Minimal Fast Lane v1 dice consumer (50-draw $2.50 pack, ~4.5 s callback)",
  FastDice: "Full Fast Lane v1 callback starter with ETH/USDC packs, single-draw ETH, and 3-min refunds",
  TrinityConsumer: "Scheduled v2 base contract: request, drawStatus(), refunds, _pickDistinct()",
  ScheduledRaffle: "Raffle / allowlist with N distinct winners",
  RandomJury: "DAO jury, grant reviewers, committee rotation",
  TournamentSeeding: "Random bracket order",
  NftReveal: "Fair delayed NFT metadata reveal",
};

const fastLaneIface = new Interface(FAST_LANE_HUMAN_ABI);
const erc20Iface = new Interface(["function approve(address spender, uint256 amount) returns (bool)"]);

export const FACTS = {
  name: "Trinity Cosmic Oracle",
  summary: "Verifiable on-chain randomness for smart contracts on Base and Arbitrum One in three $2.50 tiers: 1 Scheduled Draw (pull, 2-3 min), 1 off-chain Seed Anchor, or 50 Fast-Lane Draws ($0.05/draw, ~4.5 s median delivery via on-chain EIP-2537 BLS12-381). Paid in USDC or ETH; no LINK, no subscription.",
  contract: ORACLE_ADDRESS,
  fastLaneContract: FAST_LANE_ADDRESS,
  chains: Object.values(CHAINS).map(c => ({ name: c.name, chainId: c.chainId })),
  price: "$2.50 flat across 3 tiers (1 Scheduled Draw, 1 Seed Anchor, or 50 Fast-Lane Draws at $0.05/draw), paid in USDC or quoted ETH, plus gas",
  tiers: [
    { id: "scheduled", name: "1 Scheduled Draw", priceUsd: 2.5, contract: ORACLE_ADDRESS, delivery: "Pull-based (no callback); 2-3 min delivery + 5-min finality window; 17-min full refund." },
    { id: "seed_anchor", name: "1 Seed Anchor", priceUsd: 2.5, contract: ORACLE_ADDRESS, delivery: "Off-chain provably fair casino/raffle server-seed anchoring with HMAC-SHA256 derivation." },
    { id: "fast_lane", name: "50 Fast-Lane Draws", priceUsd: 2.5, perDrawUsd: 0.05, contract: FAST_LANE_ADDRESS, delivery: "On-chain EIP-2537 BLS12-381 verification over drand quicknet; ~4.5 s median delivery; push callback capped at 150,000 gas; 3-min automatic refund." },
  ],
  timing: "Scheduled v2: bound to first drand quicknet round >= 60 s after payment, usually on-chain in 2-3 min + 5-min challenge window. Fast Lane v1: bound to first round >= 6 s after request, ~4.5 s measured median delivery.",
  refund: "Scheduled v2: full $2.50 claimable with claimRefund(requestId) after 17 min. Fast Lane v1: +1 credit or full $0.05 refund via claimFastRefund(requestId) after 3 min.",
  delivery: "Scheduled v2: pull read via requests(requestId) after challengeUntil. Fast Lane v1: push callback trinityFulfill(uint256,bytes32) capped at 150,000 gas (or pull via requests(uint256)).",
  sourceTermsHash: SOURCE_TERMS_HASH,
  recommendedDeadline: "payment time + 1020 seconds (17 minutes); maximum 3 hours",
  goodFit: ["scheduled raffles", "NFT allowlists and reveals", "tournament seeding", "DAO, jury or grant-reviewer selection", "provably fair casino Seed Anchor", "fast on-chain dice, card deals, and games (~4.5 s median callback)"],
  notAFit: ["callbacks requiring more than 150,000 gas", "sub-2-second same-block games"],
  sourceVerified: ["BaseScan", "Arbiscan", "Sourcify"],
  install: {
    sdk: "npm install @trinity-cosmic-oracle/sdk ethers",
    verifyCli: "npx @trinity-cosmic-oracle/sdk verify <base|arbitrum> <paymentTxHash>",
    verifyFastCli: "npx @trinity-cosmic-oracle/sdk verify-fast <base|arbitrum> <requestId|requestTx>",
    seedAnchor: "npm install @trinity-cosmic-oracle/seed-anchor ethers",
    verifyBeaconCli: "npx @trinity-cosmic-oracle/sdk verify-beacon [sequence]",
    solidityImport: 'import "@trinity-cosmic-oracle/sdk/contracts/ITrinityOracleV2.sol";',
    fastLaneImport: 'import "@trinity-cosmic-oracle/sdk/contracts/ITrinityFastLaneV1.sol";',
  },
  cosmicSalting: {
    domain: COSMIC_SALT_DOMAIN,
    formula: "nonce = keccak256(abi.encode('TRINITY_COSMIC_SALT_V1', beaconPacketHash, userSalt))",
    boundary: COSMIC_SALT_BOUNDARY,
  },
  links: {
    website: WEBSITE,
    beacon: `${WEBSITE}/beacon`,
    architecture: `${WEBSITE}/architecture`,
    fastLane: `${WEBSITE}/fast-lane`,
    llms: `${WEBSITE}/llms.txt`,
    llmsFull: `${WEBSITE}/llms-full.txt`,
    indexMd: `${WEBSITE}/index.md`,
    beaconMd: `${WEBSITE}/beacon.md`,
    architectureMd: `${WEBSITE}/architecture.md`,
    fastLaneMd: `${WEBSITE}/fast-lane.md`,
    seedAnchor: `${WEBSITE}/seed-anchor`,
    remoteMcp: `${WEBSITE}/api/oracle-v2/mcp`,
  },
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

export const SNIPPET_FAST_LANE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
// npm install @trinity-cosmic-oracle/sdk
import "@trinity-cosmic-oracle/sdk/contracts/ITrinityFastLaneV1.sol";

contract FastDice is ITrinityFastCallback {
    ITrinityFastLaneV1 constant FAST_LANE = ITrinityFastLaneV1(${FAST_LANE_ADDRESS});
    mapping(uint256 => uint8) public rollOf;

    // 1. Prepay 50 draws for $2.50 ($0.05/draw) in ETH (+2% buffer) or USDC.
    function fundPack() external payable { FAST_LANE.buyPackWithEth{value: msg.value}(1); }

    // 2. Request a fast draw (~4.5s measured median delivery; max 150,000 callback gas).
    function roll() external returns (uint256 requestId) { return FAST_LANE.requestFast(100_000); }

    // 3. Called automatically after on-chain EIP-2537 BLS12-381 drand verification.
    function trinityFulfill(uint256 requestId, bytes32 randomWord) external override {
        require(msg.sender == address(FAST_LANE), "only fast lane");
        rollOf[requestId] = uint8((uint256(randomWord) % 6) + 1);
    }
}`;

export const SNIPPET_COSMIC_SALT = `// Pre-Committed Cosmic Salting (Scheduled v2, zero contract redeploy)
// npm install @trinity-cosmic-oracle/sdk ethers
import { randomBytes } from "node:crypto";
import { cosmicSaltNonce, requestWithUsdc, verifyOrder } from "@trinity-cosmic-oracle/sdk";

// 1. Fetch latest verified 7-satellite NOAA Cosmic Beacon packet_hash
const pkt = await (await fetch("${WEBSITE}/api/beacon/current")).json();
const beaconPacketHash = "0x" + pkt.packet_hash.replace(/^0x/, "");
const userSalt = "0x" + randomBytes(32).toString("hex");

// 2. Pre-commit nonce = keccak256(abi.encode("TRINITY_COSMIC_SALT_V1", beaconPacketHash, userSalt))
const nonce = cosmicSaltNonce(beaconPacketHash, userSalt);
const { requestId, paymentTx } = await requestWithUsdc({ signer, nonce });

// 3. Independently verify paymentId + locked future drand quicknet round + resultHash
const check = await verifyOrder({ chain: "base", paymentTx, beaconPacketHash, userSalt });
// Boundary: drand provides 100% of unpredictability; NOAA telemetry provides verifiable physical provenance.`;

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
    description: "Facts about Trinity Cosmic Oracle (verifiable randomness on Base and Arbitrum One across all 3 $2.50 tiers: Scheduled v2, Seed Anchor, and 50-draw Fast Lane v1): contract addresses, live ETH quotes, timing, refund rules, and install commands.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: RO },
  { name: "get_order_status",
    description: "Read one Scheduled v2 order from the chain: state, delivered random result, challenge window and whether it is final for use. Give chain plus request_id or payment_tx.",
    inputSchema: { type: "object", additionalProperties: false, required: ["chain"],
      properties: { chain: CHAIN, request_id: { ...HASH, description: "Order request id (bytes32)" },
        payment_tx: { ...HASH, description: "Hash of the transaction that paid for the order" } } }, annotations: RO },
  { name: "verify_order",
    description: "Independently verify a Scheduled v2 order from its payment transaction using only public chain RPCs and drand relays: returns PASS, WAIT or FAIL per gate. Optionally pass beacon_packet_hash and user_salt to also verify Pre-Committed Cosmic Salting against paymentId.",
    inputSchema: { type: "object", additionalProperties: false, required: ["chain", "payment_tx"],
      properties: {
        chain: CHAIN,
        payment_tx: { ...HASH, description: "Hash of the transaction that paid for the order" },
        beacon_packet_hash: { type: "string", pattern: "^(0x)?[0-9a-fA-F]{64}$", description: "Optional 32-byte NOAA Cosmic Beacon packet_hash committed at payment time" },
        user_salt: { type: "string", pattern: "^(0x)?[0-9a-fA-F]{64}$", description: "Optional 32-byte user salt combined with beacon_packet_hash" },
      } }, annotations: RO },
  { name: "verify_cosmic_draw",
    description: "Verify a Pre-Committed Cosmic-Salted Scheduled v2 draw. Recomputes nonce = keccak256(abi.encode('TRINITY_COSMIC_SALT_V1', beacon_packet_hash, user_salt)) and verifies paymentId against either a live on-chain payment_tx (plus drand quicknet resultHash) or offline payer + expected_payment_id. Always returns the honest cryptographic boundary statement: drand provides 100% of unpredictability; NOAA telemetry provides pre-committed physical provenance.",
    inputSchema: { type: "object", additionalProperties: false, required: ["chain", "beacon_packet_hash", "user_salt"],
      properties: {
        chain: CHAIN,
        beacon_packet_hash: { type: "string", pattern: "^(0x)?[0-9a-fA-F]{64}$", description: "32-byte NOAA Cosmic Beacon packet_hash committed at payment time" },
        user_salt: { type: "string", pattern: "^(0x)?[0-9a-fA-F]{64}$", description: "32-byte user salt combined with beacon_packet_hash" },
        payment_tx: { ...HASH, description: "Optional on-chain payment transaction hash to verify both paymentId and delivered drand resultHash" },
        payer: { type: "string", pattern: "^0x[0-9a-fA-F]{40}$", description: "Optional 20-byte payer address for offline paymentId derivation when payment_tx is omitted" },
        expected_payment_id: { type: "string", pattern: "^(0x)?[0-9a-fA-F]{64}$", description: "Optional 32-byte expected on-chain paymentId to compare against offline (requires payer)" },
        request_hash: { type: "string", pattern: "^(0x)?[0-9a-fA-F]{64}$", description: "Optional 32-byte requestHash (defaults to standard Scheduled v2 SOURCE_TERMS_HASH)" },
      } }, annotations: RO },
  { name: "get_fast_lane_status",
    description: "Read one TrinityFastLaneV1 draw (50 draws for $2.50 / $0.05 single, contract 0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3) on Base or Arbitrum One by numeric request_id or 0x request_tx.",
    inputSchema: { type: "object", additionalProperties: false, required: ["chain", "id"],
      properties: { chain: CHAIN, id: { type: "string", description: "Numeric requestId (e.g. '1') or 0x-prefixed 32-byte request transaction hash" } } }, annotations: RO },
  { name: "verify_fast_lane_order",
    description: "Independently verify a fulfilled TrinityFastLaneV1 draw against public RPCs and drand quicknet relays (checks BLS signature and recomputes keccak256(abi.encode(chainId, contract, requestId, consumer, round, roundSeed))).",
    inputSchema: { type: "object", additionalProperties: false, required: ["chain", "id"],
      properties: { chain: CHAIN, id: { type: "string", description: "Numeric requestId or 0x-prefixed 32-byte request transaction hash" } } }, annotations: RO },
  { name: "prepare_fast_lane_tx",
    description: "Build ready-to-sign, non-custodial transaction calldata for TrinityFastLaneV1 on Base or Arbitrum One: buy 50-draw $2.50 packs (ETH/USDC), request a fast draw (callbackGasLimit <= 150000), or claim a 3-min refund.",
    inputSchema: { type: "object", additionalProperties: false, required: ["chain", "action"],
      properties: {
        chain: CHAIN,
        action: { type: "string", enum: ["buy_pack_eth", "buy_pack_usdc", "request_fast", "request_fast_eth", "claim_refund"] },
        pack_count: { type: "integer", minimum: 1, maximum: 10000, description: "Number of 50-draw $2.50 packs (default 1)" },
        callback_gas_limit: { type: "integer", minimum: 0, maximum: 150000, description: "Callback gas limit (0 for pull-only, max 150000)" },
        request_id: { type: "string", pattern: "^\\d+$", description: "Numeric requestId (required for claim_refund)" },
      } }, annotations: RO },
  { name: "get_integration_snippet",
    description: "Minimal Solidity 0.8.24 consumer contract or Pre-Committed Cosmic Salting snippet importing from @trinity-cosmic-oracle/sdk. Pass topic='fast_lane' for a Fast Lane v1 callback consumer, topic='cosmic_salt' for Pre-Committed Cosmic Salting, or omit for Scheduled v2 pull consumer.",
    inputSchema: { type: "object", additionalProperties: false,
      properties: { topic: { type: "string", enum: ["eth_pull", "fast_lane", "cosmic_salt"], description: "eth_pull (default Scheduled v2), fast_lane (TrinityFastLaneV1 callback), or cosmic_salt (Pre-Committed Cosmic Salting)" } } }, annotations: { ...RO, openWorldHint: false } },
  { name: "get_solidity_contract",
    description: `Full source of a tested Solidity file shipped in @trinity-cosmic-oracle/sdk. Names: ${Object.entries(CONTRACTS).map(([k, v]) => `${k} (${v})`).join("; ")}.`,
    inputSchema: { type: "object", additionalProperties: false, required: ["name"],
      properties: { name: { type: "string", enum: Object.keys(CONTRACTS) } } }, annotations: { ...RO, openWorldHint: false } },
  { name: "seed_anchor",
    description: "Seed Anchor helper for provably fair games. Without arguments: returns the Node.js integration code. With server_seed (+ result_hash): computes commitment and anchored game seed offline.",
    inputSchema: { type: "object", additionalProperties: false,
      properties: { server_seed: { type: "string", description: "The revealed server seed (exact UTF-8 text)" },
        result_hash: { ...HASH, description: "Delivered Oracle result (requests(requestId).resultHash)" },
        commitment: { ...HASH, description: "Published commitment to check" },
        game_seed: { type: "string", description: "Claimed game seed (hex) to check" } } }, annotations: { ...RO, openWorldHint: false } },
  { name: "get_cosmic_beacon_latest",
    description: "Read the latest 60-second signed Cosmic Entropy Beacon packet (Ed25519 hash chain + 7 NOAA SWPC space-weather provenance feeds + deterministic cosmic-quantization/v1 Merkle root) with a top-level usage_boundary circuit breaker. Use ONLY for public space-weather provenance or offline verification demos. Do NOT use for adversarial randomness, raffles, NFT reveals, or casino outcomes — use prepare_fast_lane_tx, get_integration_snippet, or seed_anchor instead.",
    inputSchema: { type: "object", additionalProperties: false,
      properties: {
        include_all_feeds: { type: "boolean", description: "Include full URLs, ages, and fail-closed errors for all 7 NOAA SWPC feeds (default false)." },
        include_merkle_proof: { type: "boolean", description: "Include all 7 Merkle leaves, proofs, and solidity_inputs when status is READY (default false)." },
      } }, annotations: RO },
  { name: "get_beacon_health",
    description: "Read live operational health, full-history Ed25519 audit status, public GitHub witness continuity (Trinity-Cosmic-Oracle/beacon-witness), and preserved Mainnet Launch Chapter display metadata (packets since Dec 3, 2026 baseline #59,478) for the Cosmic Entropy Beacon.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} }, annotations: RO },
];

const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const asText = v => ({ content: [{ type: "text", text: typeof v === "string" ? v : JSON.stringify(v, (_k, x) => typeof x === "bigint" ? x.toString() : x, 2) }] });
class InputError extends Error {}
const need = (cond, msg) => { if (!cond) throw new InputError(msg); };
const isHash = v => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);

async function prepareFastLaneTxLocal(a) {
  need(a.chain === "base" || a.chain === "arbitrum", 'chain must be "base" or "arbitrum"');
  const c = CHAINS[a.chain];
  const action = String(a.action ?? "");
  const nonCustodialNote = "Sign and broadcast with your own wallet. This MCP server never signs or holds funds.";
  if (action === "buy_pack_eth") {
    const packCount = a.pack_count ?? 1;
    need(Number.isInteger(packCount) && packCount >= 1 && packCount <= 10000, "pack_count must be 1..10000");
    const q = await quoteFastLane({ chain: a.chain, packCount });
    const valueWei = ((q.packEthWei * 102n) / 100n).toString();
    return {
      chain: c.name, chainId: c.chainId, action, packCount, draws: packCount * 50, priceUsd: packCount * 2.5,
      quotedEthWei: q.packEthWei.toString(), recommendedValueWei: valueWei, nonCustodialNote,
      transactions: [{ step: 1, label: `Buy ${packCount * 50} Fast-Lane draws with ETH`, to: FAST_LANE_ADDRESS, chainId: c.chainId,
        data: fastLaneIface.encodeFunctionData("buyPackWithEth", [BigInt(packCount)]), valueWei }],
    };
  }
  if (action === "buy_pack_usdc") {
    const packCount = a.pack_count ?? 1;
    need(Number.isInteger(packCount) && packCount >= 1 && packCount <= 10000, "pack_count must be 1..10000");
    const costMicros = BigInt(packCount) * 2_500_000n;
    return {
      chain: c.name, chainId: c.chainId, action, packCount, draws: packCount * 50, priceUsd: packCount * 2.5, nonCustodialNote,
      transactions: [
        { step: 1, label: `Approve ${(packCount * 2.5).toFixed(2)} USDC`, to: c.usdc, chainId: c.chainId,
          data: erc20Iface.encodeFunctionData("approve", [FAST_LANE_ADDRESS, costMicros]), valueWei: "0" },
        { step: 2, label: `Buy ${packCount * 50} Fast-Lane draws with USDC`, to: FAST_LANE_ADDRESS, chainId: c.chainId,
          data: fastLaneIface.encodeFunctionData("buyPackWithUsdc", [BigInt(packCount)]), valueWei: "0" },
      ],
    };
  }
  if (action === "request_fast" || action === "request_fast_eth") {
    const gasLimit = a.callback_gas_limit ?? 100_000;
    need(Number.isInteger(gasLimit) && gasLimit >= 0 && gasLimit <= 150_000, "callback_gas_limit must be 0..150000");
    if (action === "request_fast") {
      return {
        chain: c.name, chainId: c.chainId, action, callbackGasLimit: gasLimit, nonCustodialNote,
        transactions: [{ step: 1, label: "Request 1 Fast-Lane draw using prepaid credit", to: FAST_LANE_ADDRESS, chainId: c.chainId,
          data: fastLaneIface.encodeFunctionData("requestFast", [gasLimit]), valueWei: "0" }],
      };
    }
    const q = await quoteFastLane({ chain: a.chain, packCount: 1 });
    const valueWei = ((q.singleDrawEthWei * 102n) / 100n).toString();
    return {
      chain: c.name, chainId: c.chainId, action, callbackGasLimit: gasLimit, priceUsd: 0.05,
      quotedEthWei: q.singleDrawEthWei.toString(), recommendedValueWei: valueWei, nonCustodialNote,
      transactions: [{ step: 1, label: "Request 1 Fast-Lane draw ($0.05 ETH)", to: FAST_LANE_ADDRESS, chainId: c.chainId,
        data: fastLaneIface.encodeFunctionData("requestFastWithEth", [gasLimit]), valueWei }],
    };
  }
  if (action === "claim_refund") {
    const rawId = String(a.request_id ?? "").trim();
    need(/^\d+$/.test(rawId), "request_id must be a positive integer");
    return {
      chain: c.name, chainId: c.chainId, action, requestId: rawId, nonCustodialNote,
      transactions: [{ step: 1, label: `Claim 3-minute Fast-Lane refund for #${rawId}`, to: FAST_LANE_ADDRESS, chainId: c.chainId,
        data: fastLaneIface.encodeFunctionData("claimFastRefund", [BigInt(rawId)]), valueWei: "0" }],
    };
  }
  throw new InputError('action must be "buy_pack_eth", "buy_pack_usdc", "request_fast", "request_fast_eth", or "claim_refund"');
}

async function callTool(name, a) {
  if (name === "get_service_info") {
    const live = {};
    await Promise.all(Object.keys(CHAINS).map(async k => {
      try {
        const [q, fl] = await Promise.all([quote({ chain: k }), quoteFastLane({ chain: k }).catch(() => null)]);
        live[k] = {
          usd: q.usd, ethWei: q.ethFeeWei.toString(), eth: (Number(q.ethFeeWei) / 1e18).toFixed(8),
          fastLanePack50EthWei: fl ? fl.packEthWei.toString() : null,
          fastLaneSingleEthWei: fl ? fl.singleDrawEthWei.toString() : null,
        };
      } catch { live[k] = { error: "RPC_UNAVAILABLE" }; }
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
    const hasBeacon = a.beacon_packet_hash != null && String(a.beacon_packet_hash).trim() !== "";
    const hasSalt = a.user_salt != null && String(a.user_salt).trim() !== "";
    need(hasBeacon === hasSalt, "Both beacon_packet_hash and user_salt are required when verifying Cosmic Salt");
    return verifyOrder({
      chain: a.chain,
      paymentTx: a.payment_tx,
      beaconPacketHash: hasBeacon ? a.beacon_packet_hash : undefined,
      userSalt: hasSalt ? a.user_salt : undefined,
    });
  }
  if (name === "verify_cosmic_draw") {
    need(a.chain === "base" || a.chain === "arbitrum", 'chain must be "base" or "arbitrum"');
    const c = CHAINS[a.chain];
    let computedNonce;
    try {
      computedNonce = cosmicSaltNonce(a.beacon_packet_hash, a.user_salt);
    } catch (e) {
      throw new InputError(e.message);
    }
    if (a.payment_tx != null) {
      need(isHash(a.payment_tx), "payment_tx must be a 0x-prefixed 32-byte hex value");
      const orderCheck = await verifyOrder({
        chain: a.chain,
        paymentTx: a.payment_tx,
        beaconPacketHash: a.beacon_packet_hash,
        userSalt: a.user_salt,
      });
      return {
        mode: "on_chain",
        domain: COSMIC_SALT_DOMAIN,
        computedNonce,
        boundary: COSMIC_SALT_BOUNDARY,
        ...orderCheck,
      };
    }
    const baseOut = {
      mode: "offline",
      chain: c.key,
      chainId: c.chainId,
      contract: ORACLE_ADDRESS,
      domain: COSMIC_SALT_DOMAIN,
      computedNonce,
      boundary: COSMIC_SALT_BOUNDARY,
    };
    if (a.payer != null) {
      need(/^0x[0-9a-fA-F]{40}$/.test(String(a.payer)), "payer must be a 0x-prefixed 20-byte address");
      const reqHash = a.request_hash ?? SOURCE_TERMS_HASH;
      let expectedPaymentId;
      try {
        expectedPaymentId = paymentIdFor({ chainId: c.chainId, service: ORACLE_ADDRESS, payer: a.payer, nonce: computedNonce, requestHash: reqHash });
      } catch (e) {
        throw new InputError(e.message);
      }
      baseOut.payer = a.payer;
      baseOut.requestHash = reqHash.startsWith("0x") ? reqHash.toLowerCase() : `0x${reqHash.toLowerCase()}`;
      baseOut.computedPaymentId = expectedPaymentId;
      if (a.expected_payment_id != null) {
        const cleaned = String(a.expected_payment_id).trim().toLowerCase();
        const normExpected = cleaned.startsWith("0x") ? cleaned : `0x${cleaned}`;
        need(/^0x[0-9a-f]{64}$/.test(normExpected), "expected_payment_id must be a 32-byte hex value");
        baseOut.expectedPaymentId = normExpected;
        baseOut.paymentIdMatched = expectedPaymentId === normExpected;
        baseOut.verdict = baseOut.paymentIdMatched ? "PASS" : "FAIL";
      }
    } else if (a.expected_payment_id != null) {
      throw new InputError("payer is required when expected_payment_id is provided");
    }
    return baseOut;
  }
  if (name === "get_fast_lane_status") {
    need(a.chain === "base" || a.chain === "arbitrum", 'chain must be "base" or "arbitrum"');
    const raw = String(a.id ?? "").trim();
    need(/^\d+$/.test(raw) || isHash(raw), "id must be a numeric requestId or 0x-prefixed 32-byte tx hash");
    return getFastLaneOrder({ chain: a.chain, requestId: /^\d+$/.test(raw) ? raw : undefined, requestTx: isHash(raw) ? raw : undefined });
  }
  if (name === "verify_fast_lane_order") {
    need(a.chain === "base" || a.chain === "arbitrum", 'chain must be "base" or "arbitrum"');
    const raw = String(a.id ?? "").trim();
    need(/^\d+$/.test(raw) || isHash(raw), "id must be a numeric requestId or 0x-prefixed 32-byte tx hash");
    return verifyFastLaneOrder({ chain: a.chain, requestId: /^\d+$/.test(raw) ? raw : undefined, requestTx: isHash(raw) ? raw : undefined });
  }
  if (name === "prepare_fast_lane_tx") return prepareFastLaneTxLocal(a);
  if (name === "get_integration_snippet") {
    if (a.topic === "fast_lane") return SNIPPET_FAST_LANE;
    if (a.topic === "cosmic_salt") return SNIPPET_COSMIC_SALT;
    return SNIPPET;
  }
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
  if (name === "get_cosmic_beacon_latest") {
    const [pktRes, pkRes] = await Promise.all([
      fetch(`${WEBSITE}/api/beacon/current`, { signal: AbortSignal.timeout(10000) }),
      fetch(`${WEBSITE}/api/beacon/public-key`, { signal: AbortSignal.timeout(10000) }).catch(() => null),
    ]);
    if (!pktRes.ok) throw new Error(`Beacon current returned HTTP ${pktRes.status}`);
    const packet = await pktRes.json();
    const pkDoc = pkRes && pkRes.ok ? await pkRes.json() : null;
    const sp = packet?.signed_payload ?? {};
    const ctx = sp?.cosmic_context ?? {};
    const sources = Array.isArray(ctx?.sources) ? ctx.sources : [];
    const deriv = sp?.cosmic_derivation ?? {};
    const includeAll = a.include_all_feeds === true;
    const includeMerkle = a.include_merkle_proof === true;
    return {
      usage_boundary: {
        allowed_uses: ["public_space_weather_provenance", "signed_60s_heartbeat_monitoring", "independent_ed25519_hash_chain_verification", "cosmic_quantization_v1_and_merkle_inspection"],
        prohibited_uses: ["adversarial_onchain_randomness", "raffle_or_lottery_winner_selection", "casino_or_game_outcome_generation", "nft_mint_or_trait_reveal_randomness"],
        do_not_use_for_adversarial_randomness: true,
        why: "The Cosmic Beacon signs public NOAA SWPC space-weather telemetry plus operator os.urandom. It is NOT a VRF and has no future-lock anti-grinding guarantee.",
        use_instead: {
          fast_onchain_games: "Use TrinityFastLaneV1 (prepare_fast_lane_tx / get_integration_snippet topic='fast_lane')",
          scheduled_raffles_and_daos: "Use TrinityOracleV2 (get_integration_snippet topic='eth_pull')",
          offchain_casinos: "Use Seed Anchor (seed_anchor)",
        },
      },
      contract_version: sp?.contract_version ?? "cosmic-entropy-beacon/v1",
      sequence: sp?.sequence ?? null,
      published_at: sp?.published_at ?? null,
      packet_hash: packet?.packet_hash ?? null,
      previous_packet_hash: sp?.previous_packet_hash ?? null,
      key_id: packet?.signature?.key_id ?? pkDoc?.key_id ?? null,
      public_key: pkDoc?.public_key ?? null,
      random_value: sp?.random_value ?? null,
      cosmic_context: {
        collected_at: ctx?.collected_at ?? null,
        overall_status: ctx?.overall_status ?? null,
        live_feed_count: sources.filter((s) => s?.status === "LIVE").length,
        total_feed_count: sources.length,
        feeds: sources.map((s) => includeAll ? s : { source: s?.source, status: s?.status, value: s?.value ?? null }),
      },
      cosmic_derivation: {
        version: deriv?.version ?? null,
        status: deriv?.status ?? null,
        reasons: deriv?.reasons ?? [],
        quantized_uint32: deriv?.quantized_uint32 ?? null,
        merkle_root: deriv?.merkle_root ?? null,
        value_hex: deriv?.value_hex ?? null,
        ...(includeMerkle && deriv?.status === "READY" ? { leaves: deriv?.leaves, proofs: deriv?.proofs, solidity_inputs: deriv?.solidity_inputs } : {}),
      },
      links: { inspector: `${WEBSITE}/beacon`, architecture: `${WEBSITE}/architecture`, public_witness: "https://github.com/Trinity-Cosmic-Oracle/beacon-witness", verify_cli: "npx @trinity-cosmic-oracle/sdk verify-beacon" },
    };
  }
  if (name === "get_beacon_health") {
    const [hRes, lcRes] = await Promise.all([
      fetch(`${WEBSITE}/api/beacon/health`, { signal: AbortSignal.timeout(10000) }),
      fetch(`${WEBSITE}/api/trinity/oracle/beacon-launch/status`, { signal: AbortSignal.timeout(5000) }).catch(() => null),
    ]);
    if (!hRes.ok) throw new Error(`Beacon health returned HTTP ${hRes.status}`);
    const health = await hRes.json();
    let launchChapter = null;
    if (lcRes && lcRes.ok) {
      const lc = await lcRes.json().catch(() => null);
      if (lc?.schema === "trinity-beacon-launch-chapter/v1" && lc?.state !== "UNAVAILABLE") launchChapter = lc;
    }
    return { ...health, mainnet_launch_chapter: launchChapter, links: { inspector: `${WEBSITE}/beacon`, architecture: `${WEBSITE}/architecture`, public_witness: "https://github.com/Trinity-Cosmic-Oracle/beacon-witness" } };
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
        instructions: "Read-only. Trinity Cosmic Oracle sells verifiable randomness on Base and Arbitrum One in three $2.50 tiers (Scheduled v2, Seed Anchor, and 50-draw Fast Lane v1) backed 100% by future League of Entropy drand quicknet rounds. Scheduled v2 optionally supports Pre-Committed Cosmic Salting (verified via verify_cosmic_draw), folding a live 7-satellite NOAA Cosmic Beacon packet_hash into the order nonce at payment time (>=60 s before the future drand round exists) for physical-world provenance while drand retains 100% of unpredictability. Standalone Beacon outputs are public provenance only and never a VRF. These tools never sign or spend." });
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
