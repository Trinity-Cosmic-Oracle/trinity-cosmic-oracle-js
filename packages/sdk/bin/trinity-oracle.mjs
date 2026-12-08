#!/usr/bin/env node
// Trinity Cosmic Oracle command line. Reads public chain RPCs and drand relays only.
import { fileURLToPath } from "node:url";
import { verifyOrder, quote, getOrder, CHAINS, ORACLE_ADDRESS, SOURCE_TERMS_HASH, WEBSITE } from "../src/index.mjs";

const HELP = `Trinity Cosmic Oracle — verifiable randomness on Base and Arbitrum One, $2.50 flat.

Usage:
  npx @trinity-cosmic-oracle/sdk verify <base|arbitrum> <paymentTxHash> [--rpc URL] [--json]
  npx @trinity-cosmic-oracle/sdk status <base|arbitrum> <requestId|paymentTxHash> [--rpc URL]
  npx @trinity-cosmic-oracle/sdk quote [base|arbitrum]
  npx @trinity-cosmic-oracle/sdk info
  npx @trinity-cosmic-oracle/sdk contracts

verify exit codes: 0 = every reached gate passed, 1 = a gate failed, 2 = usage or network problem.
More: ${WEBSITE}`;
const json = v => JSON.stringify(v, (_k, x) => typeof x === "bigint" ? x.toString() : x, 2);

async function main(argv) {
  const flag = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const rpc = flag("--rpc"), asJson = argv.includes("--json");
  const [cmd, a, b] = argv.filter((x, i) => !x.startsWith("--") && argv[i - 1] !== "--rpc");
  if (cmd === "verify") {
    if (!a || !b) { console.error(HELP); return 2; }
    const v = await verifyOrder({ chain: a, paymentTx: b, rpc });
    if (asJson) { console.log(json(v)); }
    else for (const g of v.gates) console.log(`GATE ${g.gate}  ${g.status.padEnd(4)}  ${g.detail}`);
    if (!asJson && v.verdict === "WAIT") console.log("Not finished yet; run the same command again in a minute.");
    return v.verdict === "FAIL" ? 1 : 0;
  }
  if (cmd === "status") {
    if (!a || !b) { console.error(HELP); return 2; }
    let o = await getOrder({ chain: a, requestId: b, rpc });
    if (!o.found) o = await getOrder({ chain: a, paymentTx: b, rpc });
    console.log(json(o)); return 0;
  }
  if (cmd === "quote") {
    const chains = a ? [a] : Object.keys(CHAINS);
    for (const c of chains) {
      const q = await quote({ chain: c, rpc });
      console.log(`${CHAINS[q.chain].name.padEnd(13)} $${q.usd.toFixed(2)} USDC  or  ${(Number(q.ethFeeWei) / 1e18).toFixed(8)} ETH`);
    }
    return 0;
  }
  if (cmd === "info") {
    console.log(json({ name: "Trinity Cosmic Oracle", contract: ORACLE_ADDRESS, chains: Object.values(CHAINS).map(c => ({ name: c.name, chainId: c.chainId })),
      price: "$2.50 flat per draw in USDC or ETH, plus network gas", sourceTermsHash: SOURCE_TERMS_HASH,
      timing: "result usually on-chain 2-3 minutes after payment, then a 5-minute challenge window",
      refund: "full $2.50 claimable with claimRefund(requestId) if nothing is delivered within 17 minutes",
      website: WEBSITE })); return 0;
  }
  if (cmd === "contracts") {
    const dir = fileURLToPath(new URL("../contracts/", import.meta.url));
    console.log(`Solidity files in ${dir}\nimport "@trinity-cosmic-oracle/sdk/contracts/ITrinityOracleV2.sol";\nimport "@trinity-cosmic-oracle/sdk/contracts/TrinityConsumer.sol";`);
    return 0;
  }
  console.log(HELP); return cmd ? 2 : 0;
}
main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(e.message); process.exit(2); });
