// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ITrinityFastLaneV1, ITrinityFastCallback} from "./ITrinityFastLaneV1.sol";

interface IERC20Minimal {
    function approve(address spender, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title FastDice
/// @notice Minimal dice/game callback starter for TrinityFastLaneV1 on Base (8453) and Arbitrum One (42161).
/// Live contract address on both chains: 0x71F0Ab18dc561a1c468fAaF4E27F712E7305A9D3.
/// Buy a 50-draw pack for $2.50 ($0.05/draw) in ETH or USDC, then call rollDice() with zero per-bet
/// token transfers. Measured median delivery: ~4.5 seconds via on-chain EIP-2537 BLS12-381 over drand quicknet.
/// If a draw is not fulfilled within 3 minutes, anyone can call refundStuckRoll(requestId) to restore +1 credit.
contract FastDice is ITrinityFastCallback {
    ITrinityFastLaneV1 public immutable fastLane;
    address public immutable owner;
    uint32 public constant CALLBACK_GAS = 100_000; // Hard cap on TrinityFastLaneV1 is 150_000

    mapping(uint256 => address) public playerOf;
    mapping(uint256 => uint8) public rollOf; // 1..6 once fulfilled
    mapping(uint256 => bool) public settled;

    event DiceRequested(uint256 indexed requestId, address indexed player);
    event DiceRolled(uint256 indexed requestId, address indexed player, uint8 roll);

    constructor(address fastLane_) {
        require(fastLane_ != address(0), "zero fastLane");
        fastLane = ITrinityFastLaneV1(fastLane_);
        owner = msg.sender;
    }

    /// @notice Prepay 50-draw packs ($2.50 each) in ETH. Send quoteEthPack(packCount) + ~2% buffer;
    /// excess ETH becomes withdrawable refund credit on fastLane.
    function fundPacksWithEth(uint256 packCount) external payable {
        fastLane.buyPackWithEth{value: msg.value}(packCount);
    }

    /// @notice Prepay 50-draw packs ($2.50 each) in Circle USDC (2_500_000 base units per pack).
    function fundPacksWithUsdc(uint256 packCount) external {
        uint256 cost = packCount * 2_500_000;
        IERC20Minimal usdc = IERC20Minimal(fastLane.usdc());
        require(usdc.transferFrom(msg.sender, address(this), cost), "usdc transfer failed");
        require(usdc.approve(address(fastLane), cost), "usdc approve failed");
        fastLane.buyPackWithUsdc(packCount);
    }

    /// @notice Request one fast draw using 1 prepaid credit.
    function rollDice() external returns (uint256 requestId) {
        requestId = fastLane.requestFast(CALLBACK_GAS);
        playerOf[requestId] = msg.sender;
        emit DiceRequested(requestId, msg.sender);
    }

    /// @notice Pay for one single fast draw ($0.05) directly in ETH (+2% buffer).
    function rollDiceWithEth() external payable returns (uint256 requestId) {
        requestId = fastLane.requestFastWithEth{value: msg.value}(CALLBACK_GAS);
        playerOf[requestId] = msg.sender;
        emit DiceRequested(requestId, msg.sender);
    }

    /// @notice Called automatically by TrinityFastLaneV1 once the locked drand quicknet round
    /// is verified on-chain via EIP-2537 BLS12-381.
    function trinityFulfill(uint256 requestId, bytes32 randomWord) external override {
        require(msg.sender == address(fastLane), "only fast lane");
        require(!settled[requestId], "already settled");
        settled[requestId] = true;
        uint8 roll = uint8((uint256(randomWord) % 6) + 1);
        rollOf[requestId] = roll;
        emit DiceRolled(requestId, playerOf[requestId], roll);
    }

    /// @notice Claim automatic 3-minute refund (+1 credit for prepaid draws, or ETH/USDC refund credit).
    function refundStuckRoll(uint256 requestId) external {
        fastLane.claimFastRefund(requestId);
    }

    /// @notice Withdraw any ETH overpayment or refund credit back to owner.
    function withdrawEthCredit(uint256 amount) external {
        require(msg.sender == owner, "only owner");
        fastLane.withdrawRefundCredit(1, amount);
        (bool ok,) = owner.call{value: address(this).balance}("");
        require(ok, "eth transfer failed");
    }

    receive() external payable {}
}
