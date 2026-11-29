// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Script, console} from "forge-std/Script.sol";
import {stdJson} from "forge-std/StdJson.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {CordonGate} from "../src/CordonGate.sol";
import {IPoolLike, IPoolConfiguratorLike} from "../src/interfaces/ILendingMarket.sol";

interface IACLManagerLike {
    function addEmergencyAdmin(address admin) external;
}

/// @notice Deploys a CordonGate next to a market deployed by DeployMarket, gives it the emergency role,
///         maps the origin chain's drained token to the local reserve, sets WETH as the exit asset, and
///         hands the guardian seat to GUARDIAN.
///   MARKET_JSON      deployments/<chain>-<label>.json
///   WATCHER          CordonWatcher address on Lasna
///   CALLBACK_PROXY   this chain's callback proxy
///   ORIGIN_CHAIN_ID  chain the hot wallet lives on
///   ORIGIN_TOKEN     the token the hot wallet holds there
///   GUARDIAN         address that may lift freezes
///   GATE_FUNDS       wei sent to the gate to pay for callbacks
contract DeployGate is Script {
    using stdJson for string;

    struct Cfg {
        string marketPath;
        address pool;
        address configurator;
        address acl;
        address usdt;
        address weth;
        address watcher;
        address proxy;
        uint256 originChain;
        address originToken;
        address guardian;
        uint256 funds;
    }

    function _cfg() internal view returns (Cfg memory c) {
        c.marketPath = vm.envString("MARKET_JSON");
        string memory m = vm.readFile(c.marketPath);
        c.pool = m.readAddress(".pool");
        c.configurator = m.readAddress(".poolConfigurator");
        c.acl = m.readAddress(".aclManager");
        c.usdt = m.readAddress(".tokens.tUSDT");
        c.weth = m.readAddress(".tokens.WETH");
        c.watcher = vm.envAddress("WATCHER");
        c.proxy = vm.envAddress("CALLBACK_PROXY");
        c.originChain = vm.envUint("ORIGIN_CHAIN_ID");
        c.originToken = vm.envAddress("ORIGIN_TOKEN");
        c.guardian = vm.envAddress("GUARDIAN");
        c.funds = vm.envOr("GATE_FUNDS", uint256(0.001 ether));
    }

    function run() external {
        Cfg memory c = _cfg();
        vm.startBroadcast();
        CordonGate gate = new CordonGate{value: c.funds}(
            IPayable(payable(c.proxy)), c.watcher, IPoolLike(c.pool), IPoolConfiguratorLike(c.configurator), msg.sender
        );
        IACLManagerLike(c.acl).addEmergencyAdmin(address(gate));
        gate.mapAsset(c.originChain, c.originToken, c.usdt);
        address[] memory exits = new address[](1);
        exits[0] = c.weth;
        gate.setExitAssets(exits);
        gate.setGuardian(c.guardian);
        vm.stopBroadcast();
        _write(c, address(gate));
    }

    function _write(Cfg memory c, address gate) internal {
        string memory k = "g";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeAddress(k, "gate", gate);
        vm.serializeAddress(k, "watcher", c.watcher);
        vm.serializeAddress(k, "callbackProxy", c.proxy);
        vm.serializeAddress(k, "guardian", c.guardian);
        vm.serializeString(k, "market", c.marketPath);
        string memory out = vm.serializeAddress(k, "originToken", c.originToken);
        string memory path = string.concat("deployments/", vm.toString(block.chainid), "-gate.json");
        vm.writeJson(out, path);
        console.log("gate", gate);
    }
}
