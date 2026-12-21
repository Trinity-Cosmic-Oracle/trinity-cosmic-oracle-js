# @trinity-cosmic-oracle/sdk

**Cosmic-fused, verifiable on-chain randomness for smart contracts on Base and Arbitrum One** — binding real-time space-weather telemetry from **7 live NOAA satellite feeds** (hashed every 60s into an append-only SHA-256 Merkle tree) to future **drand quicknet** pulses.

Available in three **$2.50 flat** tiers (paid in Circle USDC or TWAP-quoted ETH — **no LINK token, no subscription**):

* **1 Scheduled Draw ($2.50 flat)** — pull model (no callback), 2–3 min delivery + 5-min finality window, 17-min full refund, optional cosmic salting (`TRINITY_COSMIC_SALT_V1`). Contract: `0xf6D7335C95239DD697518e575cb0caFD5560099c`.
* **1 Seed Anchor ($2.50 flat)** — off-chain provably fair casino/raffle server-seed anchoring with HMAC-SHA256 derivation. Contract: `0xf6D7335C95239DD697518e575cb0caFD5560099c`.
* **50 Fast-Lane Draws ($2.50 pack / $0.05 single)** — on-chain EIP-2537 BLS12-381 verification over drand quicknet, ~4.5 s measured median delivery, push callback (`<= 150,000` gas), automatic 3-min refund. Contract: `0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3`.

