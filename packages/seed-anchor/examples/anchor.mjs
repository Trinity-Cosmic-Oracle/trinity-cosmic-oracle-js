// Place one real anchor on Base and print the game seed once it is final (about 8 minutes).
//   npm install @trinity-cosmic-oracle/seed-anchor ethers
//   ANCHOR_KEY=0x... node anchor.mjs        (a small hot wallet holding a little ETH on Base)
import { JsonRpcProvider, Wallet } from "ethers";
import { anchorSeed, waitForAnchor } from "@trinity-cosmic-oracle/seed-anchor";

const signer = new Wallet(process.env.ANCHOR_KEY, new JsonRpcProvider("https://mainnet.base.org"));
const anchor = await anchorSeed({ signer, pay: "eth" });
console.log("publish now:", { commitment: anchor.commitment, requestId: anchor.requestId, paymentTx: anchor.paymentTx });
const done = await waitForAnchor({ chain: "base", requestId: anchor.requestId, serverSeed: anchor.serverSeed });
console.log("game seed:", done.gameSeed); // use it where you used serverSeed before
