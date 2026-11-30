// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Script, console} from "forge-std/Script.sol";
import {stdJson} from "forge-std/StdJson.sol";
import {DemoExchange, IERC20Min} from "../src/DemoExchange.sol";
import {CordonWatcher} from "../src/CordonWatcher.sol";

interface IMintable {
    function mint(address account, uint256 value) external returns (bool);
}

/// @notice Base Sepolia: deploy a public demo exchange wallet holding tUSDT. Reads the drained token and the
///         exchange's cold wallet from deployments/5318007-configured.json.
///   DEMO_FLOAT     tUSDT minted into it (default 1,000 drains' worth)
///   DEMO_COOLDOWN  seconds between moves (default 180)
contract DeployDemoExchange is Script {
    using stdJson for string;

    function run() external {
        string memory cfg = vm.readFile("deployments/5318007-configured.json");
        address token = cfg.readAddress(".token");
        address cold = cfg.readAddress(".coldWallet");
        uint256 line = vm.parseUint(cfg.readString(".line"));
        uint256 cooldown = vm.envOr("DEMO_COOLDOWN", uint256(180));
        uint256 floatAmt = vm.envOr("DEMO_FLOAT", line * 1000);

        vm.startBroadcast();
        DemoExchange ex = new DemoExchange(IERC20Min(token), cold, line, cooldown);
        IMintable(token).mint(address(ex), floatAmt);
        vm.stopBroadcast();

        string memory k = "d";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeUint(k, "cooldown", cooldown);
        vm.serializeUint(k, "drainAmount", line);
        string memory out = vm.serializeAddress(k, "exchange", address(ex));
        vm.writeJson(out, "deployments/84532-demo-exchange.json");
        console.log("demo exchange", address(ex));
    }
}

/// @notice Lasna: add the demo exchange to the watcher's watch list.
contract WatchDemoExchange is Script {
    using stdJson for string;

    function run() external {
        address w = vm.readFile("deployments/5318007-watcher.json").readAddress(".watcher");
        address ex = vm.readFile("deployments/84532-demo-exchange.json").readAddress(".exchange");
        vm.startBroadcast();
        CordonWatcher(payable(w)).watch(84532, ex);
        vm.stopBroadcast();
        console.log("watching", ex);
    }
}
