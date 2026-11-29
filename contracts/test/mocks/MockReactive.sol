// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";

/// @notice Stand-in for Reactive's system contract at 0x8888…8888 in local tests. It records subscriptions
///         and callback requests so tests can assert on them and deliver the callbacks themselves.
contract MockSystem {
    struct Sub {
        uint256 chainId;
        address contract_;
        uint256 topic0;
        uint256 topic1;
        uint256 topic2;
        uint256 topic3;
    }

    Sub[] public subs;
    ISystemContract.CallbackConfiguration_V_1_0[] internal _callbacks;
    mapping(address => uint256) public debt;

    receive() external payable {}

    function subscribe(uint256 c, address a, uint256 t0, uint256 t1, uint256 t2, uint256 t3) external {
        subs.push(Sub(c, a, t0, t1, t2, t3));
    }

    function unsubscribe(uint256, address, uint256, uint256, uint256, uint256) external {}

    function requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0 memory config) external {
        _callbacks.push(config);
    }

    function subCount() external view returns (uint256) {
        return subs.length;
    }

    function callbackCount() external view returns (uint256) {
        return _callbacks.length;
    }

    function callbackAt(uint256 i) external view returns (ISystemContract.CallbackConfiguration_V_1_0 memory) {
        return _callbacks[i];
    }

    function setDebt(address who, uint256 amount) external {
        debt[who] = amount;
    }
}

/// @notice Stand-in for a destination chain's callback proxy: overwrites the payload's first argument with
///         the requesting reactive contract's address, then calls the target, and emits CallbackFailure on
///         a revert, the way the real proxy does.
contract MockCallbackProxy {
    event CallbackFailure(address indexed target_, bytes payload_);

    mapping(address => uint256) public debt;

    receive() external payable {}

    function deliver(address reactive, address target, bytes memory payload) external returns (bool ok) {
        assembly ("memory-safe") {
            // payload layout: [len][selector(4)][arg0(32)]... ; arg0 starts at payload+32+4
            let p := add(add(payload, 32), 4)
            mstore(p, reactive)
        }
        (ok,) = target.call(payload);
        if (!ok) emit CallbackFailure(target, payload);
    }
}
