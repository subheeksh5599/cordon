// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "aave-v3-origin/contracts/extensions/v3-config-engine/AaveV3Payload.sol";
import {MockAggregator} from "aave-v3-origin/contracts/mocks/oracle/CLAggregators/MockAggregator.sol";
import {ACLManager} from "aave-v3-origin/contracts/protocol/configuration/ACLManager.sol";
import {MarketReport} from "aave-v3-origin/deployments/interfaces/IMarketReportTypes.sol";

/// @notice Lists the three test reserves on a freshly deployed market: tUSDT and tUSDC (6 decimals) and WETH.
///         Same shape as the lending code's own test listing; prices are fixed test feeds.
contract CordonListing is AaveV3Payload {
    bytes32 public constant POOL_ADMIN_ROLE_ID = 0x12ad05bde78c5ab75238ce885307f96ecd482bb402ef831f99e7018a0f169b7b;

    address public immutable USDT;
    address public immutable USDC;
    address public immutable WETH;
    address public immutable USDT_FEED;
    address public immutable USDC_FEED;
    address public immutable WETH_FEED;

    address immutable ATOKEN_IMPLEMENTATION;
    address immutable VARIABLE_DEBT_TOKEN_IMPLEMENTATION;
    ACLManager immutable ACL_MANAGER;

    constructor(IEngine engine, address usdt, address usdc, address weth, MarketReport memory report)
        AaveV3Payload(engine)
    {
        USDT = usdt;
        USDC = usdc;
        WETH = weth;
        USDT_FEED = address(new MockAggregator(1e8));
        USDC_FEED = address(new MockAggregator(1e8));
        WETH_FEED = address(new MockAggregator(3000e8));
        ATOKEN_IMPLEMENTATION = report.aToken;
        VARIABLE_DEBT_TOKEN_IMPLEMENTATION = report.variableDebtToken;
        ACL_MANAGER = ACLManager(report.aclManager);
    }

    function _listing(address asset, string memory symbol, address feed)
        internal
        view
        returns (IEngine.ListingWithCustomImpl memory)
    {
        return IEngine.ListingWithCustomImpl(
            IEngine.Listing({
                asset: asset,
                assetSymbol: symbol,
                priceFeed: feed,
                rateStrategyParams: IEngine.InterestRateInputData({
                    optimalUsageRatio: 80_00,
                    baseVariableBorrowRate: 0,
                    variableRateSlope1: 4_00,
                    variableRateSlope2: 60_00
                }),
                enabledToBorrow: EngineFlags.ENABLED,
                flashloanable: EngineFlags.ENABLED,
                ltv: 75_00,
                liqThreshold: 80_00,
                liqBonus: 5_00,
                reserveFactor: 10_00,
                supplyCap: 0,
                borrowCap: 0,
                liqProtocolFee: 10_00
            }),
            IEngine.TokenImplementations({aToken: ATOKEN_IMPLEMENTATION, vToken: VARIABLE_DEBT_TOKEN_IMPLEMENTATION})
        );
    }

    function newListingsCustom() public view override returns (IEngine.ListingWithCustomImpl[] memory l) {
        l = new IEngine.ListingWithCustomImpl[](3);
        l[0] = _listing(USDT, "tUSDT", USDT_FEED);
        l[1] = _listing(USDC, "tUSDC", USDC_FEED);
        l[2] = _listing(WETH, "WETH", WETH_FEED);
    }

    function getPoolContext() public pure override returns (IEngine.PoolContext memory) {
        return IEngine.PoolContext({networkName: "Cordon", networkAbbreviation: "Cor"});
    }

    function _postExecute() internal override {
        ACL_MANAGER.renounceRole(POOL_ADMIN_ROLE_ID, address(this));
    }
}
