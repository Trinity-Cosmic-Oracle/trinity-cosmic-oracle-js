# @trinity-cosmic-oracle/mcp-server

Read-only MCP server for **Trinity Cosmic Oracle** — verifiable randomness on **Base** and **Arbitrum One** across three **$2.50** tiers:
- **Scheduled v2 & Seed Anchor:** `0xf6D7335C95239DD697518e575cb0caFD5560099c` ($2.50 pull draw / Seed Anchor)
- **Fast Lane v1:** `0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3` (50 draws for $2.50 / $0.05 single, ~4.5 s median EIP-2537 BLS12-381 callback)

[trinityoracle.dev](https://trinityoracle.dev)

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
| `get_service_info` | Contracts (Scheduled v2 + Fast Lane v1), chains, all 3 $2.50 tiers, live ETH quotes |
| `get_order_status` | Scheduled v2 order state, random result, challenge window, and finality |
| `verify_order` | Independent 3-gate check of a Scheduled v2 order against drand (PASS / WAIT / FAIL) |
| `get_fast_lane_status` | Fast Lane v1 draw status, locked drand round, `randomWord`, and 3-min refund eligibility |
| `verify_fast_lane_order` | Independent 3-gate check of a Fast Lane v1 draw against drand quicknet |
| `prepare_fast_lane_tx` | Non-custodial Fast Lane v1 calldata (`buy_pack_eth`, `buy_pack_usdc`, `request_fast`, `request_fast_eth`, `claim_refund`) |
| `get_integration_snippet` | Minimal Solidity 0.8.24 consumer (`topic: "eth_pull"` or `"fast_lane"`) |
| `get_solidity_contract` | Full tested source: Scheduled v2 & Fast Lane v1 interfaces and starters |
| `seed_anchor` | Seed Anchor code, or offline commitment / game-seed computation and checks |

Good fit: scheduled raffles, NFT allowlists and reveals, tournament seeding, DAO / jury selection, provably fair casino Seed Anchor, and fast on-chain dice/games (~4.5 s median callback).
Not a fit: callbacks requiring >150,000 gas, or sub-2-second same-block games.

Related: [`@trinity-cosmic-oracle/sdk`](https://www.npmjs.com/package/@trinity-cosmic-oracle/sdk) · [`@trinity-cosmic-oracle/seed-anchor`](https://www.npmjs.com/package/@trinity-cosmic-oracle/seed-anchor)

MIT License
