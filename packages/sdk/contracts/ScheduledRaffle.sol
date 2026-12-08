// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TrinityConsumer} from "./TrinityConsumer.sol";

/// @title ScheduledRaffle
/// @notice Free-entry raffle with a fixed closing time and N winners, drawn with
///         Trinity Cosmic Oracle randomness ($2.50 per draw on Base or Arbitrum One).
/// Flow: enter() until closesAt -> anyone calls startDraw{value: fee}() -> about 8 minutes later
///       anyone calls finishDraw(). If the draw fails (refund), startDraw() can be called again.
contract ScheduledRaffle is TrinityConsumer {
    address public immutable owner;
    uint64 public immutable closesAt;
    uint256 public immutable winnerCount;
    address[] public entrants;
    mapping(address => bool) public entered;
    address[] public winners;
    bytes32 public requestId;
    bool public finished;

    event Entered(address indexed who);
    event DrawRequested(bytes32 indexed requestId);
    event WinnersDrawn(bytes32 indexed requestId, bytes32 result, address[] winners);

    constructor(address oracle_, uint64 closesAt_, uint256 winnerCount_) TrinityConsumer(oracle_) {
        require(closesAt_ > block.timestamp && winnerCount_ > 0, "bad config");
        owner = msg.sender; closesAt = closesAt_; winnerCount = winnerCount_;
    }

    function enter() external {
        require(block.timestamp < closesAt, "closed");
        require(!entered[msg.sender], "already entered");
        entered[msg.sender] = true;
        entrants.push(msg.sender);
        emit Entered(msg.sender);
    }

    /// Entrants are frozen once the raffle closes, before any randomness is requested.
    function startDraw() external payable {
        require(block.timestamp >= closesAt && !finished, "not drawable");
        require(entrants.length >= winnerCount, "not enough entrants");
        (DrawStatus s,) = drawStatus(requestId);
        require(s == DrawStatus.None || s == DrawStatus.Failed, "draw in progress");
        requestId = _requestRandomness(msg.value);
        emit DrawRequested(requestId);
    }

    function finishDraw() external {
        require(!finished, "finished");
        (DrawStatus s, bytes32 result) = drawStatus(requestId);
        require(s == DrawStatus.Ready, "result not final yet");
        finished = true;
        uint256[] memory idx = _pickDistinct(result, entrants.length, winnerCount);
        for (uint256 i; i < idx.length; ++i) winners.push(entrants[idx[i]]);
        emit WinnersDrawn(requestId, result, winners);
    }

    function entrantCount() external view returns (uint256) { return entrants.length; }
    function getWinners() external view returns (address[] memory) { return winners; }

    function _fundsOwner() internal view override returns (address) { return owner; }
}
