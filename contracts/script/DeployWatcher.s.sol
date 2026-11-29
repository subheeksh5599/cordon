// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Script, console} from "forge-std/Script.sol";
import {stdJson} from "forge-std/StdJson.sol";
import {CordonWatcher} from "../src/CordonWatcher.sol";

/// @notice Step 1 on Lasna: deploy the watcher, funded so it can pay for subscriptions and callbacks.
///   WATCHER_FUNDS  wei (lREACT) sent at deployment
contract DeployWatcher is Script {
    function run() external {
        uint256 funds = vm.envOr("WATCHER_FUNDS", uint256(5 ether));
        vm.startBroadcast();
        CordonWatcher w = new CordonWatcher{value: funds}(msg.sender);
        vm.stopBroadcast();

        string memory k = "w";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeAddress(k, "owner", msg.sender);
        string memory out = vm.serializeAddress(k, "watcher", address(w));
        vm.writeJson(out, string.concat("deployments/", vm.toString(block.chainid), "-watcher.json"));
        console.log("watcher", address(w));
    }
}

/// @notice Step 3 on Lasna, after the gates exist: what to watch, what to ignore, the drain line, and the
///         markets to freeze.
///   ORIGIN_CHAIN_ID, HOT_WALLET, COLD_WALLET, ORIGIN_TOKEN, LINE (token units)
///   GATES  comma-separated deployments/<chain>-gate.json paths
///   GATE_GAS  callback gas limit per freeze
contract ConfigureWatcher is Script {
    using stdJson for string;

    function run() external {
        string memory wj = vm.readFile(string.concat("deployments/", vm.toString(block.chainid), "-watcher.json"));
        CordonWatcher w = CordonWatcher(payable(wj.readAddress(".watcher")));
        uint256 origin = vm.envUint("ORIGIN_CHAIN_ID");
        address hot = vm.envAddress("HOT_WALLET");
        address cold = vm.envAddress("COLD_WALLET");
        address token = vm.envAddress("ORIGIN_TOKEN");
        uint256 line = vm.envUint("LINE");
        string[] memory gates = vm.envString("GATES", ",");
        uint64 gas = uint64(vm.envOr("GATE_GAS", uint256(3_000_000)));

        vm.startBroadcast();
        w.watch(origin, hot);
        w.setAllowed(origin, cold, true);
        w.setLimit(origin, token, line);
        for (uint256 i; i < gates.length; ++i) {
            string memory g = vm.readFile(gates[i]);
            w.addMarket(g.readUint(".chainId"), g.readAddress(".gate"), g.readAddress(".callbackProxy"), gas);
        }
        vm.stopBroadcast();
        console.log("configured", address(w), gates.length);
    }
}
