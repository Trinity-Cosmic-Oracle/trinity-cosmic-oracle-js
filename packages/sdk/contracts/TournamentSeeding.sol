// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TrinityConsumer} from "./TrinityConsumer.sol";

/// @title TournamentSeeding
/// @notice Random bracket seeding: shuffles the registered players into a public order
///         with one Trinity Cosmic Oracle draw. Bracket slot i is seeding()[i].
contract TournamentSeeding is TrinityConsumer {
    address public immutable owner;
    address[] public players;
    address[] internal _seeding;
    bytes32 public requestId;
    bool public registrationClosed;

    event Seeded(bytes32 indexed requestId, bytes32 result, address[] order);

    constructor(address oracle_) TrinityConsumer(oracle_) { owner = msg.sender; }

    function register(address player) external {
        require(msg.sender == owner && !registrationClosed, "closed");
        players.push(player);
    }

    /// Closes registration (freezes the field) and requests the seed draw.
    function closeAndDraw() external payable {
        require(msg.sender == owner && players.length > 1 && _seeding.length == 0, "not ready");
        (DrawStatus s,) = drawStatus(requestId);
        require(s == DrawStatus.None || s == DrawStatus.Failed, "draw in progress");
        registrationClosed = true;
        requestId = _requestRandomness(msg.value);
    }

    function seed() external {
        require(_seeding.length == 0, "seeded");
        (DrawStatus s, bytes32 result) = drawStatus(requestId);
        require(s == DrawStatus.Ready, "result not final yet");
        uint256[] memory order = _pickDistinct(result, players.length, players.length);
        for (uint256 i; i < order.length; ++i) _seeding.push(players[order[i]]);
        emit Seeded(requestId, result, _seeding);
    }

    function seeding() external view returns (address[] memory) { return _seeding; }

    function _fundsOwner() internal view override returns (address) { return owner; }
}
