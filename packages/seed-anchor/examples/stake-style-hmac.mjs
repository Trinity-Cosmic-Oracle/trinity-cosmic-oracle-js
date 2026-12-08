// Stake-style dice/limbo with a Seed Anchor. Runs offline.
// Only change from a normal provably fair setup: the anchored seed replaces the raw server seed.
//   npm install @trinity-cosmic-oracle/seed-anchor && node stake-style-hmac.mjs
import { createHmac } from "node:crypto";
import { anchoredSeed, commitmentFor } from "@trinity-cosmic-oracle/seed-anchor";

// The usual Stake-style float: HMAC(seed, "clientSeed:nonce:cursor"), 4 bytes -> [0, 1).
export function roll(seed, clientSeed, nonce, cursor = 0) {
  const h = createHmac("sha256", seed).update(`${clientSeed}:${nonce}:${cursor}`).digest();
  return [0, 1, 2, 3].reduce((f, i) => f + h[i] / 256 ** (i + 1), 0);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const serverSeed = "6f1c0a5e3b9d4c2a8e7f1b0d9c3a5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d";
  const commitment = commitmentFor(serverSeed); // order nonce
  const resultHash = "0x" + "ab".repeat(32); // in production: requests(requestId).resultHash after challengeUntil
  const seed = anchoredSeed(serverSeed, resultHash);
  console.log({ commitment, anchoredSeed: seed });
  for (let n = 0; n < 3; n++) console.log(`bet ${n}: dice = ${(roll(seed, "player-client-seed", n) * 100).toFixed(2)}`);
}
