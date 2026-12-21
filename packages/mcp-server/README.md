# @trinity-cosmic-oracle/mcp-server

Read-only MCP server for **Trinity Cosmic Oracle** — **cosmic-fused, verifiable on-chain randomness for smart contracts on Base and Arbitrum One**, binding real-time space-weather telemetry from **7 live NOAA satellite feeds** (hashed every 60s into an append-only SHA-256 Merkle tree) to future **drand quicknet** pulses.

Available in three **$2.50 flat** tiers (paid in Circle USDC or TWAP-quoted ETH — **no LINK token, no subscription**):

* **1 Scheduled Draw ($2.50 flat)** — pull model (no callback), 2–3 min delivery + 5-min finality window, 17-min full refund, optional cosmic salting (`TRINITY_COSMIC_SALT_V1`). Contract: `0xf6D7335C95239DD697518e575cb0caFD5560099c`.
* **1 Seed Anchor ($2.50 flat)** — off-chain provably fair casino/raffle server-seed anchoring with HMAC-SHA256 derivation. Contract: `0xf6D7335C95239DD697518e575cb0caFD5560099c`.
* **50 Fast-Lane Draws ($2.50 pack / $0.05 single)** — on-chain EIP-2537 BLS12-381 verification over drand quicknet, ~4.5 s measured median delivery, push callback (`<= 150,000` gas), automatic 3-min refund. Contract: `0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3`.

Each draw locks to a future public [drand quicknet](https://drand.love) round, so nobody — including the oracle operator — can know or choose the result in advance. Anyone can independently verify any order or live space-weather witness at [trinityoracle.dev](https://trinityoracle.dev/).

```bash
npx -y @trinity-cosmic-oracle/mcp-server
```

It never signs, never spends and never asks for keys. Chain reads go straight to public RPCs and drand relays.

## Add it to your client

Claude Desktop, Cursor, Windsurf, Cline, VS Code and other MCP clients:

```json
{
  "mcpServers": {
    "trinity-cosmic-oracle": { "command": "npx", "args": ["-y", "@trinity-cosmic-oracle/mcp-server"] }
  }
}
```

Claude Code: `claude mcp add trinity-cosmic-oracle -- npx -y @trinity-cosmic-oracle/mcp-server`

Prefer no install? The same service runs remotely at `https://trinityoracle.dev/api/oracle-v2/mcp` (Streamable HTTP).

## Tools

| Tool | What it returns |
|---|---|
| `get_service_info` | Contracts (Scheduled v2 + Fast Lane v1), chains, all 3 $2.50 tiers, Cosmic Salting spec, live ETH quotes |
| `get_order_status` | Scheduled v2 order state, random result, challenge window, and finality |
| `verify_order` | Independent 3-gate check of a Scheduled v2 order against drand (optional Cosmic-Salt `paymentId` check) |
| `verify_cosmic_draw` | Verify Pre-Committed Cosmic-Salted Scheduled v2 draws (on-chain via `payment_tx` or offline via `payer` + `expected_payment_id`) |
| `get_fast_lane_status` | Fast Lane v1 draw status, locked drand round, `randomWord`, and 3-min refund eligibility |
| `verify_fast_lane_order` | Independent 3-gate check of a Fast Lane v1 draw against drand quicknet |
| `prepare_fast_lane_tx` | Non-custodial Fast Lane v1 calldata (`buy_pack_eth`, `buy_pack_usdc`, `request_fast`, `request_fast_eth`, `claim_refund`) |
| `get_integration_snippet` | Minimal Solidity 0.8.24 consumer (`topic: "eth_pull"`, `"fast_lane"`, or `"cosmic_salt"`) |
| `get_solidity_contract` | Full tested source: Scheduled v2 & Fast Lane v1 interfaces and starters |
| `seed_anchor` | Seed Anchor code, or offline commitment / game-seed computation and checks |
| `get_cosmic_beacon_latest` | Latest 60-second signed 7-satellite NOAA Cosmic Beacon packet with `usage_boundary` |
| `get_beacon_health` | Live Cosmic Beacon health, Ed25519 audit status, and public GitHub witness continuity |

**Honest cryptographic boundary:** League of Entropy `drand` quicknet supplies 100% of unpredictability and unbiasability; Pre-Committed Cosmic Salting folds a live NOAA Beacon `packet_hash` into the Scheduled v2 `nonce` at payment time for verifiable physical-world provenance. Standalone Beacon outputs are public provenance only and never a VRF.

Good fit: scheduled raffles, NFT allowlists and reveals, tournament seeding, DAO / jury selection, provably fair casino Seed Anchor, and fast on-chain dice/games (~4.5 s median callback).
Not a fit: callbacks requiring >150,000 gas, or sub-2-second same-block games.

Related: [`@trinity-cosmic-oracle/sdk`](https://www.npmjs.com/package/@trinity-cosmic-oracle/sdk) · [`@trinity-cosmic-oracle/seed-anchor`](https://www.npmjs.com/package/@trinity-cosmic-oracle/seed-anchor) · [llms-full.txt](https://trinityoracle.dev/llms-full.txt) · [Glama listing](https://glama.ai/mcp/connectors/dev.trinityoracle/oracle)

MIT License
