// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script, console} from "forge-std/Script.sol";
import {stdJson} from "forge-std/StdJson.sol";
import "aave-v3-origin/deployments/interfaces/IMarketReportTypes.sol";
import {AaveV3BatchOrchestration} from "aave-v3-origin/deployments/projects/aave-v3-batched/AaveV3BatchOrchestration.sol";
import {IAaveV3ConfigEngine} from "aave-v3-origin/contracts/extensions/v3-config-engine/IAaveV3ConfigEngine.sol";
import {ACLManager} from "aave-v3-origin/contracts/protocol/configuration/ACLManager.sol";
import {WETH9} from "aave-v3-origin/contracts/dependencies/weth/WETH9.sol";
import {TestnetERC20} from "aave-v3-origin/contracts/mocks/testnet-helpers/TestnetERC20.sol";
import {CordonListing} from "./CordonListing.sol";

/// @notice Deploys one lending market (the unmodified open-source lending code) with tUSDT, tUSDC and WETH
///         reserves, and writes its addresses to deployments/<chainId>-<label>.json.
///         Usage: LABEL=guarded forge script script/DeployMarket.s.sol --rpc-url $RPC --private-key $DEPLOYER_PRIVATE_KEY --broadcast --slow
///         Set TOKENS_FROM=<path to an earlier market json on the same chain> to reuse its tokens.
contract DeployMarket is Script {
    using stdJson for string;

    struct Tokens {
        address usdt;
        address usdc;
        address weth;
    }

    function run() external {
        string memory label = vm.envString("LABEL");
        vm.startBroadcast();
        Tokens memory t = _tokens(msg.sender);
        (MarketReport memory r, CordonListing listing) = _market(msg.sender, label, t);
        vm.stopBroadcast();
        _write(label, r, listing, t);
    }

    function _tokens(address deployer) internal returns (Tokens memory t) {
        string memory from = vm.envOr("TOKENS_FROM", string(""));
        if (bytes(from).length == 0) {
            t.weth = address(new WETH9());
            t.usdt = address(new TestnetERC20("Test Tether USD", "tUSDT", 6, deployer));
            t.usdc = address(new TestnetERC20("Test USD Coin", "tUSDC", 6, deployer));
        } else {
            string memory prev = vm.readFile(from);
            t.usdt = prev.readAddress(".tokens.tUSDT");
            t.usdc = prev.readAddress(".tokens.tUSDC");
            t.weth = prev.readAddress(".tokens.WETH");
        }
    }

    function _market(address deployer, string memory label, Tokens memory t)
        internal
        returns (MarketReport memory r, CordonListing listing)
    {
        Roles memory roles = Roles({marketOwner: deployer, poolAdmin: deployer, emergencyAdmin: deployer});
        MarketConfig memory config;
        config.marketId = string.concat("Cordon test market: ", label);
        config.providerId = uint256(keccak256(bytes(label))) % 1e6;
        config.salt = keccak256(abi.encodePacked("cordon-", label, block.chainid));
        config.oracleDecimals = 8;
        config.flashLoanPremium = 0.0005e4;
        config.wrappedNativeToken = t.weth;
        DeployFlags memory flags;
        MarketReport memory empty;

        r = AaveV3BatchOrchestration.deployAaveV3(deployer, roles, config, flags, empty);
        listing = new CordonListing(IAaveV3ConfigEngine(r.configEngine), t.usdt, t.usdc, t.weth, r);
        ACLManager(r.aclManager).addPoolAdmin(address(listing));
        listing.execute();
    }

    function _write(string memory label, MarketReport memory r, CordonListing listing, Tokens memory t) internal {
        string memory tokens = _tokensJson(t);
        string memory feeds = _feedsJson(listing);
        string memory k = "m";
        vm.serializeString(k, "label", label);
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeAddress(k, "pool", r.poolProxy);
        vm.serializeAddress(k, "poolConfigurator", r.poolConfiguratorProxy);
        vm.serializeAddress(k, "aclManager", r.aclManager);
        vm.serializeAddress(k, "oracle", r.aaveOracle);
        vm.serializeAddress(k, "dataProvider", r.protocolDataProvider);
        vm.serializeAddress(k, "addressesProvider", r.poolAddressesProvider);
        vm.serializeString(k, "feeds", feeds);
        string memory out = vm.serializeString(k, "tokens", tokens);
        _save(label, out);
        console.log("market", label, r.poolProxy);
    }

    function _tokensJson(Tokens memory t) internal returns (string memory) {
        string memory tk = "t";
        vm.serializeAddress(tk, "tUSDT", t.usdt);
        vm.serializeAddress(tk, "tUSDC", t.usdc);
        return vm.serializeAddress(tk, "WETH", t.weth);
    }

    function _feedsJson(CordonListing listing) internal returns (string memory) {
        string memory fk = "f";
        vm.serializeAddress(fk, "tUSDT", listing.USDT_FEED());
        vm.serializeAddress(fk, "tUSDC", listing.USDC_FEED());
        return vm.serializeAddress(fk, "WETH", listing.WETH_FEED());
    }

    function _save(string memory label, string memory out) internal {
        string memory path = string.concat("deployments/", vm.toString(block.chainid), "-", label, ".json");
        vm.writeJson(out, path);
        console.log("written", path);
    }
}
