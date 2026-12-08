# @trinity-cosmic-oracle/mcp-server

Read-only MCP server for **Trinity Cosmic Oracle** — verifiable randomness on **Base** and **Arbitrum One**, **$2.50 flat per draw**.
Contract (same address on both chains): **`0xf6D7335C95239DD697518e575cb0caFD5560099c`** · [trinityoracle.dev](https://trinityoracle.dev)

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
| `get_service_info` | Contract, chains, $2.50 price, timing, refund rule, fit, install commands, live fee read from the contract |
| `get_order_status` | One order's state, random result, challenge window and whether it is final |
| `verify_order` | Independent 3-gate check of an order against drand (PASS / WAIT / FAIL) |
| `get_integration_snippet` | Minimal Solidity 0.8.24 consumer |
| `get_solidity_contract` | Full tested source: interface, raffle, jury, tournament seeding, NFT reveal |
| `seed_anchor` | Seed Anchor code, or offline commitment / game-seed computation and checks |

Good fit: scheduled raffles, NFT allowlists and reveals, tournament seeding, DAO / jury selection, provably fair casino seeds.
Not a fit: instant dice or same-block games that need a result within seconds.

Related: [`@trinity-cosmic-oracle/sdk`](https://www.npmjs.com/package/@trinity-cosmic-oracle/sdk) · [`@trinity-cosmic-oracle/seed-anchor`](https://www.npmjs.com/package/@trinity-cosmic-oracle/seed-anchor)

MIT License
