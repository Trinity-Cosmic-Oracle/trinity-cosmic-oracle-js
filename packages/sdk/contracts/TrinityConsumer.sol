// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ITrinityOracleV2} from "./ITrinityOracleV2.sol";

/// @title TrinityConsumer
/// @notice Small base contract for reading Trinity Cosmic Oracle randomness.
///         Live on Base (8453) and Arbitrum One (42161) at 0xf6D7335C95239DD697518e575cb0caFD5560099c.
///         $2.50 flat per draw in USDC or ETH. No LINK, no subscription, no callback.
/// @dev    Pull model: request, then read the result after the 5-minute challenge window.
///         Results usually land 2-3 minutes after payment; if none arrives within 17 minutes
///         the fee becomes refundable to the payer (this contract) via claimRefund.
abstract contract TrinityConsumer {
    /// Fixed public-source terms accepted by the live operator. Do not change.
    bytes32 public constant SOURCE_TERMS_HASH =
        0x3d823e84110f9acee2dc0c0108d24732c8817cff92d838b32ac7e61bcd02f083;
    /// Same address on Base and Arbitrum One.
    address public constant TRINITY_ORACLE = 0xf6D7335C95239DD697518e575cb0caFD5560099c;
    /// Recommended deadline: payment time + 17 minutes (maximum 3 hours).
    uint64 public constant DELIVERY_WINDOW = 17 minutes;
    /// Asset ids used by requestFromCredit / withdrawCredit.
    uint8 internal constant ASSET_ETH = 0;
    uint8 internal constant ASSET_USDC = 1;

    enum DrawStatus { None, Pending, Ready, Failed }

    ITrinityOracleV2 public immutable oracle;
    uint256 private _drawSequence;

    constructor(address oracle_) {
        oracle = ITrinityOracleV2(oracle_);
    }

    /// @notice Current ETH price of one draw ($2.50 at the live price feed).
    function quoteDrawFee() public view returns (uint256) {
        return oracle.quoteEthFee();
    }

    /// @dev Pay for one draw with ETH sent along with this call. Overpayment becomes this
    ///      contract's withdrawable credit. Send quoteDrawFee() plus about 2% for price movement.
    function _requestRandomness(uint256 ethValue) internal returns (bytes32 requestId) {
        requestId = oracle.request{value: ethValue}(_nextNonce(), SOURCE_TERMS_HASH,
            uint64(block.timestamp) + DELIVERY_WINDOW);
    }

    /// @dev Pay for one draw from this contract's prepaid credit (asset 0 = ETH, 1 = USDC).
    function _requestRandomnessFromCredit(uint8 asset) internal returns (bytes32 requestId) {
        requestId = oracle.requestFromCredit(asset, _nextNonce(), SOURCE_TERMS_HASH,
            uint64(block.timestamp) + DELIVERY_WINDOW);
    }

    /// @notice Status of a draw and, once final, its 32-byte random result.
    /// @dev Ready only after the challenge window. A delivered result can still be rejected
    ///      (and refunded) during the window, so never use it before Ready.
    ///      Failed means refunded or overdue: request again if your rules allow it.
    function drawStatus(bytes32 requestId) public view returns (DrawStatus status, bytes32 result) {
        if (requestId == bytes32(0)) return (DrawStatus.None, bytes32(0));
        (,,, bytes32 resultHash,,,, uint64 deadline, uint64 challengeUntil,, ITrinityOracleV2.State state) =
            oracle.requests(requestId);
        if (state == ITrinityOracleV2.State.Delivered || state == ITrinityOracleV2.State.RevenuePaid) {
            if (block.timestamp > challengeUntil) return (DrawStatus.Ready, resultHash);
            return (DrawStatus.Pending, bytes32(0));
        }
        if (state == ITrinityOracleV2.State.Refunded || state == ITrinityOracleV2.State.RefundWithdrawn) {
            return (DrawStatus.Failed, bytes32(0));
        }
        if (state == ITrinityOracleV2.State.Escrowed && block.timestamp > deadline) {
            return (DrawStatus.Failed, bytes32(0));
        }
        return (DrawStatus.Pending, bytes32(0));
    }

    /// @notice Pull back the fee of a refunded or overdue draw. The ETH returns to this contract.
    ///         Anyone may trigger it; only this contract (the payer) can receive the money.
    function claimDrawRefund(bytes32 requestId) external {
        oracle.claimRefund(requestId);
    }

    /// @notice Owner recovers ETH: optional overpayment credit held by the oracle, then this
    ///         contract's whole ETH balance (refunds included).
    function withdrawFunds(uint256 oracleCreditAmount) external {
        address to = _fundsOwner();
        require(msg.sender == to, "owner only");
        if (oracleCreditAmount > 0) oracle.withdrawCredit(ASSET_ETH, oracleCreditAmount);
        (bool ok,) = payable(to).call{value: address(this).balance}("");
        require(ok, "send");
    }

    /// @dev Who may withdraw refunds and credit.
    function _fundsOwner() internal view virtual returns (address);

    receive() external payable {}

    /// @dev Expand one 32-byte result into independent words (same idea as VRF numWords).
    function _word(bytes32 result, uint256 index) internal pure returns (uint256) {
        return uint256(keccak256(abi.encode(result, index)));
    }

    /// @dev Pick k distinct indices from 0..n-1 (partial Fisher-Yates). Order is the draw order.
    function _pickDistinct(bytes32 result, uint256 n, uint256 k) internal pure returns (uint256[] memory picked) {
        require(k <= n, "k > n");
        uint256[] memory pool = new uint256[](n);
        for (uint256 i; i < n; ++i) pool[i] = i;
        picked = new uint256[](k);
        for (uint256 i; i < k; ++i) {
            uint256 j = i + _word(result, i) % (n - i);
            (pool[i], pool[j]) = (pool[j], pool[i]);
            picked[i] = pool[i];
        }
    }

    function _nextNonce() private returns (bytes32) {
        return keccak256(abi.encode(address(this), block.chainid, ++_drawSequence));
    }
}
