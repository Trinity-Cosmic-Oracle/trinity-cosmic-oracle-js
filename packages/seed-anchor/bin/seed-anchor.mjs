#!/usr/bin/env node
// Seed Anchor command line. `verify` is fully offline; `check` reads public chain RPCs only.
import { verifyAnchoredSeed, checkAnchor, buildCrashChain, crashChainCommitment, crashPoint } from "../src/index.mjs";

const HELP = `Seed Anchor — provably fair server seeds anchored to Trinity Cosmic Oracle (Base / Arbitrum One).

Usage:
  npx @trinity-cosmic-oracle/seed-anchor verify --seed <serverSeed> --result <0xResultHash>
        [--commitment 0x..] [--game-seed hex] [--chain base --payer 0x.. --payment-id 0x..]
      Offline. Recomputes the commitment and the game seed and checks any values you pass.
  npx @trinity-cosmic-oracle/seed-anchor check <base|arbitrum> <paymentTxHash> --seed <serverSeed> [--rpc URL]
      Reads the order from public RPCs: bound to this seed? final? Prints the game seed.
  npx @trinity-cosmic-oracle/seed-anchor crash-demo
      Offline crash hash-chain example.

Exit codes: 0 = all checks passed, 1 = a check failed or not final yet, 2 = usage or network problem.
Guide: https://trinityoracle.dev/seed-anchor`;

async function main(argv) {
  const flag = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const pos = argv.filter((x, i) => !x.startsWith("--") && !(argv[i - 1] ?? "").startsWith("--"));
  const [cmd, a, b] = pos;
  if (cmd === "verify") {
    const seed = flag("--seed"), result = flag("--result");
    if (!seed || !result) { console.error(HELP); return 2; }
    const v = verifyAnchoredSeed({ serverSeed: seed, resultHash: result, commitment: flag("--commitment"),
      gameSeed: flag("--game-seed"), chainId: flag("--chain"), payer: flag("--payer"), paymentId: flag("--payment-id") });
    console.log(`commitment  ${v.commitment}`);
    console.log(`game seed   ${v.gameSeed}`);
    for (const [k, ok] of Object.entries(v.checks)) console.log(`${ok ? "PASS" : "FAIL"}  ${k}`);
    return v.ok ? 0 : 1;
  }
  if (cmd === "check") {
    const seed = flag("--seed");
    if (!a || !b || !seed) { console.error(HELP); return 2; }
    const r = await checkAnchor({ chain: a, paymentTx: b, serverSeed: seed, rpc: flag("--rpc") });
    if (!r.order) { console.log(`FAIL  ${r.reason}`); return 1; }
    console.log(`${r.boundToSeed ? "PASS" : "FAIL"}  order nonce is sha256(serverSeed)  (request ${r.order.requestId})`);
    console.log(`${r.termsOk ? "PASS" : "FAIL"}  fixed public source terms`);
    console.log(`${r.final ? "PASS" : "WAIT"}  delivered and past the challenge window`);
    if (r.gameSeed) console.log(`game seed   ${r.gameSeed}`);
    return r.ok ? 0 : 1;
  }
  if (cmd === "crash-demo") {
    const chain = buildCrashChain("keep-this-secret", 5);
    const { terminatingHash, commitment } = crashChainCommitment(chain);
    const resultHash = "0x" + "cd".repeat(32);
    console.log({ terminatingHash, commitment, resultHash: `${resultHash} (example; use the delivered result)` });
    chain.forEach((g, i) => console.log(`game ${i}: ${crashPoint(g, resultHash)}x`));
    return 0;
  }
  console.log(HELP); return cmd ? 2 : 0;
}
main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(e.message); process.exit(2); });
