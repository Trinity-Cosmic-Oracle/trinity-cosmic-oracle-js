# Trinity Cosmic Oracle — JavaScript packages

Verifiable on-chain randomness for **Base** and **Arbitrum One**, **$2.50 flat per draw** in USDC or ETH.
Contract (same address on both chains): **`0xf6D7335C95239DD697518e575cb0caFD5560099c`** · [trinityoracle.dev](https://trinityoracle.dev)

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

Browse all 9 tools, inspect the live TDQS quality score, and test the server online with [MCP Inspector](https://glama.ai/mcp/inspector) via our verified [Trinity Cosmic Oracle Glama MCP listing](https://glama.ai/mcp/connectors/dev.trinityoracle/oracle).
