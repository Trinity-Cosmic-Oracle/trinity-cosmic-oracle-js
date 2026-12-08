#!/usr/bin/env node
// npx -y @trinity-cosmic-oracle/mcp-server   — read-only MCP server over stdio.
import { serveStdio, VERSION } from "../src/server.mjs";
if (process.argv.includes("--version")) { console.log(VERSION); process.exit(0); }
if (process.argv.includes("--help")) {
  console.log(`Trinity Cosmic Oracle MCP server ${VERSION} (stdio, read-only).
Add to your MCP client:
  { "mcpServers": { "trinity-cosmic-oracle": { "command": "npx", "args": ["-y", "@trinity-cosmic-oracle/mcp-server"] } } }
https://trinityoracle.dev`);
  process.exit(0);
}
serveStdio();
