// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AbstractReactive} from "reactive-lib/base/AbstractReactive.sol";
import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";

/// @title CordonWatcher
/// @notice Runs on Reactive. Watches exchange hot wallets on several chains for token drains to addresses
///         the exchange doesn't own, and answers one drain with one freeze callback per protected market,
///         on every chain at once.
/// @dev The drain rule uses fixed per-token lines and Reactive's own block time: a reactive contract can't
///      read an origin wallet's balance, and a log record carries no timestamp.
contract CordonWatcher is AbstractReactive {
    /// @dev keccak256("Transfer(address,address,uint256)")
    uint256 public constant TRANSFER_TOPIC = 0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef;
    /// @dev keccak256("CallbackFailure(address,bytes)"), emitted by a callback proxy when a callback reverts.
    uint256 public constant CALLBACK_FAILURE_TOPIC = uint256(keccak256("CallbackFailure(address,bytes)"));

    struct Market {
        uint256 chainId;
        address gate;
        uint64 gasLimit;
    }

    struct Window {
        uint128 sum;
        uint64 start;
    }

    address public owner;

    /// @notice Outflows are summed over this many seconds (Reactive block time).
    uint256 public window = 600;

    /// @notice chain => hot wallet => watched
    mapping(uint256 => mapping(address => bool)) public watched;
    /// @notice chain => address => the exchange's own wallet (transfers to it never count)
    mapping(uint256 => mapping(address => bool)) public allowed;
    /// @notice chain => token => outflow line in token units. Zero means the token is ignored.
    mapping(uint256 => mapping(address => uint256)) public limit;
    /// @notice chain => hot wallet => token => running outflow window
    mapping(uint256 => mapping(address => mapping(address => Window))) public outflow;
    /// @notice chain => token => Reactive time of the last freeze round (one round per window)
    mapping(uint256 => mapping(address => uint256)) public lastFired;
    /// @notice chain => address => hot wallet it received a drain from (one-hop follow)
    mapping(uint256 => mapping(address => address)) public followedFrom;
    /// @notice keccak(chain, gate, payload) => already retried once
    mapping(bytes32 => bool) public retried;

    Market[] internal _markets;
    uint256 public incidents;

    event Watching(uint256 indexed chainId, address indexed hotWallet);
    event Allowed(uint256 indexed chainId, address indexed wallet, bool allowed);
    event LimitSet(uint256 indexed chainId, address indexed token, uint256 limit);
    event MarketAdded(uint256 indexed chainId, address indexed gate, address callbackProxy, uint64 gasLimit);
    event DrainDetected(
        uint256 indexed incidentId,
        uint256 indexed chainId,
        address indexed hotWallet,
        address token,
        address receiver,
        uint256 amount,
        uint256 windowSum,
        uint256 originTxHash,
        uint256 originBlock
    );
    event FreezeRequested(uint256 indexed incidentId, uint256 indexed chainId, address indexed gate);
    event Followed(uint256 indexed chainId, address indexed wallet, address indexed hotWallet);
    event Hop(
        uint256 indexed chainId,
        address indexed from,
        address indexed to,
        address token,
        uint256 amount,
        address hotWallet,
        uint256 originTxHash
    );
    event Counted(uint256 indexed chainId, address indexed hotWallet, address indexed token, uint256 amount, uint256 windowSum);
    event RetryRequested(uint256 indexed chainId, address indexed gate, uint64 gasLimit);
    event RetrySkipped(uint256 indexed chainId, address indexed gate);

    error NotOwner();
    error BadConfig();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address owner_) payable {
        if (owner_ == address(0)) revert BadConfig();
        owner = owner_;
    }

    // ---------------------------------------------------------------------------------------------
    // Configuration (owner). Every value is public and readable on-chain.
    // ---------------------------------------------------------------------------------------------

    function watch(uint256 chainId, address hotWallet) external onlyOwner {
        if (hotWallet == address(0) || watched[chainId][hotWallet]) revert BadConfig();
        watched[chainId][hotWallet] = true;
        _subscribeSender(chainId, hotWallet);
        emit Watching(chainId, hotWallet);
    }

    function setAllowed(uint256 chainId, address wallet, bool isAllowed) external onlyOwner {
        allowed[chainId][wallet] = isAllowed;
        emit Allowed(chainId, wallet, isAllowed);
    }

    function setLimit(uint256 chainId, address token, uint256 line) external onlyOwner {
        if (line > type(uint128).max) revert BadConfig();
        limit[chainId][token] = line;
        emit LimitSet(chainId, token, line);
    }

    function setWindow(uint256 seconds_) external onlyOwner {
        if (seconds_ == 0) revert BadConfig();
        window = seconds_;
    }

    /// @notice Protect one more market. Also listens for failed callbacks to that gate, for one retry.
    function addMarket(uint256 chainId, address gate, address callbackProxy, uint64 gasLimit) external onlyOwner {
        if (gate == address(0) || callbackProxy == address(0) || gasLimit == 0) revert BadConfig();
        _markets.push(Market(chainId, gate, gasLimit));
        SYSTEM.subscribe(chainId, callbackProxy, CALLBACK_FAILURE_TOPIC, uint256(uint160(gate)), REACTIVE_IGNORE, REACTIVE_IGNORE);
        emit MarketAdded(chainId, gate, callbackProxy, gasLimit);
    }

    function setOwner(address next) external onlyOwner {
        if (next == address(0)) revert BadConfig();
        owner = next;
    }

    /// @notice Anyone can settle this contract's debt to the system contract, out of its own balance.
    function coverDebt() external {
        _coverDebt();
    }

    // ---------------------------------------------------------------------------------------------
    // react()
    // ---------------------------------------------------------------------------------------------

    function react(LogRecord calldata log) external onlySystem {
        if (log.topic0 == TRANSFER_TOPIC) {
            _onTransfer(log);
        } else if (log.topic0 == CALLBACK_FAILURE_TOPIC) {
            _onCallbackFailure(log);
        }
    }

    /// @dev One observed transfer out of a watched wallet, kept in memory to stay under the stack limit.
    struct Seen {
        uint256 chainId;
        address token;
        address from;
        address to;
        uint256 amount;
        uint256 sum;
        uint256 txHash;
        uint256 blockNumber;
    }

    function _onTransfer(LogRecord calldata log) internal {
        Seen memory s;
        s.chainId = log.chainId;
        s.token = log.contractAddress;
        uint256 line = limit[s.chainId][s.token];
        if (line == 0) return; // unknown token: anyone can emit a Transfer log from any contract

        s.from = address(uint160(log.topic1));
        s.to = address(uint160(log.topic2));
        s.amount = abi.decode(log.data, (uint256));
        s.txHash = log.txHash;
        s.blockNumber = log.blockNumber;

        if (!watched[s.chainId][s.from]) {
            address hot = followedFrom[s.chainId][s.from];
            if (hot != address(0) && !allowed[s.chainId][s.to]) {
                emit Hop(s.chainId, s.from, s.to, s.token, s.amount, hot, s.txHash);
            }
            return;
        }
        if (allowed[s.chainId][s.to]) return;

        s.sum = _count(s);
        if (s.sum < line) return;

        // Follow every receiver that pushes the window over the line, even after the freeze round fired.
        _follow(s.chainId, s.to, s.from);

        uint256 last = lastFired[s.chainId][s.token];
        if (last != 0 && block.timestamp < last + window) return;
        lastFired[s.chainId][s.token] = block.timestamp;

        uint256 id = ++incidents;
        emit DrainDetected(id, s.chainId, s.from, s.token, s.to, s.amount, s.sum, s.txHash, s.blockNumber);
        _freezeEverywhere(id, s.chainId, s.token, s.txHash, s.blockNumber);
    }

    function _count(Seen memory s) internal returns (uint256 sum) {
        Window memory w = outflow[s.chainId][s.from][s.token];
        if (block.timestamp >= uint256(w.start) + window) {
            w.sum = 0;
            w.start = uint64(block.timestamp);
        }
        sum = uint256(w.sum) + s.amount;
        w.sum = sum > type(uint128).max ? type(uint128).max : uint128(sum);
        outflow[s.chainId][s.from][s.token] = w;
        emit Counted(s.chainId, s.from, s.token, s.amount, sum);
    }

    function _freezeEverywhere(uint256 id, uint256 originChainId, address token, uint256 txHash, uint256 blockNumber)
        internal
    {
        for (uint256 i; i < _markets.length; ++i) {
            Market memory m = _markets[i];
            bytes memory payload = abi.encodeWithSignature(
                "cordon(address,uint256,address,uint256,uint256)",
                address(0), // overwritten by the callback proxy with this contract's address
                originChainId,
                token,
                txHash,
                blockNumber
            );
            SYSTEM.requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0(m.chainId, m.gate, m.gasLimit, payload));
            emit FreezeRequested(id, m.chainId, m.gate);
        }
    }

    function _onCallbackFailure(LogRecord calldata log) internal {
        address gate = address(uint160(log.topic1));
        bytes memory payload = abi.decode(log.data, (bytes));
        bytes32 key = keccak256(abi.encode(log.chainId, gate, payload));
        (bool known, uint64 gasLimit) = _gasLimitFor(log.chainId, gate);
        if (!known || retried[key]) {
            emit RetrySkipped(log.chainId, gate);
            return;
        }
        retried[key] = true;
        uint64 bumped = gasLimit * 2;
        SYSTEM.requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0(log.chainId, gate, bumped, payload));
        emit RetryRequested(log.chainId, gate, bumped);
    }

    function _follow(uint256 chainId, address wallet, address hot) internal {
        if (followedFrom[chainId][wallet] != address(0) || watched[chainId][wallet]) return;
        followedFrom[chainId][wallet] = hot;
        _subscribeSender(chainId, wallet);
        emit Followed(chainId, wallet, hot);
    }

    function _subscribeSender(uint256 chainId, address sender) internal {
        SYSTEM.subscribe(chainId, address(0), TRANSFER_TOPIC, uint256(uint160(sender)), REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    function _gasLimitFor(uint256 chainId, address gate) internal view returns (bool, uint64) {
        for (uint256 i; i < _markets.length; ++i) {
            if (_markets[i].chainId == chainId && _markets[i].gate == gate) return (true, _markets[i].gasLimit);
        }
        return (false, 0);
    }

    // ---------------------------------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------------------------------

    function markets() external view returns (Market[] memory) {
        return _markets;
    }
}
