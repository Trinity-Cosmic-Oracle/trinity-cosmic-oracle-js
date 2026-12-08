// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TrinityConsumer} from "./TrinityConsumer.sol";

/// @title RandomJury
/// @notice Pick k distinct members from a frozen candidate list: DAO juries, grant reviewers,
///         committee rotations. Each selection is one $2.50 Trinity Cosmic Oracle draw.
contract RandomJury is TrinityConsumer {
    struct Selection {
        address[] candidates;
        uint256 seats;
        bytes32 requestId;
        address[] jurors;
        bool done;
    }
    address public immutable owner;
    Selection[] internal _selections;

    event SelectionOpened(uint256 indexed id, uint256 candidates, uint256 seats, bytes32 requestId);
    event JurySelected(uint256 indexed id, bytes32 result, address[] jurors);

    constructor(address oracle_) TrinityConsumer(oracle_) { owner = msg.sender; }

    /// The candidate list is fixed in storage before the random request is placed.
    function openSelection(address[] calldata candidates, uint256 seats) external payable returns (uint256 id) {
        require(msg.sender == owner, "owner only");
        require(seats > 0 && seats <= candidates.length, "bad seats");
        id = _selections.length;
        Selection storage s = _selections.push();
        s.candidates = candidates; s.seats = seats;
        s.requestId = _requestRandomness(msg.value);
        emit SelectionOpened(id, candidates.length, seats, s.requestId);
    }

    /// If the draw was refunded or overdue, place a new request for the same frozen list.
    function retry(uint256 id) external payable {
        Selection storage s = _selections[id];
        (DrawStatus st,) = drawStatus(s.requestId);
        require(!s.done && st == DrawStatus.Failed, "not failed");
        s.requestId = _requestRandomness(msg.value);
    }

    function finalize(uint256 id) external {
        Selection storage s = _selections[id];
        require(!s.done, "done");
        (DrawStatus st, bytes32 result) = drawStatus(s.requestId);
        require(st == DrawStatus.Ready, "result not final yet");
        s.done = true;
        uint256[] memory idx = _pickDistinct(result, s.candidates.length, s.seats);
        for (uint256 i; i < idx.length; ++i) s.jurors.push(s.candidates[idx[i]]);
        emit JurySelected(id, result, s.jurors);
    }

    function jurors(uint256 id) external view returns (address[] memory) { return _selections[id].jurors; }
    function selectionRequest(uint256 id) external view returns (bytes32) { return _selections[id].requestId; }
    function selectionCount() external view returns (uint256) { return _selections.length; }

    function _fundsOwner() internal view override returns (address) { return owner; }
}
