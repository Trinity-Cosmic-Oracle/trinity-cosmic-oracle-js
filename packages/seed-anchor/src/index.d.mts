import type { Signer } from "ethers";

export declare const ORACLE_ADDRESS: "0xf6D7335C95239DD697518e575cb0caFD5560099c";
export declare const SOURCE_TERMS_HASH: "0x3d823e84110f9acee2dc0c0108d24732c8817cff92d838b32ac7e61bcd02f083";
export declare const DEFAULT_DEADLINE_SECONDS: 1020;
export type ChainKey = "base" | "arbitrum";
export type ChainInput = ChainKey | "arbitrum-one" | 8453 | 42161 | "8453" | "42161" | bigint;
export interface ChainInfo { readonly key: ChainKey; readonly chainId: 8453 | 42161; readonly rpc: readonly string[] }
export declare const CHAINS: { readonly base: ChainInfo; readonly arbitrum: ChainInfo };
export declare function chainFor(input: ChainInput | string | number): ChainInfo;

/** A fresh 32-byte server seed as 64 hex characters. */
export declare function newServerSeed(): string;
/** "0x" + SHA-256(utf8(serverSeed)). Publish it; it is also the order nonce. */
export declare function commitmentFor(serverSeed: string): string;
/** HMAC-SHA256(key = utf8(serverSeed), message = lowercase 0x resultHash) as 64 hex characters. */
export declare function anchoredSeed(serverSeed: string, resultHash: string): string;
export declare function paymentIdFor(args: { chainId: ChainInput | number; payer: string; commitment: string; requestHash?: string; contract?: string }): string;

export interface SeedVerification {
  /** true when every optional check that was requested passed. */
  ok: boolean;
  checks: { commitment?: boolean; gameSeed?: boolean; paymentId?: boolean };
  commitment: string;
  gameSeed: string;
}
/** Offline. No network calls. */
export declare function verifyAnchoredSeed(args: {
  serverSeed: string; resultHash: string; commitment?: string; gameSeed?: string;
  chainId?: ChainInput | number; payer?: string; paymentId?: string;
}): SeedVerification;

export declare function buildCrashChain(secret: string, length: number): string[];
export declare function crashChainCommitment(chain: readonly string[]): { terminatingHash: string; commitment: string };
export declare function crashPoint(gameHash: string, resultHash: string): number;

export interface AnchorOrder {
  found: boolean; chain: ChainKey; chainId?: number; reason?: string; requestId?: string; payer?: string;
  paymentId?: string; requestHash?: string; resultHash?: string | null; challengeUntil?: number | null;
  /** Delivered and past the challenge window: safe to use. */
  final?: boolean; failed?: boolean; deliveryDeadline?: number;
}
export interface ReadArgs { chain?: ChainInput; paymentTx?: string; requestId?: string; rpc?: string | string[] }
export declare function readAnchor(args: ReadArgs & { nowSeconds?: number }): Promise<AnchorOrder>;
export declare function checkAnchor(args: ReadArgs & { serverSeed: string }): Promise<{
  ok: boolean; boundToSeed?: boolean; termsOk?: boolean; final?: boolean; commitment?: string; gameSeed?: string | null; order?: AnchorOrder;
} & Partial<AnchorOrder>>;
export declare function anchorSeed(args: { signer: Signer; serverSeed?: string; pay?: "eth" | "usdc"; deadlineSeconds?: number }): Promise<{
  serverSeed: string; commitment: string; requestId: string; paymentTx: string; chainId: number;
}>;
export declare function waitForAnchor(args: ReadArgs & { serverSeed?: string; timeoutMs?: number; intervalMs?: number }): Promise<AnchorOrder & { gameSeed: string | null }>;
