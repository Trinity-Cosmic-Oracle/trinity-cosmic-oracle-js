/** Live Trinity Cosmic Oracle v2 facts. Same contract address on Base and Arbitrum One. */
export const ORACLE_ADDRESS = "0xf6D7335C95239DD697518e575cb0caFD5560099c";
/** The only terms hash the live operator serves. Other hashes are refunded, never delivered. */
export const SOURCE_TERMS_HASH = "0x3d823e84110f9acee2dc0c0108d24732c8817cff92d838b32ac7e61bcd02f083";
/** Recommended delivery deadline: draw (+60 s) + 15-minute delivery window + margin. Maximum 3 hours. */
export const DEFAULT_DEADLINE_SECONDS = 1020;
export const MAX_DEADLINE_SECONDS = 10800;
/** $2.50 in USDC base units (6 decimals). */
export const USD_FEE_MICROS = 2_500_000n;
export const WEBSITE = "https://trinityoracle.dev";

export const CHAINS = Object.freeze({
  base: Object.freeze({
    key: "base", name: "Base", chainId: 8453,
    usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    rpc: Object.freeze(["https://base-rpc.publicnode.com", "https://mainnet.base.org"]),
    explorer: "https://basescan.org",
  }),
  arbitrum: Object.freeze({
    key: "arbitrum", name: "Arbitrum One", chainId: 42161,
    usdc: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
    rpc: Object.freeze(["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"]),
    explorer: "https://arbiscan.io",
  }),
});

/** Order states as stored on-chain (requests(requestId).state). */
export const ORDER_STATES = Object.freeze(["Unknown", "Escrowed", "Delivered", "Refunded", "RevenuePaid", "RefundWithdrawn"]);
export const ASSETS = Object.freeze({ ETH: 0, USDC: 1 });

/** Accepts "base", "arbitrum", "arbitrum-one", 8453, 42161 (number, string or bigint). */
export function chainFor(input) {
  const s = String(input ?? "").toLowerCase().trim();
  if (s === "base" || s === "8453") return CHAINS.base;
  if (s === "arbitrum" || s === "arbitrum-one" || s === "arbitrum one" || s === "arb" || s === "42161") return CHAINS.arbitrum;
  throw new Error(`Unsupported chain "${input}": use base (8453) or arbitrum (42161)`);
}

/** Unix-seconds deadline for a new order, counted from `nowSeconds` (default: the local clock). */
export function deadlineFromNow(seconds = DEFAULT_DEADLINE_SECONDS, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!Number.isInteger(seconds) || seconds < 61 || seconds > MAX_DEADLINE_SECONDS)
    throw new Error(`deadline must be between 61 and ${MAX_DEADLINE_SECONDS} seconds`);
  return nowSeconds + seconds;
}
