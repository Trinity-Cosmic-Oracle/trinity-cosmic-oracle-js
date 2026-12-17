#!/usr/bin/env node
// Trinity Cosmic Oracle command line. Reads public chain RPCs and drand relays only.
import { fileURLToPath } from "node:url";
import {
  verifyOrder, verifyFastLaneOrder, fetchAndVerifyBeacon, quote, quoteFastLane, getOrder, getFastLaneOrder,
  CHAINS, ORACLE_ADDRESS, FAST_LANE_ADDRESS, SOURCE_TERMS_HASH, WEBSITE,
} from "../src/index.mjs";

const HELP = `Trinity Cosmic Oracle — verifiable randomness on Base and Arbitrum One ($2.50 Scheduled / $2.50 for 50 Fast-Lane draws).

Usage:
  npx @trinity-cosmic-oracle/sdk verify <base|arbitrum> <paymentTxHash> [--beacon-hash 0x...] [--user-salt 0x...] [--rpc URL] [--json]
  npx @trinity-cosmic-oracle/sdk verify-fast <base|arbitrum> <requestId|requestTxHash> [--rpc URL] [--json]
  npx @trinity-cosmic-oracle/sdk verify-beacon [sequence] [--base-url URL] [--json]
  npx @trinity-cosmic-oracle/sdk status <base|arbitrum> <requestId|paymentTxHash> [--rpc URL]
  npx @trinity-cosmic-oracle/sdk status-fast <base|arbitrum> <requestId|requestTxHash> [--rpc URL]
  npx @trinity-cosmic-oracle/sdk quote [base|arbitrum]
  npx @trinity-cosmic-oracle/sdk info
  npx @trinity-cosmic-oracle/sdk contracts

verify exit codes: 0 = every reached gate passed, 1 = a gate failed, 2 = usage or network problem.
More: ${WEBSITE}`;
const json = v => JSON.stringify(v, (_k, x) => typeof x === "bigint" ? x.toString() : x, 2);

async function main(argv) {
  const flag = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const rpc = flag("--rpc"), baseUrl = flag("--base-url"), beaconPacketHash = flag("--beacon-hash"), userSalt = flag("--user-salt"), asJson = argv.includes("--json");
  const valueFlags = new Set(["--rpc", "--base-url", "--beacon-hash", "--user-salt"]);
  const [cmd, a, b] = argv.filter((x, i) => !x.startsWith("--") && !valueFlags.has(argv[i - 1]));
  if (cmd === "verify-beacon") {
    const seq = a !== undefined ? Number(a) : undefined;
    if (seq !== undefined && (!Number.isInteger(seq) || seq < 1)) { console.error(HELP); return 2; }
    const rep = await fetchAndVerifyBeacon({ sequence: seq, baseUrl });
    if (asJson) { console.log(json(rep)); }
    else {
      console.log(`Cosmic Entropy Beacon packet #${rep.sequence} — ${rep.ok ? "VERIFIED (7/7)" : "FAILED"}`);
      for (const s of rep.steps) console.log(`  [${s.skipped ? "SKIP" : s.passed ? "PASS" : "FAIL"}] ${s.title}: ${s.detail}`);
    }
    return rep.ok ? 0 : 1;
  }
  if (cmd === "verify") {
    if (!a || !b) { console.error(HELP); return 2; }
    const v = await verifyOrder({ chain: a, paymentTx: b, rpc, beaconPacketHash, userSalt });
    if (asJson) { console.log(json(v)); }
    else for (const g of v.gates) console.log(`GATE ${g.gate}  ${g.status.padEnd(4)}  ${g.detail}`);
    if (!asJson && v.verdict === "WAIT") console.log("Not finished yet; run the same command again in a minute.");
    return v.verdict === "FAIL" ? 1 : 0;
  }
  if (cmd === "verify-fast") {
    if (!a || !b) { console.error(HELP); return 2; }
    const isTx = /^0x[0-9a-fA-F]{64}$/.test(b);
    const v = await verifyFastLaneOrder({ chain: a, requestId: isTx ? undefined : b, requestTx: isTx ? b : undefined, rpc });
    if (asJson) { console.log(json(v)); }
    else for (const g of v.gates) console.log(`GATE ${g.gate}  ${g.status.padEnd(4)}  ${g.detail}`);
    if (!asJson && v.verdict === "WAIT") console.log("Not fulfilled yet; run the same command again in a few seconds.");
    return v.verdict === "FAIL" ? 1 : 0;
  }
  if (cmd === "status") {
    if (!a || !b) { console.error(HELP); return 2; }
    let o = await getOrder({ chain: a, requestId: b, rpc });
    if (!o.found) o = await getOrder({ chain: a, paymentTx: b, rpc });
    console.log(json(o)); return 0;
  }
  if (cmd === "status-fast") {
    if (!a || !b) { console.error(HELP); return 2; }
    const isTx = /^0x[0-9a-fA-F]{64}$/.test(b);
    const o = await getFastLaneOrder({ chain: a, requestId: isTx ? undefined : b, requestTx: isTx ? b : undefined, rpc });
    console.log(json(o)); return 0;
  }
  if (cmd === "quote") {
    const chains = a ? [a] : Object.keys(CHAINS);
    for (const c of chains) {
      const [q, fl] = await Promise.all([quote({ chain: c, rpc }), quoteFastLane({ chain: c, rpc }).catch(() => null)]);
      console.log(`${CHAINS[q.chain].name.padEnd(13)} Scheduled v2: $${q.usd.toFixed(2)} USDC or ${(Number(q.ethFeeWei) / 1e18).toFixed(8)} ETH`);
      if (fl) console.log(`${"".padEnd(13)} Fast Lane v1: $2.50/50 draws (${(Number(fl.packEthWei) / 1e18).toFixed(8)} ETH) | $0.05/draw (${(Number(fl.singleDrawEthWei) / 1e18).toFixed(8)} ETH)`);
    }
    return 0;
  }
  if (cmd === "info") {
    console.log(json({
      name: "Trinity Cosmic Oracle",
      contract: ORACLE_ADDRESS,
      fastLaneContract: FAST_LANE_ADDRESS,
      chains: Object.values(CHAINS).map(c => ({ name: c.name, chainId: c.chainId })),
      price: "$2.50 flat across 3 tiers: 1 Scheduled Draw, 1 Seed Anchor, or 50 Fast-Lane Draws ($0.05/draw)",
      sourceTermsHash: SOURCE_TERMS_HASH,
      website: WEBSITE,
    })); return 0;
  }
  if (cmd === "contracts") {
    const dir = fileURLToPath(new URL("../contracts/", import.meta.url));
    console.log(`Solidity files in ${dir}\nimport "@trinity-cosmic-oracle/sdk/contracts/ITrinityOracleV2.sol";\nimport "@trinity-cosmic-oracle/sdk/contracts/TrinityConsumer.sol";\nimport "@trinity-cosmic-oracle/sdk/contracts/ITrinityFastLaneV1.sol";\nimport "@trinity-cosmic-oracle/sdk/contracts/FastDice.sol";`);
    return 0;
  }
  console.log(HELP); return cmd ? 2 : 0;
}
main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(e.message); process.exit(2); });
