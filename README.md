# Trinity Cosmic Oracle — JavaScript packages

Verifiable on-chain randomness for **Base** and **Arbitrum One** in three **$2.50** tiers (Scheduled v2 with optional **Pre-Committed Cosmic Salting**, Seed Anchor, and 50-draw Fast Lane v1 at $0.05/draw).
- Scheduled v2 & Seed Anchor: **`0xf6D7335C95239DD697518e575cb0caFD5560099c`**
- Fast Lane v1 (EIP-2537 BLS12-381): **`0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3`**
- Docs & AI-crawler specs: [trinityoracle.dev](https://trinityoracle.dev) · [llms.txt](https://trinityoracle.dev/llms.txt) · [llms-full.txt](https://trinityoracle.dev/llms-full.txt)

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
