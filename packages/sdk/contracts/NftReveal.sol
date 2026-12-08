// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TrinityConsumer} from "./TrinityConsumer.sol";

/// @title NftReveal
/// @notice Fair delayed reveal for a fixed-supply collection: after mint-out, one Trinity
///         Cosmic Oracle draw sets a random offset, so token N shows metadata (N + offset) % supply.
///         Minimal on purpose: plug revealedIndex() into your ERC-721 tokenURI().
contract NftReveal is TrinityConsumer {
    address public immutable owner;
    uint256 public immutable supply;
    bytes32 public requestId;
    uint256 public offset;
    bool public revealed;

    event RevealRequested(bytes32 indexed requestId);
    event Revealed(bytes32 indexed requestId, bytes32 result, uint256 offset);

    constructor(address oracle_, uint256 supply_) TrinityConsumer(oracle_) {
        require(supply_ > 1, "supply");
        owner = msg.sender; supply = supply_;
    }

    /// Call after mint-out, when the token set is final.
    function requestReveal() external payable {
        require(msg.sender == owner && !revealed, "not allowed");
        (DrawStatus s,) = drawStatus(requestId);
        require(s == DrawStatus.None || s == DrawStatus.Failed, "draw in progress");
        requestId = _requestRandomness(msg.value);
        emit RevealRequested(requestId);
    }

    function reveal() external {
        require(!revealed, "revealed");
        (DrawStatus s, bytes32 result) = drawStatus(requestId);
        require(s == DrawStatus.Ready, "result not final yet");
        revealed = true;
        offset = uint256(result) % supply;
        emit Revealed(requestId, result, offset);
    }

    /// Metadata index for a token id (0-based). Before reveal everything maps to the placeholder.
    function revealedIndex(uint256 tokenId) external view returns (uint256) {
        require(revealed && tokenId < supply, "not revealed");
        return (tokenId + offset) % supply;
    }

    function _fundsOwner() internal view override returns (address) { return owner; }
}
