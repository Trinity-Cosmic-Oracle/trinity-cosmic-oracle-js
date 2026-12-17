import type { Contract, Provider, Signer, TransactionReceipt } from "ethers";
export { ORACLE_ABI, FAST_LANE_ABI } from "./abi.mjs";

/** Live Scheduled v2 contract address (same on Base and Arbitrum One). */
export declare const ORACLE_ADDRESS: "0xf6D7335C95239DD697518e575cb0caFD5560099c";
/** Live Fast Lane v1 contract address (same on Base and Arbitrum One). */
export declare const FAST_LANE_ADDRESS: "0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3";
/** The only terms hash the live Scheduled v2 operator serves. */
export declare const SOURCE_TERMS_HASH: "0x3d823e84110f9acee2dc0c0108d24732c8817cff92d838b32ac7e61bcd02f083";
export declare const LEGACY_TERMS_HASH: string;
export declare const DEFAULT_DEADLINE_SECONDS: 1020;
export declare const MAX_DEADLINE_SECONDS: 10800;
export declare const USD_FEE_MICROS: bigint;
export declare const FAST_LANE_PACK_DRAWS: 50;
export declare const FAST_LANE_PACK_USD_MICROS: bigint;
export declare const FAST_LANE_DRAW_USD_MICROS: bigint;
export declare const FAST_LANE_MAX_CALLBACK_GAS: 150000;
export declare const FAST_LANE_REFUND_DELAY_SECONDS: 180;
export declare const WEBSITE: "https://trinityoracle.dev";

export type ChainKey = "base" | "arbitrum";
export type ChainInput = ChainKey | "arbitrum-one" | 8453 | 42161 | "8453" | "42161" | bigint;
export interface ChainInfo {
  readonly key: ChainKey; readonly name: string; readonly chainId: 8453 | 42161;
  readonly usdc: string; readonly rpc: readonly string[]; readonly explorer: string;
}
export declare const CHAINS: { readonly base: ChainInfo; readonly arbitrum: ChainInfo };
export type OrderState = "Unknown" | "Escrowed" | "Delivered" | "Refunded" | "RevenuePaid" | "RefundWithdrawn";
export declare const ORDER_STATES: readonly OrderState[];
export declare const ASSETS: { readonly ETH: 0; readonly USDC: 1 };
export type FastLaneState = "Unknown" | "Pending" | "Fulfilled" | "Refunded";
export declare const FAST_LANE_STATES: readonly FastLaneState[];
export declare const FAST_LANE_ASSETS: { readonly CREDIT: 0; readonly ETH: 1; readonly USDC: 2 };
export declare function chainFor(input: ChainInput | string | number): ChainInfo;
export declare function deadlineFromNow(seconds?: number, nowSeconds?: number): number;

// ---- public reads (no wallet, no API key)
export interface ReadOptions { chain?: ChainInput; rpc?: string | string[] }
export declare function rpcCall(urls: readonly string[], method: string, params: unknown[], opts?: { timeoutMs?: number }): Promise<any>;
export declare function quote(options?: ReadOptions): Promise<{ chain: ChainKey; chainId: number; usd: number; usdFeeMicros: bigint; ethFeeWei: bigint }>;
export declare function quoteFastLane(options?: ReadOptions & { packCount?: number | bigint }): Promise<{
  chain: ChainKey; chainId: number; contract: string; packCount: number; draws: number;
  packUsd: number; singleDrawUsd: number; packEthWei: bigint; singleDrawEthWei: bigint;
}>;
export declare function getFastLaneCredits(options: ReadOptions & { account: string }): Promise<{
  chain: ChainKey; chainId: number; account: string; credits: bigint;
}>;
export declare function requestIdFromPayment(options: ReadOptions & { paymentTx: string }): Promise<string | null>;
export declare function fastLaneRequestIdFromTx(options: ReadOptions & { requestTx: string }): Promise<bigint | null>;
export interface OrderView {
  chain: ChainKey; chainId: number; found: boolean; reason?: string; requestId?: string;
  state?: OrderState; payer?: string; requestHash?: string; paymentId?: string; asset?: "ETH" | "USDC"; amount?: bigint;
  paidAt?: number; deliveryDeadline?: number;
  result?: string | null;
  challengeUntil?: number | null;
  final?: boolean; refundable?: boolean; explorer?: string;
}
export declare function getOrder(options: ReadOptions & { requestId?: string; paymentTx?: string; nowSeconds?: number }): Promise<OrderView>;
export interface FastLaneOrderView {
  chain: ChainKey; chainId: number; found: boolean; reason?: string; requestId?: string;
  status?: FastLaneState; consumer?: string; targetRound?: number; requestedAt?: number;
  refundAfter?: number; callbackGasLimit?: number; asset?: "Credit" | "ETH" | "USDC";
  paidAmount?: bigint; randomWord?: string | null; refundable?: boolean; explorer?: string;
}
export declare function getFastLaneOrder(options: ReadOptions & { requestId?: string | number | bigint; requestTx?: string; nowSeconds?: number }): Promise<FastLaneOrderView>;

