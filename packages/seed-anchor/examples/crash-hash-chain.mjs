// Bustabit-style crash hash chain with a Seed Anchor. Runs offline:
//   npm install @trinity-cosmic-oracle/seed-anchor && node crash-hash-chain.mjs
// The chain's terminating hash is the committed server seed; the anchored Oracle result is the salt.
import { buildCrashChain, crashChainCommitment, crashPoint } from "@trinity-cosmic-oracle/seed-anchor";

const chain = buildCrashChain("keep-this-secret", 5);   // chain[0] is played first
const { terminatingHash, commitment } = crashChainCommitment(chain);
// 1. Publish terminatingHash. 2. anchorSeed({ signer, serverSeed: terminatingHash }) uses `commitment` as the order nonce.
const resultHash = "0x" + "cd".repeat(32);               // in production: the delivered result after challengeUntil
console.log({ terminatingHash, commitment });
chain.forEach((g, i) => console.log(`game ${i}: ${crashPoint(g, resultHash)}x`));
