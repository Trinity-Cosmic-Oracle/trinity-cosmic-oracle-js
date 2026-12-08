// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// The live operator accepts only the fixed public-source terms requestHash:
/// 0x3d823e84110f9acee2dc0c0108d24732c8817cff92d838b32ac7e61bcd02f083.
/// Use nonce as the per-order salt; freeze application rules separately, not in requestHash.
/// The contract ABI may accept other hashes, but the operator refunds unsupported terms.
interface ITrinityOracleV2 {
    enum State { Unknown, Escrowed, Delivered, Refunded, RevenuePaid, RefundWithdrawn }
    enum Asset { Eth, Usdc }
    event Requested(bytes32 indexed requestId, address indexed payer, bytes32 indexed paymentId,
        bytes32 requestHash, uint64 paidAt, uint64 deliveryDeadline, uint8 asset, uint256 amount);
    function quoteEthFee() external view returns (uint256);
    function usdFeeMicros() external view returns (uint256);
    function usdc() external view returns (address);
    function request(bytes32 nonce, bytes32 requestHash, uint64 deadline) external payable returns (bytes32);
    function requestWithUsdc(bytes32 nonce, bytes32 requestHash, uint64 deadline) external returns (bytes32);
    function requestWithUsdcPermit(bytes32 nonce, bytes32 requestHash, uint64 deadline,
        uint256 permitDeadline, uint8 v, bytes32 r, bytes32 s) external returns (bytes32);
    function depositEth() external payable;
    function depositUsdc(uint256 amount) external;
    function requestFromCredit(uint8 asset, bytes32 nonce, bytes32 requestHash, uint64 deadline)
        external returns (bytes32);
    function claimRefund(bytes32 requestId) external;
    function withdrawCredit(uint8 asset, uint256 amount) external;
    function requests(bytes32 requestId) external view returns (
        address payer, bytes32 requestHash, bytes32 paymentId, bytes32 resultHash, uint128 amount,
        uint64 observedAt, uint64 paidAt, uint64 deliveryDeadline, uint64 challengeUntil, Asset asset, State state);
}