// ---- independent verification (public RPCs + drand relays only)
export declare const ORACLE_V2_DOMAIN: string;
export declare const COSMIC_SALT_DOMAIN: "TRINITY_COSMIC_SALT_V1";
export declare const COSMIC_SALT_BOUNDARY: string;
export interface CosmicSaltCheck {
  domain: "TRINITY_COSMIC_SALT_V1";
  matched: boolean;
  beaconPacketHash: string;
  userSalt: string;
  expectedNonce: string;
  expectedPaymentId: string;
  onChainPaymentId: string;
  boundary: string;
}
export declare function cosmicSaltNonce(beaconPacketHash: string, userSalt: string): string;
export declare function paymentIdFor(args: {
  chainId: number | bigint;
  service?: string;
  payer: string;
  nonce: string;
  requestHash?: string;
}): string;
export interface Gate { gate: 1 | 2 | 3; status: "PASS" | "WAIT" | "FAIL"; detail: string }
export interface Verification {
  chain: ChainKey; chainId: number; paymentTx: string;
  verdict: "PASS" | "WAIT" | "FAIL"; gates: Gate[]; requestId?: string; round?: number; result?: string;
  cosmicSalt?: CosmicSaltCheck;
}
export interface FastLaneVerification {
  chain: ChainKey; chainId: number; contract: string;
  verdict: "PASS" | "WAIT" | "FAIL"; gates: Gate[]; requestId?: string; round?: number; randomWord?: string;
}
export declare function verifyOrder(options: ReadOptions & {
  paymentTx: string;
  nowSeconds?: number;
  beaconPacketHash?: string;
  userSalt?: string;
}): Promise<Verification>;
export declare function verifyFastLaneOrder(options: ReadOptions & { requestId?: string | number | bigint; requestTx?: string; nowSeconds?: number }): Promise<FastLaneVerification>;
export declare function fastLaneRandomWordFor(args: {
  chainId: number | bigint; contract?: string; requestId: string | number | bigint;
  consumer: string; round: number | bigint; randomnessHex: string;
}): string;
export declare function manifestFor(binding: Record<string, unknown> & { requestHash: string; paidAt: number; observationDeadline: number }): { round: number; publishTime: number; [k: string]: unknown };
export declare function resultHashFor(manifest: object, randomnessHex: string): string;
export declare function verifyPulse(pulse: { round: number; randomness: string; signature: string }, round: number): Promise<void>;
export declare function fetchPulse(round: number, relays?: readonly string[]): Promise<{ round: number; randomness: string; signature: string }>;
export declare function canonical(value: unknown): string;
export declare const QUICKNET: Readonly<Record<string, unknown>>;
export declare const DRAND_RELAYS: readonly string[];

