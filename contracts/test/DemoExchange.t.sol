// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test, Vm} from "forge-std/Test.sol";
import {TestnetERC20} from "aave-v3-origin/contracts/mocks/testnet-helpers/TestnetERC20.sol";
import {DemoExchange, IERC20Min} from "../src/DemoExchange.sol";

contract DemoExchangeTest is Test {
    TestnetERC20 usdt;
    DemoExchange ex;
    address cold = makeAddr("cold");
    address visitor = makeAddr("visitor");
    uint256 constant AMT = 5_000_000e6;

    function setUp() public {
        usdt = new TestnetERC20("Test Tether USD", "tUSDT", 6, address(this));
        ex = new DemoExchange(IERC20Min(address(usdt)), cold, AMT, 180);
        usdt.mint(address(ex), 100 * AMT);
        vm.warp(1_000_000);
    }

    function test_anyoneCanDrainToAnyOutsideAddress() public {
        vm.recordLogs();
        vm.prank(visitor);
        ex.drain(visitor);
        assertEq(usdt.balanceOf(visitor), AMT);
        assertEq(ex.drains(), 1);

        // The watcher sees exactly what it sees from a real hot wallet: a Transfer whose sender is the exchange.
        bytes32 sig = keccak256("Transfer(address,address,uint256)");
        bool seen;
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == address(usdt) && logs[i].topics[0] == sig) {
                assertEq(logs[i].topics[1], bytes32(uint256(uint160(address(ex)))));
                assertEq(logs[i].topics[2], bytes32(uint256(uint160(visitor))));
                assertEq(abi.decode(logs[i].data, (uint256)), AMT);
                seen = true;
            }
        }
        assertTrue(seen);
    }

    function test_rebalanceGoesToTheColdWallet() public {
        vm.prank(visitor);
        ex.rebalance();
        assertEq(usdt.balanceOf(cold), 2 * AMT);
        assertEq(ex.rebalances(), 1);
    }

    function test_drainToOwnWalletRefused() public {
        vm.expectRevert(DemoExchange.OwnWallet.selector);
        ex.drain(cold);
        vm.expectRevert(DemoExchange.OwnWallet.selector);
        ex.drain(address(ex));
    }

    function test_cooldownIsSharedAndEnforced() public {
        ex.drain(visitor);
        vm.expectRevert(abi.encodeWithSelector(DemoExchange.CoolingDown.selector, block.timestamp + 180));
        ex.rebalance();
        vm.warp(block.timestamp + 179);
        vm.expectRevert(abi.encodeWithSelector(DemoExchange.CoolingDown.selector, block.timestamp + 1));
        ex.drain(visitor);
        vm.warp(block.timestamp + 1);
        ex.rebalance();
        assertEq(ex.readyAt(), block.timestamp + 180);
    }
}
