// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice The two calls Cordon makes on a lending market. `getConfiguration` returns a one-word struct,
///         which is ABI-identical to a plain uint256.
interface IPoolLike {
    function getConfiguration(address asset) external view returns (uint256);
}

interface IPoolConfiguratorLike {
    function setReserveFreeze(address asset, bool freeze) external;
}