// ---- placing orders with your own ethers v6 signer
export declare const ORACLE_HUMAN_ABI: readonly string[];
export declare const FAST_LANE_HUMAN_ABI: readonly string[];
export interface OrderOptions {
  signer: Signer;
  nonce?: string;
  deadline?: number;
  deadlineSeconds?: number;
}
export interface PlacedOrder { requestId: string; paymentTx: string; deadline: number; receipt: TransactionReceipt }
export interface FastLanePackReceipt { packCount: number; drawsAdded: number; txHash: string; receipt: TransactionReceipt }
export interface PlacedFastLaneOrder {
  requestId: string; requestTx: string; targetRound: number; roundPublishTime: number; refundAfter: number; receipt: TransactionReceipt;
}
export declare function connectOracle(options: { signer?: Signer; provider?: Provider; address?: string }): Promise<{ oracle: Contract; chain: ChainInfo }>;
export declare function connectFastLane(options: { signer?: Signer; provider?: Provider; address?: string }): Promise<{ fastLane: Contract; chain: ChainInfo }>;
export declare function requestWithEth(options: OrderOptions): Promise<PlacedOrder>;
export declare function requestWithUsdc(options: OrderOptions): Promise<PlacedOrder>;
export declare function requestWithUsdcPermit(options: OrderOptions & { permitDeadline?: number }): Promise<PlacedOrder>;
export declare function requestFromCredit(options: OrderOptions & { asset?: 0 | 1 }): Promise<PlacedOrder>;
export declare function depositEth(options: { signer: Signer; amount: bigint }): Promise<TransactionReceipt | null>;
export declare function depositUsdc(options: { signer: Signer; amount: bigint }): Promise<TransactionReceipt | null>;
export declare function claimRefund(options: { signer: Signer; requestId: string }): Promise<TransactionReceipt | null>;
export declare function withdrawCredit(options: { signer: Signer; asset: 0 | 1; amount: bigint }): Promise<TransactionReceipt | null>;
export declare function readOrder(options: { signer?: Signer; provider?: Provider; requestId: string }): Promise<{
  state: OrderState; result: string | null; challengeUntil: number; final: boolean;
  payer: string; asset: "ETH" | "USDC"; amount: bigint; deliveryDeadline: number;
}>;
export declare function buyFastLanePackWithEth(options: { signer: Signer; packCount?: number | bigint }): Promise<FastLanePackReceipt>;
export declare function buyFastLanePackWithUsdc(options: { signer: Signer; packCount?: number | bigint }): Promise<FastLanePackReceipt>;
export declare function buyFastLanePackWithUsdcPermit(options: { signer: Signer; packCount?: number | bigint; permitDeadline?: number }): Promise<FastLanePackReceipt>;
export declare function requestFast(options: { signer: Signer; callbackGasLimit?: number }): Promise<PlacedFastLaneOrder>;
export declare function requestFastWithEth(options: { signer: Signer; callbackGasLimit?: number }): Promise<PlacedFastLaneOrder>;
export declare function requestFastWithUsdc(options: { signer: Signer; callbackGasLimit?: number }): Promise<PlacedFastLaneOrder>;
export declare function claimFastRefund(options: { signer: Signer; requestId: string | number | bigint }): Promise<TransactionReceipt | null>;
export declare function withdrawFastRefundCredit(options: { signer: Signer; asset: 1 | 2; amount: bigint }): Promise<TransactionReceipt | null>;
export declare function readFastLaneRequest(options: { signer?: Signer; provider?: Provider; requestId: string | number | bigint }): Promise<{
  status: FastLaneState; consumer: string; targetRound: number; requestedAt: number;
  refundAfter: number; callbackGasLimit: number; randomWord: string | null; refundable: boolean;
}>;

export declare const BEACON_CONTRACT_VERSION: string;
export declare const QUANTIZATION_VERSION: string;
export declare const BEACON_EXPECTED_KEY_ID: string;
export declare const BEACON_EXPECTED_PUBLIC_KEY: string;

export interface BeaconVerificationStep {
  id: string;
  title: string;
  passed: boolean;
  skipped?: boolean;
  detail: string;
}

export interface BeaconVerificationReport {
  ok: boolean;
  sequence: number | null;
  steps: BeaconVerificationStep[];
  computed: {
    keyId: string | null;
    payloadSha256: string | null;
    packetHash: string | null;
    quantizedUint32: number | null;
    merkleRoot: string | null;
    valueHex: string | null;
  };
}

export declare function verifyBeaconPacket(
  packet: Record<string, unknown>,
  publicKeyB64?: string,
  options?: { previousPacket?: Record<string, unknown> | null },
): Promise<BeaconVerificationReport>;

export declare function fetchAndVerifyBeacon(options?: {
  sequence?: number;
  baseUrl?: string;
}): Promise<BeaconVerificationReport>;
