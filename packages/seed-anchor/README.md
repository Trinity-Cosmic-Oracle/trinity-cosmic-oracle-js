# @trinity-cosmic-oracle/seed-anchor

**Off-chain provably fair casino/raffle server-seed anchoring ($2.50 flat)** with HMAC-SHA256 derivation on **Trinity Cosmic Oracle** — cosmic-fused, verifiable on-chain randomness for **Base** and **Arbitrum One** binding real-time space-weather telemetry from **7 live NOAA satellite feeds** (hashed every 60s into an append-only SHA-256 Merkle tree) to future **drand quicknet** pulses. Paid in Circle USDC or TWAP-quoted ETH — **no LINK token, no subscription**.

Each draw locks to a future public [drand quicknet](https://drand.love) round, so nobody — including your operators, a leaked database, or the oracle operator — can know or choose the result in advance. Contract (same address on both chains): **`0xf6D7335C95239DD697518e575cb0caFD5560099c`** · Verify any order or live space-weather witness at [trinityoracle.dev](https://trinityoracle.dev/) · [Seed Anchor guide](https://trinityoracle.dev/seed-anchor).

```bash
npx @trinity-cosmic-oracle/seed-anchor verify --seed abc --result 0xabababababababababababababababababababababababababababababababab
```

Node.js only. No Solidity, no contract to deploy. Your existing provably fair game logic stays the same; only the seed you feed it changes.

## The rule

```
commitment = "0x" + SHA-256(utf8(serverSeed))       publish it; it is also the order nonce
gameSeed   = HMAC-SHA256(key = utf8(serverSeed),
                         message = lowercase 0x resultHash)
```

`resultHash` is the drand-derived random value the oracle delivers for that order. Use `gameSeed` only after the order's 5-minute challenge window (`challengeUntil`). The contract stores the commitment inside the order's `paymentId`, so anyone can tie a revealed seed to its on-chain order.

## Install

```bash
npm install @trinity-cosmic-oracle/seed-anchor ethers
```

## Anchor a seed (about 15 lines)

```js
import { JsonRpcProvider, Wallet } from "ethers";
import { anchorSeed, waitForAnchor } from "@trinity-cosmic-oracle/seed-anchor";

const signer = new Wallet(process.env.ANCHOR_KEY, new JsonRpcProvider("https://mainnet.base.org"));
const anchor = await anchorSeed({ signer, pay: "eth" });          // or pay: "usdc"; $2.50 + gas
console.log("publish:", anchor.commitment, anchor.requestId, anchor.paymentTx);

const done = await waitForAnchor({ chain: "base", requestId: anchor.requestId, serverSeed: anchor.serverSeed });
console.log("game seed:", done.gameSeed);  // use it where you used serverSeed before
```

`ANCHOR_KEY` is a small hot wallet holding a little ETH (or USDC) on Base or Arbitrum. One anchor can cover a whole seed rotation.

## Verify a revealed seed — fully offline

```js
import { verifyAnchoredSeed } from "@trinity-cosmic-oracle/seed-anchor";

const v = verifyAnchoredSeed({ serverSeed, resultHash, commitment, gameSeed });
v.ok;        // true when every value you passed matches
v.checks;    // { commitment: true, gameSeed: true }
```

Pass `chainId`, `payer` and `paymentId` as well to prove the seed belongs to that exact on-chain order. `checkAnchor({ chain, paymentTx, serverSeed })` does the same against public RPCs.

## CLI

```bash
npx @trinity-cosmic-oracle/seed-anchor verify --seed <serverSeed> --result <0xResultHash> [--commitment 0x..] [--game-seed hex]
npx @trinity-cosmic-oracle/seed-anchor check <base|arbitrum> <paymentTxHash> --seed <serverSeed>
npx @trinity-cosmic-oracle/seed-anchor crash-demo
```

## Examples

- `examples/anchor.mjs` — place a real anchor and print the game seed
- `examples/crash-hash-chain.mjs` — Bustabit-style crash chain; the terminating hash is the committed seed
- `examples/stake-style-hmac.mjs` — Stake-style dice/limbo float from `HMAC(seed, "clientSeed:nonce:cursor")`

## Facts

| | |
|---|---|
| Price | $2.50 flat per anchor in USDC or ETH, plus network gas |
| Final after | usually about 8 minutes (delivery + 5-minute challenge window) |
| Refund | full $2.50 claimable if nothing is delivered within 17 minutes; place a new anchor |
| Randomness source | drand quicknet (League of Entropy), BLS-verifiable by anyone |

Related: [`@trinity-cosmic-oracle/sdk`](https://www.npmjs.com/package/@trinity-cosmic-oracle/sdk) · [`@trinity-cosmic-oracle/mcp-server`](https://www.npmjs.com/package/@trinity-cosmic-oracle/mcp-server)

MIT License
