// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

interface IERC20Min {
    function transfer(address to, uint256 value) external returns (bool);
    function balanceOf(address who) external view returns (uint256);
}

/// @title DemoExchange
/// @notice A stand-in exchange hot wallet on testnet that anyone can drain, so the drain-to-freeze loop can be
///         run from a web page by whoever is watching. Cordon's watcher watches this contract exactly as it
///         would watch a real exchange's hot wallet: by its outgoing token transfers.
///         - `drain(to)` sends `drainAmount` to any address that isn't the exchange's own: a theft.
///         - `rebalance()` sends `2 * drainAmount` to the exchange's own cold wallet: normal business.
///         Both share one cooldown so the public can't spam the watcher's freeze rounds.
contract DemoExchange {
    IERC20Min public immutable TOKEN;
    address public immutable COLD;
    uint256 public immutable drainAmount;
    uint256 public immutable cooldown;

    uint256 public lastMove;
    uint256 public drains;
    uint256 public rebalances;

    event Drained(address indexed by, address indexed to, uint256 amount);
    event Rebalanced(address indexed by, uint256 amount);

    error CoolingDown(uint256 readyAt);
    error OwnWallet();

    constructor(IERC20Min token, address cold, uint256 drainAmount_, uint256 cooldown_) {
        TOKEN = token;
        COLD = cold;
        drainAmount = drainAmount_;
        cooldown = cooldown_;
    }

    modifier cooled() {
        uint256 ready = lastMove + cooldown;
        if (lastMove != 0 && block.timestamp < ready) revert CoolingDown(ready);
        lastMove = block.timestamp;
        _;
    }

    function drain(address to) external cooled {
        if (to == COLD || to == address(this)) revert OwnWallet();
        drains++;
        TOKEN.transfer(to, drainAmount);
        emit Drained(msg.sender, to, drainAmount);
    }

    function rebalance() external cooled {
        rebalances++;
        TOKEN.transfer(COLD, 2 * drainAmount);
        emit Rebalanced(msg.sender, 2 * drainAmount);
    }

    function readyAt() external view returns (uint256) {
        return lastMove == 0 ? 0 : lastMove + cooldown;
    }

    function balance() external view returns (uint256) {
        return TOKEN.balanceOf(address(this));
    }
}
