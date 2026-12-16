// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./ITrinityFastLaneV1.sol";

/// @title ExampleFastLaneConsumer
/// @notice Minimal dice/game consumer for TrinityFastLaneV1 on Base (8453) and Arbitrum One (42161).
/// Buy a 50-draw pack for $2.50 ($0.05/draw) in ETH or USDC, then call rollDice() with zero per-bet
/// token transfers. Measured median delivery: ~4.5 seconds (on-chain EIP-2537 BLS12-381 over drand quicknet).
/// If a draw is not fulfilled within 3 minutes, anyone can call fastLane.claimFastRefund(requestId)
/// to restore +1 draw credit automatically.
contract ExampleFastLaneConsumer is ITrinityFastCallback {
    ITrinityFastLaneV1 public constant FAST_LANE =
        ITrinityFastLaneV1(0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3);

    uint32 public constant CALLBACK_GAS = 100_000; // Hard cap is 150_000

    mapping(uint256 => address) public playerOf;
    mapping(uint256 => uint8) public rollOf; // 1..6 once fulfilled

    event DiceRequested(uint256 indexed requestId, address indexed player);
    event DiceRolled(uint256 indexed requestId, address indexed player, uint8 roll);

    /// @notice Prepay 50 draws ($2.50) in ETH. Send quoteEthPack(packCount) + ~2% buffer;
    /// any excess ETH becomes withdrawable refund credit on FAST_LANE.
    function fundPacksWithEth(uint256 packCount) external payable {
        FAST_LANE.buyPackWithEth{value: msg.value}(packCount);
    }

    /// @notice Request one fast draw using 1 prepaid credit.
    function rollDice() external returns (uint256 requestId) {
        requestId = FAST_LANE.requestFast(CALLBACK_GAS);
        playerOf[requestId] = msg.sender;
        emit DiceRequested(requestId, msg.sender);
    }

    /// @notice Called automatically by TrinityFastLaneV1 once the locked drand quicknet round
    /// is verified on-chain via EIP-2537 BLS12-381.
    function trinityFulfill(uint256 requestId, bytes32 randomWord) external override {
        require(msg.sender == address(FAST_LANE), "only fast lane");
        uint8 roll = uint8((uint256(randomWord) % 6) + 1);
        rollOf[requestId] = roll;
        emit DiceRolled(requestId, playerOf[requestId], roll);
    }

    /// @notice Claim automatic +1 credit refund if a request was not fulfilled within 3 minutes.
    function refundStuckRoll(uint256 requestId) external {
        FAST_LANE.claimFastRefund(requestId);
    }
}
