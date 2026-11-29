// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AbstractCallback} from "reactive-lib/base/AbstractCallback.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {IPoolLike, IPoolConfiguratorLike} from "./interfaces/ILendingMarket.sol";

/// @title CordonGate
/// @notice Sits on a destination chain next to one lending market. It holds only the market's emergency
///         role and exposes exactly one action to the Reactive Network: freeze a fixed set of reserves.
///         It can't move funds, pause the pool, or touch repay, withdraw or liquidation.
/// @dev Callbacks arrive from the chain's callback proxy, which overwrites the first argument with the
///      address of the reactive contract that requested them. Both are checked.
contract CordonGate is AbstractCallback {
    /// @dev Bit 57 of a reserve's configuration word is the frozen flag in the lending code this gate targets.
    uint256 internal constant FROZEN_MASK = 1 << 57;

    IPoolLike public immutable POOL;
    IPoolConfiguratorLike public immutable CONFIGURATOR;

    address public guardian;

    /// @notice Origin chain id => origin token => the same asset's reserve on this market (zero if not listed).
    mapping(uint256 => mapping(address => address)) public localAsset;

    /// @notice Reserves of coins nobody can freeze (WETH and similar). Frozen on every incident.
    address[] internal _exitAssets;

    /// @notice How many incidents this gate has acted on.
    uint256 public incidents;

    event Cordoned(
        uint256 indexed incidentId,
        uint256 indexed originChainId,
        address indexed originToken,
        uint256 originTxHash,
        uint256 originBlock,
        address[] frozen,
        uint256 timestamp
    );
    event Lifted(address[] assets, uint256 timestamp);
    event AssetMapped(uint256 indexed originChainId, address indexed originToken, address localAsset);
    event ExitAssetsSet(address[] assets);
    event GuardianChanged(address indexed previous, address indexed next);

    error NotGuardian();
    error ZeroAddress();

    modifier onlyGuardian() {
        if (msg.sender != guardian) revert NotGuardian();
        _;
    }

    constructor(
        IPayable callbackProxy_,
        address watcher_,
        IPoolLike pool_,
        IPoolConfiguratorLike configurator_,
        address guardian_
    ) payable AbstractCallback(callbackProxy_, watcher_) {
        if (watcher_ == address(0) || address(pool_) == address(0) || address(configurator_) == address(0) || guardian_ == address(0)) {
            revert ZeroAddress();
        }
        POOL = pool_;
        CONFIGURATOR = configurator_;
        guardian = guardian_;
    }

    // ---------------------------------------------------------------------------------------------
    // The one action the Reactive Network can take
    // ---------------------------------------------------------------------------------------------

    /// @notice Freeze the drained token's reserve (if this market lists it) and every exit asset's reserve.
    /// @dev Idempotent: a reserve that's already frozen is skipped, so a retried callback never reverts.
    /// @param rvmSender Overwritten by the callback proxy with the requesting reactive contract's address.
    function cordon(
        address rvmSender,
        uint256 originChainId,
        address originToken,
        uint256 originTxHash,
        uint256 originBlock
    ) external onlyServiceProvider onlyCallbackSender(rvmSender) {
        address[] memory candidates = new address[](_exitAssets.length + 1);
        uint256 n;
        address mapped = localAsset[originChainId][originToken];
        if (mapped != address(0)) candidates[n++] = mapped;
        for (uint256 i; i < _exitAssets.length; ++i) {
            if (_exitAssets[i] != mapped) candidates[n++] = _exitAssets[i];
        }

        address[] memory frozen = new address[](n);
        uint256 f;
        for (uint256 i; i < n; ++i) {
            if (!isFrozen(candidates[i])) {
                CONFIGURATOR.setReserveFreeze(candidates[i], true);
                frozen[f++] = candidates[i];
            }
        }
        assembly ("memory-safe") {
            mstore(frozen, f)
        }

        uint256 id = ++incidents;
        emit Cordoned(id, originChainId, originToken, originTxHash, originBlock, frozen, block.timestamp);
    }

    // ---------------------------------------------------------------------------------------------
    // Guardian: lift and configure. The guardian can't trigger a freeze.
    // ---------------------------------------------------------------------------------------------

    /// @notice Lift a freeze. The only way a freeze ends: there's no timer an attacker could wait out.
    function lift(address[] calldata assets) external onlyGuardian {
        for (uint256 i; i < assets.length; ++i) {
            if (isFrozen(assets[i])) CONFIGURATOR.setReserveFreeze(assets[i], false);
        }
        emit Lifted(assets, block.timestamp);
    }

    function mapAsset(uint256 originChainId, address originToken, address asset) external onlyGuardian {
        localAsset[originChainId][originToken] = asset;
        emit AssetMapped(originChainId, originToken, asset);
    }

    function setExitAssets(address[] calldata assets) external onlyGuardian {
        _exitAssets = assets;
        emit ExitAssetsSet(assets);
    }

    function setGuardian(address next) external onlyGuardian {
        if (next == address(0)) revert ZeroAddress();
        emit GuardianChanged(guardian, next);
        guardian = next;
    }

    /// @notice Anyone can settle what this gate owes its callback proxy, out of its own balance.
    function coverDebt() external {
        _coverDebt();
    }

    // ---------------------------------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------------------------------

    function exitAssets() external view returns (address[] memory) {
        return _exitAssets;
    }

    function isFrozen(address asset) public view returns (bool) {
        return POOL.getConfiguration(asset) & FROZEN_MASK != 0;
    }
}