Each draw locks to a future public [drand quicknet](https://drand.love) round, so nobody — including the oracle operator — can know or choose the result in advance. Anyone can independently verify any order or live space-weather witness at [trinityoracle.dev](https://trinityoracle.dev/).

```bash
npx @trinity-cosmic-oracle/sdk verify base 0x4773c6a82d297e23122fc530944e7a36b5bd764d929226d2863cc5212d44fd59
npx @trinity-cosmic-oracle/sdk verify-fast base 1
```

| | |
|---|---|
| Chains | Base (8453), Arbitrum One (42161) |
| Price | $2.50 flat (1 Scheduled Draw, 1 Seed Anchor, or 50 Fast-Lane Draws at $0.05/draw) in Circle USDC or quoted ETH, plus network gas |
| Scheduled v2 timing & refund | 2–3 min delivery + 5-min challenge window; 17-min full refund via `claimRefund` |
| Fast Lane v1 timing & refund | ~4.5 s measured median callback (`<= 150,000` gas); 3-min automatic refund via `claimFastRefund` |
| Source terms hash | `0x3d823e84110f9acee2dc0c0108d24732c8817cff92d838b32ac7e61bcd02f083` |
| Verified source | BaseScan, Arbiscan, Sourcify |

**Good fit:** scheduled raffles, NFT allowlists and reveals, tournament seeding, DAO / jury / grant-reviewer selection, off-chain casino Seed Anchor, and fast on-chain dice/games (~4.5 s median callback).
**Not a fit:** callbacks needing more than 150,000 gas, or sub-2-second same-block games.

## Install

```bash
npm install @trinity-cosmic-oracle/sdk ethers
```

## Solidity (Hardhat or Foundry)

The package ships the live interface and tested starter contracts in `contracts/`:

```solidity
import "@trinity-cosmic-oracle/sdk/contracts/ITrinityOracleV2.sol";
import "@trinity-cosmic-oracle/sdk/contracts/ExampleRaffleConsumer.sol";
```

Foundry: add `@trinity-cosmic-oracle/=node_modules/@trinity-cosmic-oracle/` to `remappings.txt`.

| File | What it does |
|---|---|
| `ITrinityOracleV2.sol` | Scheduled v2 live contract interface |
| `ITrinityFastLaneV1.sol` | Fast Lane v1 live contract interface (`ITrinityFastLaneV1` + `ITrinityFastCallback`) |
| `ExampleRaffleConsumer.sol` | Minimal scheduled raffle paying from prepaid credit |
| `ExampleFastLaneConsumer.sol` | Minimal Fast Lane v1 callback dice consumer |
| `FastDice.sol` | Full Fast Lane v1 callback starter with ETH/USDC packs and 3-min refund |
| `TrinityConsumer.sol` | Scheduled v2 base contract: request, `drawStatus()`, refunds, `_pickDistinct()` |
| `ScheduledRaffle.sol` | Raffle / allowlist with N distinct winners |
| `RandomJury.sol` | DAO jury, grant reviewers, committee rotation |
| `TournamentSeeding.sol` | Random bracket order |
| `NftReveal.sol` | Fair delayed NFT metadata reveal |

The flow: freeze your entrants → pay for a draw → after `challengeUntil`, read `requests(requestId).resultHash` and use it. If nothing is delivered by the deadline, call `claimRefund(requestId)`.

## JavaScript / TypeScript (ethers v6)

```js
import { JsonRpcProvider, Wallet } from "ethers";
import { requestWithUsdc, getOrder } from "@trinity-cosmic-oracle/sdk";

const signer = new Wallet(process.env.KEY, new JsonRpcProvider("https://mainnet.base.org"));
const { requestId, paymentTx } = await requestWithUsdc({ signer });   // $2.50 USDC + gas

// about 8 minutes later
const order = await getOrder({ chain: "base", requestId });
if (order.final) console.log("random result:", order.result);
```

Also available: `requestWithEth`, `requestWithUsdcPermit` (no separate approve), `requestFromCredit`, `depositEth`, `depositUsdc`, `claimRefund`, `withdrawCredit`, `readOrder`, `quote`.

### Fast Lane v1 (50 draws for $2.50 / $0.05 each)

```js
import {
  FAST_LANE_ADDRESS, FAST_LANE_ABI,
  buyFastLanePackWithEth, requestFast, getFastLaneOrder, verifyFastLaneOrder,
} from "@trinity-cosmic-oracle/sdk";

await buyFastLanePackWithEth({ signer, packCount: 1 });              // 50 draws for $2.50 in ETH (+2% buffer)
const { requestId } = await requestFast({ signer, callbackGasLimit: 0 });
const order = await getFastLaneOrder({ chain: "base", requestId });
const check = await verifyFastLaneOrder({ chain: "base", requestId });
```

Also available: `buyFastLanePackWithUsdc`, `buyFastLanePackWithUsdcPermit`, `requestFastWithEth`, `requestFastWithUsdc`, `claimFastRefund`, `withdrawFastRefundCredit`, `quoteFastLane`, `getFastLaneCredits`, `fastLaneRandomWordFor`.

### viem / wagmi

```js
import { ORACLE_ABI, ORACLE_ADDRESS, SOURCE_TERMS_HASH } from "@trinity-cosmic-oracle/sdk";
const fee = await publicClient.readContract({ address: ORACLE_ADDRESS, abi: ORACLE_ABI, functionName: "quoteEthFee" });
```

`ORACLE_ABI` is a typed `as const` JSON ABI, so viem infers argument and return types.

## Pre-Committed Cosmic Salting (Scheduled v2, zero contract redeploy)

Fold a live 7-satellite NOAA Cosmic Beacon `packet_hash` and a 32-byte `userSalt` into your Scheduled v2 order `nonce` at payment time (at least 60 s before the future drand quicknet round exists):

```js
import { randomBytes } from "node:crypto";
import { cosmicSaltNonce, requestWithUsdc, verifyOrder } from "@trinity-cosmic-oracle/sdk";

const pkt = await (await fetch("https://trinityoracle.dev/api/beacon/current")).json();
const beaconPacketHash = "0x" + pkt.packet_hash.replace(/^0x/, "");
const userSalt = "0x" + randomBytes(32).toString("hex");
const nonce = cosmicSaltNonce(beaconPacketHash, userSalt);

const { requestId, paymentTx } = await requestWithUsdc({ signer, nonce });
const check = await verifyOrder({ chain: "base", paymentTx, beaconPacketHash, userSalt });
```

**Honest cryptographic boundary:** League of Entropy `drand` quicknet supplies 100% of unpredictability and unbiasability; pre-committed NOAA telemetry supplies verifiable physical-world provenance. Standard non-salted Scheduled v2 orders, Fast Lane v1, and frozen Seed Anchor proofs remain 100% unchanged.

## Verify any order yourself

```js
import { verifyOrder } from "@trinity-cosmic-oracle/sdk";
const v = await verifyOrder({ chain: "arbitrum", paymentTx: "0x..." });
// Optional Cosmic-Salt check:
// const v = await verifyOrder({ chain: "base", paymentTx: "0x...", beaconPacketHash, userSalt });
// v.verdict: "PASS" | "WAIT" | "FAIL", with three gates:
// 1. the order's stored terms match its payment (and Cosmic-Salt paymentId if supplied),
// 2. the drand round's BLS signature is valid,
// 3. the on-chain result equals the result recomputed from that round.
```

## CLI

```bash
npx @trinity-cosmic-oracle/sdk verify <base|arbitrum> <paymentTxHash> [--beacon-hash 0x...] [--user-salt 0x...] [--rpc URL] [--json]
npx @trinity-cosmic-oracle/sdk verify-fast <base|arbitrum> <requestId|requestTxHash> [--rpc URL] [--json]
npx @trinity-cosmic-oracle/sdk verify-beacon [sequence] [--json]
npx @trinity-cosmic-oracle/sdk status <base|arbitrum> <requestId|paymentTxHash>
npx @trinity-cosmic-oracle/sdk quote
npx @trinity-cosmic-oracle/sdk info
```

## Related

- [`@trinity-cosmic-oracle/seed-anchor`](https://www.npmjs.com/package/@trinity-cosmic-oracle/seed-anchor) — provably fair server seeds for casinos and sweepstakes
- [`@trinity-cosmic-oracle/mcp-server`](https://www.npmjs.com/package/@trinity-cosmic-oracle/mcp-server) — the same facts and checks for AI agents
- [Foundry starter kit](https://github.com/Trinity-Cosmic-Oracle/trinity-cosmic-oracle) · [llms.txt](https://trinityoracle.dev/llms.txt) · [llms-full.txt](https://trinityoracle.dev/llms-full.txt) · [architecture.md](https://trinityoracle.dev/architecture.md)

MIT License
