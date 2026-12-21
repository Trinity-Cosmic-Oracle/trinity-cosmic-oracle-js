# Trinity Cosmic Oracle — JavaScript packages

**Cosmic-fused, verifiable on-chain randomness for smart contracts on Base and Arbitrum One** — binding real-time space-weather telemetry from **7 live NOAA satellite feeds** (hashed every 60s into an append-only SHA-256 Merkle tree) to future **drand quicknet** pulses.

Available in three **$2.50 flat** tiers (paid in Circle USDC or TWAP-quoted ETH — **no LINK token, no subscription**):
* **1 Scheduled Draw ($2.50 flat)** — pull model (no callback), 2–3 min delivery + 5-min finality window, 17-min full refund, optional cosmic salting (`TRINITY_COSMIC_SALT_V1`).
* **1 Seed Anchor ($2.50 flat)** — off-chain provably fair casino/raffle server-seed anchoring with HMAC-SHA256 derivation.
* **50 Fast-Lane Draws ($2.50 pack / $0.05 single)** — on-chain EIP-2537 BLS12-381 verification over drand quicknet, ~4.5 s measured median delivery, push callback (`<= 150,000` gas), automatic 3-min refund.

Each draw locks to a future public [drand quicknet](https://drand.love) round, so nobody — including the oracle operator — can know or choose the result in advance. Anyone can independently verify any order or live space-weather witness at [trinityoracle.dev](https://trinityoracle.dev/).

- Scheduled v2 & Seed Anchor: **`0xf6D7335C95239DD697518e575cb0caFD5560099c`**
- Fast Lane v1 (EIP-2537 BLS12-381): **`0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3`**
- Docs & AI-crawler specs: [trinityoracle.dev](https://trinityoracle.dev/) · [llms.txt](https://trinityoracle.dev/llms.txt) · [llms-full.txt](https://trinityoracle.dev/llms-full.txt)

```bash
npx @trinity-cosmic-oracle/sdk verify base 0x4773c6a82d297e23122fc530944e7a36b5bd764d929226d2863cc5212d44fd59
```

| Package | For | Start |
|---|---|---|
| [`@trinity-cosmic-oracle/sdk`](packages/sdk) | Solidity + JS/TS developers | `npm install @trinity-cosmic-oracle/sdk ethers` |
| [`@trinity-cosmic-oracle/seed-anchor`](packages/seed-anchor) | Provably fair casinos and sweepstakes | `npm install @trinity-cosmic-oracle/seed-anchor ethers` |
| [`@trinity-cosmic-oracle/mcp-server`](packages/mcp-server) | AI agents (Claude, Cursor, Windsurf, Cline) | `npx -y @trinity-cosmic-oracle/mcp-server` |

Every release is built and published from this repository by GitHub Actions with npm provenance, so npmjs.com shows which commit and workflow produced it.

Solidity starter kit (Foundry, tests, agent skill): [Trinity-Cosmic-Oracle/trinity-cosmic-oracle](https://github.com/Trinity-Cosmic-Oracle/trinity-cosmic-oracle)

## Develop

```bash
npm install
npm test          # offline tests, including a real delivered Base order re-derived from drand
forge build       # compiles the bundled Solidity
```

MIT License

## Try the MCP Server on Glama

Browse all 14 hosted tools (and 12 local stdio tools), inspect the live TDQS quality score, and test the server online with [MCP Inspector](https://glama.ai/mcp/inspector) via our verified [Trinity Cosmic Oracle Glama MCP listing](https://glama.ai/mcp/connectors/dev.trinityoracle/oracle).
