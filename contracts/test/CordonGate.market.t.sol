// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {TestnetProcedures} from "aave-v3-origin-tests/utils/TestnetProcedures.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {AbstractPayer} from "reactive-lib/base/AbstractPayer.sol";
import {AbstractCallback} from "reactive-lib/base/AbstractCallback.sol";
import {IReactive} from "reactive-lib/interfaces/IReactive.sol";
import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";
import {Errors} from "aave-v3-origin/contracts/protocol/libraries/helpers/Errors.sol";
import {IAaveOracle} from "aave-v3-origin/contracts/interfaces/IAaveOracle.sol";

import {CordonGate} from "../src/CordonGate.sol";
import {CordonWatcher} from "../src/CordonWatcher.sol";
import {IPoolLike, IPoolConfiguratorLike} from "../src/interfaces/ILendingMarket.sol";
import {MockCallbackProxy, MockSystem} from "./mocks/MockReactive.sol";

/// @notice Runs Cordon against the unmodified open-source lending code (deployed fresh in the test),
///         with the gate holding only the emergency admin role.
contract CordonGateMarketTest is TestnetProcedures {
    address constant SYSTEM_ADDR = 0x8888888888888888888888888888888888888888;
    uint256 constant ORIGIN = 84532;

    MockCallbackProxy proxy;
    CordonGate gate;
    address watcher = makeAddr("watcher");
    address guardian = makeAddr("guardian");
    address attacker = makeAddr("attacker");
    address originUSDT = makeAddr("originUSDT");

    function setUp() public {
        initTestEnvironment();
        proxy = new MockCallbackProxy();
        gate = new CordonGate(
            IPayable(payable(address(proxy))),
            watcher,
            IPoolLike(address(contracts.poolProxy)),
            IPoolConfiguratorLike(address(contracts.poolConfiguratorProxy)),
            guardian
        );
        vm.prank(poolAdmin);
        contracts.aclManager.addEmergencyAdmin(address(gate));

        vm.startPrank(guardian);
        gate.mapAsset(ORIGIN, originUSDT, tokenList.usdx);
        address[] memory exits = new address[](1);
        exits[0] = tokenList.weth;
        gate.setExitAssets(exits);
        vm.stopPrank();

        // Lenders: carol supplies WETH and USDX so there's something to borrow.
        vm.startPrank(carol);
        contracts.poolProxy.supply(tokenList.weth, 50e18, carol, 0);
        contracts.poolProxy.supply(tokenList.usdx, 50_000e6, carol, 0);
        vm.stopPrank();

        // A normal borrower opened before the incident: alice supplies WBTC, borrows WETH.
        vm.startPrank(alice);
        contracts.poolProxy.supply(tokenList.wbtc, 1e8, alice, 0);
        contracts.poolProxy.borrow(tokenList.weth, 5e18, 2, 0, alice);
        vm.stopPrank();

        // The attacker holds "stolen" USDX.
        vm.prank(poolAdmin);
        usdx.mint(attacker, 1_000_000e6);
        vm.startPrank(attacker);
        usdx.approve(address(contracts.poolProxy), type(uint256).max);
        vm.stopPrank();
    }

    function _cordonPayload() internal view returns (bytes memory) {
        return abi.encodeWithSignature(
            "cordon(address,uint256,address,uint256,uint256)", address(0), ORIGIN, originUSDT, uint256(0xbeef), uint256(77)
        );
    }

    function _deliver() internal returns (bool) {
        return proxy.deliver(watcher, address(gate), _cordonPayload());
    }

    // ------------------------------------------------------------------ the race

    function test_unguarded_attackerSuppliesStolenUSDT_andBorrowsWETH() public {
        vm.startPrank(attacker);
        contracts.poolProxy.supply(tokenList.usdx, 100_000e6, attacker, 0);
        contracts.poolProxy.borrow(tokenList.weth, 10e18, 2, 0, attacker);
        vm.stopPrank();
        assertEq(weth.balanceOf(attacker), 10e18, "the exit Cordon closes");
    }

    function test_guarded_attackerCanNotSupplyTheDrainedToken() public {
        assertTrue(_deliver());
        vm.prank(attacker);
        vm.expectRevert(Errors.ReserveFrozen.selector);
        contracts.poolProxy.supply(tokenList.usdx, 100_000e6, attacker, 0);
    }

    function test_guarded_noOneCanBorrowTheExitAsset() public {
        // Even with clean collateral posted before the freeze.
        vm.startPrank(attacker);
        contracts.poolProxy.supply(tokenList.usdx, 100_000e6, attacker, 0);
        vm.stopPrank();
        assertTrue(_deliver());
        vm.prank(attacker);
        vm.expectRevert(Errors.ReserveFrozen.selector);
        contracts.poolProxy.borrow(tokenList.weth, 10e18, 2, 0, attacker);
    }

    function test_freezesExactlyTheConfiguredReserves() public {
        assertTrue(_deliver());
        assertTrue(gate.isFrozen(tokenList.usdx));
        assertTrue(gate.isFrozen(tokenList.weth));
        assertFalse(gate.isFrozen(tokenList.wbtc), "every other reserve stays open");
        assertEq(gate.incidents(), 1);
    }

    // ------------------------------------------------------------------ what stays open

    function test_frozen_borrowerCanStillRepay() public {
        assertTrue(_deliver());
        vm.prank(alice);
        uint256 repaid = contracts.poolProxy.repay(tokenList.weth, 1e18, 2, alice);
        assertEq(repaid, 1e18);
    }

    function test_frozen_lenderCanStillWithdraw() public {
        assertTrue(_deliver());
        vm.startPrank(carol);
        contracts.poolProxy.withdraw(tokenList.weth, 10e18, carol);
        contracts.poolProxy.withdraw(tokenList.usdx, 10_000e6, carol);
        vm.stopPrank();
    }

    function test_frozen_liquidationStillWorks() public {
        assertTrue(_deliver());
        // WBTC collapses: alice's WBTC-backed WETH loan becomes liquidatable.
        address wbtcFeed = contracts.aaveOracle.getSourceOfAsset(tokenList.wbtc);
        vm.mockCall(wbtcFeed, abi.encodeWithSignature("latestAnswer()"), abi.encode(int256(9000e8)));
        (,,,,, uint256 hf) = contracts.poolProxy.getUserAccountData(alice);
        assertLt(hf, 1e18, "alice is liquidatable");

        vm.startPrank(bob);
        weth.approve(address(contracts.poolProxy), type(uint256).max);
        contracts.poolProxy.liquidationCall(tokenList.wbtc, tokenList.weth, alice, 1e18, false);
        vm.stopPrank();
    }

    // ------------------------------------------------------------------ who can freeze

    function test_onlyTheCallbackProxy() public {
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), address(proxy)));
        gate.cordon(watcher, ORIGIN, originUSDT, 1, 1);
    }

    function test_onlyTheWatcherThroughTheProxy() public {
        address fake = makeAddr("fakeReactive");
        bool ok = proxy.deliver(fake, address(gate), _cordonPayload());
        assertFalse(ok, "proxy reports failure");
        assertFalse(gate.isFrozen(tokenList.usdx));

        vm.prank(address(proxy));
        vm.expectRevert(abi.encodeWithSelector(AbstractCallback.CallbackNotAuthorized.selector, fake, watcher));
        gate.cordon(fake, ORIGIN, originUSDT, 1, 1);
    }

    function test_guardianCanNotFreeze() public {
        vm.prank(guardian);
        vm.expectRevert();
        gate.cordon(watcher, ORIGIN, originUSDT, 1, 1);
    }

    function test_retryIsIdempotent() public {
        assertTrue(_deliver());
        assertTrue(_deliver(), "second delivery doesn't revert");
        assertEq(gate.incidents(), 2);
    }

    function test_unmappedOriginToken_stillFreezesExitAssets() public {
        bytes memory payload = abi.encodeWithSignature(
            "cordon(address,uint256,address,uint256,uint256)", address(0), ORIGIN, makeAddr("otherToken"), uint256(1), uint256(1)
        );
        assertTrue(proxy.deliver(watcher, address(gate), payload));
        assertTrue(gate.isFrozen(tokenList.weth));
        assertFalse(gate.isFrozen(tokenList.usdx));
    }

    // ------------------------------------------------------------------ lifting

    function test_onlyGuardianLifts_andMarketReopens() public {
        assertTrue(_deliver());
        address[] memory assets = new address[](2);
        assets[0] = tokenList.usdx;
        assets[1] = tokenList.weth;

        vm.expectRevert(CordonGate.NotGuardian.selector);
        gate.lift(assets);

        vm.prank(guardian);
        gate.lift(assets);
        assertFalse(gate.isFrozen(tokenList.usdx));
        assertFalse(gate.isFrozen(tokenList.weth));

        vm.prank(attacker);
        contracts.poolProxy.supply(tokenList.usdx, 1e6, attacker, 0);
    }

    function test_frozenStaysFrozenOverTime() public {
        assertTrue(_deliver());
        vm.warp(block.timestamp + 365 days);
        assertTrue(gate.isFrozen(tokenList.usdx), "no timer an attacker can wait out");
    }

    function test_configOnlyGuardian() public {
        vm.expectRevert(CordonGate.NotGuardian.selector);
        gate.mapAsset(ORIGIN, originUSDT, address(1));
        vm.expectRevert(CordonGate.NotGuardian.selector);
        gate.setExitAssets(new address[](0));
        vm.expectRevert(CordonGate.NotGuardian.selector);
        gate.setGuardian(attacker);
    }

    // ------------------------------------------------------------------ the gate's power is the emergency role, nothing more

    function test_gateHoldsOnlyTheEmergencyRole() public view {
        assertTrue(contracts.aclManager.isEmergencyAdmin(address(gate)));
        assertFalse(contracts.aclManager.isPoolAdmin(address(gate)));
        assertFalse(contracts.aclManager.isRiskAdmin(address(gate)));
    }

    // ------------------------------------------------------------------ the full loop, watcher to market

    function test_endToEnd_drainOnOriginFreezesTheMarket() public {
        MockSystem impl = new MockSystem();
        vm.etch(SYSTEM_ADDR, address(impl).code);
        MockSystem sys = MockSystem(payable(SYSTEM_ADDR));

        address owner = makeAddr("owner");
        address hot = makeAddr("hot");
        CordonWatcher w = new CordonWatcher(owner);
        CordonGate g = new CordonGate(
            IPayable(payable(address(proxy))),
            address(w),
            IPoolLike(address(contracts.poolProxy)),
            IPoolConfiguratorLike(address(contracts.poolConfiguratorProxy)),
            guardian
        );
        vm.prank(poolAdmin);
        contracts.aclManager.addEmergencyAdmin(address(g));
        vm.startPrank(guardian);
        g.mapAsset(ORIGIN, originUSDT, tokenList.usdx);
        address[] memory exits = new address[](1);
        exits[0] = tokenList.weth;
        g.setExitAssets(exits);
        vm.stopPrank();

        vm.startPrank(owner);
        w.watch(ORIGIN, hot);
        w.setLimit(ORIGIN, originUSDT, 5_000_000e6);
        w.addMarket(block.chainid, address(g), address(proxy), 3_000_000);
        vm.stopPrank();

        IReactive.LogRecord memory r;
        r.chainId = ORIGIN;
        r.contractAddress = originUSDT;
        r.topic0 = w.TRANSFER_TOPIC();
        r.topic1 = uint256(uint160(hot));
        r.topic2 = uint256(uint160(attacker));
        r.data = abi.encode(uint256(5_000_000e6));
        r.blockNumber = 123;
        r.txHash = 0xd1;
        vm.prank(SYSTEM_ADDR);
        w.react(r);

        ISystemContract.CallbackConfiguration_V_1_0 memory cb = sys.callbackAt(0);
        assertEq(cb.recipient, address(g));
        uint256 gasBefore = gasleft();
        bool ok = proxy.deliver{gas: cb.gasLimit}(address(w), cb.recipient, cb.payload);
        uint256 used = gasBefore - gasleft();
        assertTrue(ok);
        assertLt(used, cb.gasLimit, "the configured gas limit covers a real freeze");
        assertTrue(g.isFrozen(tokenList.usdx));
        assertTrue(g.isFrozen(tokenList.weth));

        vm.prank(attacker);
        vm.expectRevert(Errors.ReserveFrozen.selector);
        contracts.poolProxy.supply(tokenList.usdx, 1e6, attacker, 0);
    }
}
