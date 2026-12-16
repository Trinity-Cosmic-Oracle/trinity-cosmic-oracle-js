// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ITrinityFastCallback
/// @notice Implement on any consumer contract that wants an automatic push callback
/// from TrinityFastLaneV1 (capped at 150,000 gas, non-reverting, zero return data copied).
interface ITrinityFastCallback {
    function trinityFulfill(uint256 requestId, bytes32 randomWord) external;
}

/// @title ITrinityFastLaneV1
/// @notice Public interface for TrinityFastLaneV1 on Base (8453) and Arbitrum One (42161).
/// Same verified contract address on both chains: 0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3
/// Pricing: 50-draw prepaid pack for $2.50 ($0.05/draw) or $0.05 single draw in USDC or TWAP-quoted ETH.
/// Verification: on-chain EIP-2537 BLS12-381 over drand quicknet (bls-unchained-g1-rfc9380).
interface ITrinityFastLaneV1 {
    enum Status { Unknown, Pending, Fulfilled, Refunded }
    enum Asset { Credit, Eth, Usdc }

    struct FastRequest {
        address consumer;
        uint64 targetRound;
        uint64 requestedAt;
        uint64 refundAfter;
        uint32 callbackGasLimit;
        Status status;
        Asset asset;
        uint128 paidAmount;
        bytes32 randomWord;
    }

    // Constants & immutable configuration
    function QUICKNET_GENESIS() external view returns (uint64);
    function QUICKNET_PERIOD() external view returns (uint64);
    function QUICKNET_LEAD_SECONDS() external view returns (uint64);
    function PACK_DRAWS() external view returns (uint256);
    function PACK_USD_MICROS() external view returns (uint256);
    function DRAW_USD_MICROS() external view returns (uint256);
    function MAX_CALLBACK_GAS_LIMIT() external view returns (uint32);
    function REFUND_DELAY() external view returns (uint64);
    function serviceChainId() external view returns (uint256);
    function ownerTreasury() external view returns (address payable);
    function gasWallet() external view returns (address payable);
    function usdc() external view returns (address);
    function weth() external view returns (address);
    function acceptingRequests() external view returns (bool);

    // Pricing & quotes
    function ethUsdMicros() external view returns (uint256 price, bool fromPool);
    function quoteEthPack(uint256 packCount) external view returns (uint256 feeWei);
    function quoteEthSingleDraw() external view returns (uint256 feeWei);

    // State reads
    function drawCredits(address account) external view returns (uint256);
    function ethRefundCredit(address account) external view returns (uint256);
    function usdcRefundCredit(address account) external view returns (uint256);
    function verifiedRounds(uint64 round) external view returns (bytes32);
    function requests(uint256 requestId) external view returns (
        address consumer,
        uint64 targetRound,
        uint64 requestedAt,
        uint64 refundAfter,
        uint32 callbackGasLimit,
        Status status,
        Asset asset,
        uint128 paidAmount,
        bytes32 randomWord
    );
    function nextRequestId() external view returns (uint256);

    // Prepaid 50-draw packs ($2.50 each)
    function buyPackWithEth(uint256 packCount) external payable;
    function buyPackWithUsdc(uint256 packCount) external;
    function buyPackWithUsdcPermit(
        uint256 packCount,
        uint256 permitDeadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    // Fast draw requests (callbackGasLimit <= 150_000; pass 0 for pull-only)
    function requestFast(uint32 callbackGasLimit) external returns (uint256 requestId);
    function requestFastWithEth(uint32 callbackGasLimit) external payable returns (uint256 requestId);
    function requestFastWithUsdc(uint32 callbackGasLimit) external returns (uint256 requestId);

    // Permissionless fulfillment & 3-minute automatic refund
    function fulfillRound(uint64 round, bytes calldata sig, uint256[] calldata requestIds) external returns (uint256 fulfilled);
    function claimFastRefund(uint256 requestId) external;
    function withdrawRefundCredit(uint8 asset, uint256 amount) external;

    // Events
    event PackPurchased(address indexed buyer, uint256 packCount, uint256 drawsAdded, uint8 asset, uint256 amountPaid);
    event FastRequestCreated(
        uint256 indexed requestId,
        address indexed consumer,
        uint64 indexed targetRound,
        uint64 roundPublishTime,
        uint32 callbackGasLimit,
        uint64 refundAfter
    );
    event RoundVerified(uint64 indexed round, bytes32 roundSeed);
    event FastRequestFulfilled(uint256 indexed requestId, address indexed consumer, uint64 indexed round, bytes32 randomWord);
    event CallbackFailed(uint256 indexed requestId, address indexed consumer);
    event FastRefunded(uint256 indexed requestId, address indexed consumer, uint8 asset, uint256 amount);
}
