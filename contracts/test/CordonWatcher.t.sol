// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {IReactive} from "reactive-lib/interfaces/IReactive.sol";
import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";
import {AbstractPayer} from "reactive-lib/base/AbstractPayer.sol";
import {CordonWatcher} from "../src/CordonWatcher.sol";
import {MockSystem} from "./mocks/MockReactive.sol";

contract CordonWatcherTest is Test {
    address constant SYSTEM_ADDR = 0x8888888888888888888888888888888888888888;
    uint256 constant REACTIVE_IGNORE = 0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad;
    uint256 constant BASE = 84532;
    uint256 constant UNI = 1301;

    MockSystem sys;
    CordonWatcher w;

    address owner = makeAddr("owner");
    address hot = makeAddr("hotWallet");
    address cold = makeAddr("exchangeCold");
    address thief = makeAddr("thief");
    address thief2 = makeAddr("thief2");
    address usdt = makeAddr("USDT");
    address junk = makeAddr("JUNK");
    address gateBase = makeAddr("gateBase");
    address gateUni = makeAddr("gateUni");
    address proxyBase = makeAddr("proxyBase");
    address proxyUni = makeAddr("proxyUni");

    uint256 constant LINE = 5_000_000e6;

    function setUp() public {
        MockSystem impl = new MockSystem();
        vm.etch(SYSTEM_ADDR, address(impl).code);
        sys = MockSystem(payable(SYSTEM_ADDR));

        w = new CordonWatcher(owner);
        vm.startPrank(owner);
        w.watch(BASE, hot);
        w.setAllowed(BASE, cold, true);
        w.setLimit(BASE, usdt, LINE);
        w.addMarket(BASE, gateBase, proxyBase, 2_000_000);
        w.addMarket(UNI, gateUni, proxyUni, 2_000_000);
        vm.stopPrank();
    }

    // ------------------------------------------------------------------ helpers

    function _transfer(uint256 chainId, address token, address from, address to, uint256 amount, uint256 txHash)
        internal
        pure
        returns (IReactive.LogRecord memory r)
    {
        r.chainId = chainId;
        r.contractAddress = token;
        r.topic0 = 0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef;
        r.topic1 = uint256(uint160(from));
        r.topic2 = uint256(uint160(to));
        r.data = abi.encode(amount);
        r.blockNumber = 1000;
        r.txHash = txHash;
    }

    function _react(IReactive.LogRecord memory r) internal {
        vm.prank(SYSTEM_ADDR);
        w.react(r);
    }

    // ------------------------------------------------------------------ subscriptions

    function test_watch_subscribesToTransfersSentByTheHotWallet() public view {
        (uint256 c, address a, uint256 t0, uint256 t1, uint256 t2, uint256 t3) = sys.subs(0);
        assertEq(c, BASE);
        assertEq(a, address(0), "any token contract");
        assertEq(t0, w.TRANSFER_TOPIC());
        assertEq(t1, uint256(uint160(hot)), "sender = hot wallet");
        assertEq(t2, REACTIVE_IGNORE);
        assertEq(t3, REACTIVE_IGNORE);
    }

    function test_addMarket_subscribesToCallbackFailuresForThatGate() public view {
        (uint256 c, address a, uint256 t0, uint256 t1,,) = sys.subs(1);
        assertEq(c, BASE);
        assertEq(a, proxyBase);
        assertEq(t0, uint256(keccak256("CallbackFailure(address,bytes)")));
        assertEq(t1, uint256(uint160(gateBase)));
    }

    // ------------------------------------------------------------------ the drain rule

    function test_singleLargeTransferToFreshAddress_freezesEveryMarket() public {
        _react(_transfer(BASE, usdt, hot, thief, LINE, 0xabc));

        assertEq(w.incidents(), 1);
        assertEq(sys.callbackCount(), 2, "one callback per market");

        ISystemContract.CallbackConfiguration_V_1_0 memory cb = sys.callbackAt(0);
        assertEq(cb.chainId, BASE);
        assertEq(cb.recipient, gateBase);
        assertEq(cb.gasLimit, 2_000_000);
        bytes memory expected = abi.encodeWithSignature(
            "cordon(address,uint256,address,uint256,uint256)", address(0), BASE, usdt, uint256(0xabc), uint256(1000)
        );
        assertEq(cb.payload, expected);

        cb = sys.callbackAt(1);
        assertEq(cb.chainId, UNI, "the other chain too");
        assertEq(cb.recipient, gateUni);
    }

    function test_transferToAllowlistedExchangeWallet_neverTriggers() public {
        _react(_transfer(BASE, usdt, hot, cold, 50_000_000e6, 1));
        assertEq(w.incidents(), 0);
        assertEq(sys.callbackCount(), 0);
        (uint128 sum,) = w.outflow(BASE, hot, usdt);
        assertEq(sum, 0, "not even counted");
    }

    function test_unknownToken_isIgnored() public {
        _react(_transfer(BASE, junk, hot, thief, type(uint128).max, 1));
        assertEq(w.incidents(), 0);
        assertEq(sys.callbackCount(), 0);
    }

    function test_transferFromUnwatchedWallet_isIgnored() public {
        _react(_transfer(BASE, usdt, thief, thief2, LINE * 10, 1));
        assertEq(w.incidents(), 0);
    }

    function test_sameWalletOnAnotherChain_isNotWatched() public {
        vm.prank(owner);
        w.setLimit(UNI, usdt, LINE);
        _react(_transfer(UNI, usdt, hot, thief, LINE, 1));
        assertEq(w.incidents(), 0);
    }

    function test_splitDrain_isSummedOverTheWindow() public {
        _react(_transfer(BASE, usdt, hot, thief, LINE / 2, 1));
        assertEq(w.incidents(), 0);
        vm.warp(block.timestamp + 100);
        _react(_transfer(BASE, usdt, hot, thief2, LINE / 2, 2));
        assertEq(w.incidents(), 1);
        assertEq(sys.callbackCount(), 2);
    }

    function test_windowExpires_sumResets() public {
        _react(_transfer(BASE, usdt, hot, thief, LINE / 2, 1));
        vm.warp(block.timestamp + w.window());
        _react(_transfer(BASE, usdt, hot, thief, LINE / 2, 2));
        assertEq(w.incidents(), 0);
        (uint128 sum,) = w.outflow(BASE, hot, usdt);
        assertEq(sum, LINE / 2);
    }

    function test_oneFreezeRoundPerWindow_noCallbackStorm() public {
        _react(_transfer(BASE, usdt, hot, thief, LINE, 1));
        _react(_transfer(BASE, usdt, hot, thief, LINE, 2));
        _react(_transfer(BASE, usdt, hot, thief2, LINE, 3));
        assertEq(w.incidents(), 1);
        assertEq(sys.callbackCount(), 2);

        vm.warp(block.timestamp + w.window());
        _react(_transfer(BASE, usdt, hot, thief, LINE, 4));
        assertEq(w.incidents(), 2, "a new window can fire again");
        assertEq(sys.callbackCount(), 4);
    }

    // ------------------------------------------------------------------ one-hop follow

    function test_drainReceiver_isFollowed_andItsNextHopIsLogged() public {
        uint256 before = sys.subCount();
        _react(_transfer(BASE, usdt, hot, thief, LINE, 1));
        assertEq(sys.subCount(), before + 1);
        (uint256 c,, uint256 t0, uint256 t1,,) = sys.subs(before);
        assertEq(c, BASE);
        assertEq(t0, w.TRANSFER_TOPIC());
        assertEq(t1, uint256(uint160(thief)));
        assertEq(w.followedFrom(BASE, thief), hot);

        vm.recordLogs();
        _react(_transfer(BASE, usdt, thief, thief2, LINE, 2));
        Vm.Log[] memory logs = vm.getRecordedLogs();

        assertEq(w.incidents(), 1, "a hop never fires another freeze round");
        assertEq(sys.subCount(), before + 1, "only one hop is followed");

        bytes32 hopSig = keccak256("Hop(uint256,address,address,address,uint256,address,uint256)");
        bool sawHop;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics[0] == hopSig) {
                sawHop = true;
                assertEq(logs[i].topics[2], bytes32(uint256(uint160(thief))));
                assertEq(logs[i].topics[3], bytes32(uint256(uint160(thief2))));
            }
        }
        assertTrue(sawHop);
    }

    function test_followIsNotRepeated() public {
        _react(_transfer(BASE, usdt, hot, thief, LINE, 1));
        uint256 n = sys.subCount();
        _react(_transfer(BASE, usdt, hot, thief, LINE, 2));
        assertEq(sys.subCount(), n);
    }

    // ------------------------------------------------------------------ retry on CallbackFailure

    function _failure(uint256 chainId, address proxy, address gate, bytes memory payload)
        internal
        pure
        returns (IReactive.LogRecord memory r)
    {
        r.chainId = chainId;
        r.contractAddress = proxy;
        r.topic0 = uint256(keccak256("CallbackFailure(address,bytes)"));
        r.topic1 = uint256(uint160(gate));
        r.data = abi.encode(payload);
    }

    function test_failedCallback_isRetriedOnceWithDoubleGas() public {
        _react(_transfer(BASE, usdt, hot, thief, LINE, 1));
        bytes memory payload = sys.callbackAt(0).payload;

        _react(_failure(BASE, proxyBase, gateBase, payload));
        assertEq(sys.callbackCount(), 3);
        ISystemContract.CallbackConfiguration_V_1_0 memory cb = sys.callbackAt(2);
        assertEq(cb.recipient, gateBase);
        assertEq(cb.gasLimit, 4_000_000);
        assertEq(cb.payload, payload);

        _react(_failure(BASE, proxyBase, gateBase, payload));
        assertEq(sys.callbackCount(), 3, "never a second retry");
    }

    function test_failureForUnknownGate_isIgnored() public {
        _react(_failure(BASE, proxyBase, makeAddr("stranger"), hex"01"));
        assertEq(sys.callbackCount(), 0);
    }

    // ------------------------------------------------------------------ access control

    function test_react_onlySystem() public {
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), SYSTEM_ADDR));
        w.react(_transfer(BASE, usdt, hot, thief, LINE, 1));
    }

    function test_config_onlyOwner() public {
        vm.expectRevert(CordonWatcher.NotOwner.selector);
        w.setAllowed(BASE, thief, true);
        vm.expectRevert(CordonWatcher.NotOwner.selector);
        w.setLimit(BASE, usdt, 1);
        vm.expectRevert(CordonWatcher.NotOwner.selector);
        w.watch(BASE, thief);
        vm.expectRevert(CordonWatcher.NotOwner.selector);
        w.addMarket(BASE, thief, proxyBase, 1);
        vm.expectRevert(CordonWatcher.NotOwner.selector);
        w.setWindow(1);
    }

    function test_badConfig_reverts() public {
        vm.startPrank(owner);
        vm.expectRevert(CordonWatcher.BadConfig.selector);
        w.watch(BASE, hot); // already watched
        vm.expectRevert(CordonWatcher.BadConfig.selector);
        w.addMarket(BASE, address(0), proxyBase, 1);
        vm.expectRevert(CordonWatcher.BadConfig.selector);
        w.setLimit(BASE, usdt, uint256(type(uint128).max) + 1);
        vm.expectRevert(CordonWatcher.BadConfig.selector);
        w.setWindow(0);
        vm.stopPrank();
    }

    // ------------------------------------------------------------------ fuzz

    /// @dev Below the line, any split of transfers inside one window never fires.
    function testFuzz_belowLine_neverFires(uint96[6] memory parts) public {
        uint256 total;
        for (uint256 i; i < parts.length; ++i) {
            uint256 a = uint256(parts[i]) % (LINE / 6);
            total += a;
            _react(_transfer(BASE, usdt, hot, thief, a, i));
        }
        assertLt(total, LINE);
        assertEq(w.incidents(), 0);
        assertEq(sys.callbackCount(), 0);
    }

    /// @dev Transfers to allowlisted wallets never fire, whatever the amount.
    function testFuzz_allowlisted_neverFires(uint128 amount) public {
        _react(_transfer(BASE, usdt, hot, cold, amount, 1));
        assertEq(w.incidents(), 0);
    }
}

import {Vm} from "forge-std/Vm.sol";
