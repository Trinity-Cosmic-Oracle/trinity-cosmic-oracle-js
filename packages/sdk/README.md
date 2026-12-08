# @trinity-cosmic-oracle/sdk

Verifiable on-chain randomness for **Base** and **Arbitrum One** — **$2.50 flat per draw** in USDC or ETH. No LINK, no subscription, no callback.
Contract (same address on both chains): **`0xf6D7335C95239DD697518e575cb0caFD5560099c`** · [trinityoracle.dev](https://trinityoracle.dev)

```bash
npx @trinity-cosmic-oracle/sdk verify base 0x4773c6a82d297e23122fc530944e7a36b5bd764d929226d2863cc5212d44fd59
```

Every draw is locked to a future public [drand quicknet](https://drand.love) round, so nobody — including the oracle operator — can know or choose the result in advance. The command above re-checks a real delivered order using only public chain RPCs and drand relays.

| | |
|---|---|
| Chains | Base (8453), Arbitrum One (42161) |
| Price | $2.50 flat in Circle USDC or quoted ETH, plus network gas |
| Result arrives | usually 2–3 minutes after payment |
| Final after | a 5-minute challenge window |
| Refund | full $2.50 claimable if nothing is delivered within 17 minutes |
| Source terms hash | `0x3d823e84110f9acee2dc0c0108d24732c8817cff92d838b32ac7e61bcd02f083` |
| Verified source | BaseScan, Arbiscan, Sourcify |

**Good fit:** scheduled raffles, NFT allowlists and reveals, tournament seeding, DAO / jury / grant-reviewer selection.
**Not a fit:** instant dice or same-block games that need a result within seconds.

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
| `ITrinityOracleV2.sol` | The live contract's interface |
| `ExampleRaffleConsumer.sol` | Minimal scheduled raffle paying from prepaid credit |
| `TrinityConsumer.sol` | Base contract: request, `drawStatus()`, refunds, `_pickDistinct()` |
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

### viem / wagmi

```js
import { ORACLE_ABI, ORACLE_ADDRESS, SOURCE_TERMS_HASH } from "@trinity-cosmic-oracle/sdk";
const fee = await publicClient.readContract({ address: ORACLE_ADDRESS, abi: ORACLE_ABI, functionName: "quoteEthFee" });
```

`ORACLE_ABI` is a typed `as const` JSON ABI, so viem infers argument and return types.

## Verify any order yourself

```js
import { verifyOrder } from "@trinity-cosmic-oracle/sdk";
const v = await verifyOrder({ chain: "arbitrum", paymentTx: "0x..." });
// v.verdict: "PASS" | "WAIT" | "FAIL", with three gates:
// 1. the order's stored terms match its payment, 2. the drand round's BLS signature is valid,
// 3. the on-chain result equals the result recomputed from that round.
```

## CLI

```bash
npx @trinity-cosmic-oracle/sdk verify <base|arbitrum> <paymentTxHash> [--rpc URL] [--json]
npx @trinity-cosmic-oracle/sdk status <base|arbitrum> <requestId|paymentTxHash>
npx @trinity-cosmic-oracle/sdk quote
npx @trinity-cosmic-oracle/sdk info
```

## Related

- [`@trinity-cosmic-oracle/seed-anchor`](https://www.npmjs.com/package/@trinity-cosmic-oracle/seed-anchor) — provably fair server seeds for casinos and sweepstakes
- [`@trinity-cosmic-oracle/mcp-server`](https://www.npmjs.com/package/@trinity-cosmic-oracle/mcp-server) — the same facts and checks for AI agents
- [Foundry starter kit](https://github.com/Trinity-Cosmic-Oracle/trinity-cosmic-oracle) · [llms.txt](https://trinityoracle.dev/llms.txt)

MIT License
