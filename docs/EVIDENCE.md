# Evidence

Every figure in this repo, with its source. This is the one file that names products and companies, on purpose: a claim about what exists needs the neighbours on the record.

All sources were opened and read on Nov 29, 2026.

## Contents

- [The Oct 29 theft](#the-oct-29-theft)
- [The Nov 2 incident](#the-nov-2-incident)
- [Why automation, not people](#why-automation-not-people)
- [Lending market code](#lending-market-code)
- [Reactive Network facts](#reactive-network-facts)
- [Prior art](#prior-art)
- [Our own measurements](#our-own-measurements)

## The Oct 29 theft

| Figure | Source |
|---|---|
| $6.43B stolen from Binance hot wallets across 11 blockchains, Oct 29, 2026, the largest theft on record | [Elliptic](https://www.elliptic.co/insights/binance-largest-hack-in-history/) |
| $2.84B frozen (44%), almost all USDT and USDC; the attacker swaps the rest into ETH and other assets that can't be frozen | [Elliptic](https://www.elliptic.co/insights/binance-largest-hack-in-history/) |
| 20:16:19 UTC: Binance 73 sends 4.7M VIRTUAL on Base to the address later tagged "Exploiter 2" (first unusual transfer) | [OnChain Benchmark timeline](https://onchainbenchmark.com/reports/binance-hack-freeze-race) |
| 20:24:23 UTC: one transaction moves 167,464 ETH, 1.62B USDT and dozens of other tokens out of Binance 14 on Ethereum | [OnChain Benchmark timeline](https://onchainbenchmark.com/reports/binance-hack-freeze-race) |
| 21:01:35 UTC: Tether freezes the attacker's address, 37 minutes in | [OnChain Benchmark timeline](https://onchainbenchmark.com/reports/binance-hack-freeze-race) |
| About 460,000 ETH (over $1B) could not be frozen | [OnChain Benchmark timeline](https://onchainbenchmark.com/reports/binance-hack-freeze-race) |
| 20:58–21:01 UTC: a wallet in the exploiter's cluster supplied 60M USDT on Aave V3 Ethereum Core and borrowed 19,762 WETH, about $44.6M | [Aave governance, "Binance Hot Wallet Exploit: Aave's Response"](https://governance.aave.com/t/binance-hot-wallet-exploit-aaves-response/25954) |
| That borrow came "about 40 minutes before the first freeze at 21:42" | same |
| Guardian multisigs "signed and executed [freezes] between 21:42 and 23:04 UTC. In total, 175 reserves were frozen on Aave V3 across 16 networks and 117 on Aave V4 across four networks" | same |
| The position "is over-collateralised and remains subject to normal liquidation. It does not put Aave suppliers at risk" | same |

**Derived figures** (arithmetic on the rows above):

- 20:24:23 (main drain) → 20:58 (borrow starts) = 34 minutes.
- 20:16:19 (first signal) → 23:04 (last freeze) = 2 h 48 min.

## The Nov 2 incident

| Figure | Source |
|---|---|
| Mercado Bitcoin paused deposits and withdrawals on Nov 2, 2026; Hypernative estimated more than $40M moved out across at least 10 chains | [Yahoo Finance / Unchained](https://finance.yahoo.com/markets/crypto/articles/mercado-bitcoin-halts-withdrawals-over-153238091.html) |
| Hypernative described the outflows as "plain transfers, not a smart contract exploit", landing in fresh addresses | same |
| The exchange has not confirmed the figures | same |

This is the same shape Cordon's drain rule targets: large token transfers from exchange wallets to addresses the exchange doesn't own.

## Why automation, not people

| Figure | Source |
|---|---|
| "In 62% of on-chain exploit or hack cases, at least one minute elapsed between the first detection and the first exploit transaction" | Hypernative, quoted in [shattered.io](https://shattered.io/mercado-bitcoin-halts-withdrawals-hypernative-40-million-10-chains-2026) |
| An automated pause stopped a $1.52M attack on Parallel (May 7, 2026). The pause role was granted "to a Hypernative-controlled address directly rather than routing the pause action through a multisig, which would have introduced approval latency" | [Hypernative](https://www.hypernative.io/insights/blog/how-an-automated-pause-prevented-a-1-52m-exploit-on-parallel) |

The second row is both the strongest precedent and the gap: automated pausing works, but today it means handing a pause role to a company's off-chain key. Cordon hands it to a contract that only acts on a Reactive callback, with every rule on-chain.

## Lending market code

| Fact | Source |
|---|---|
| In `aave-v3-origin` (Aave v3.7), `setReserveFreeze` is guarded by `onlyRiskOrPoolOrEmergencyAdmins`, so the emergency admin role can freeze a reserve | [`PoolConfigurator.sol`](https://github.com/aave-dao/aave-v3-origin/blob/main/src/contracts/protocol/pool/PoolConfigurator.sol) |
| `setReservePause` and `setPoolPause` are `onlyEmergencyOrPoolAdmin`. The gate never calls them | same file |
| `aave-v3-origin` is licensed under the Business Source License 1.1 (Licensor: Aave DAO) | [LICENSE](https://github.com/aave-dao/aave-v3-origin/blob/main/LICENSE) |
| Aave's official Base Sepolia deployment exists (Pool `0x8bAB6d1b75f19e9eD9fCe8b9BD338844fF79aE27`), but its admin roles belong to Aave, so the demo deploys its own copy | [aave-address-book](https://github.com/aave-dao/aave-address-book/blob/main/src/AaveV3BaseSepolia.sol) |

The testnet deployment is non-production use. Cordon's own code is MIT, and the lending code is deployed unmodified under its own licence.

## Reactive Network facts

| Fact | Source |
|---|---|
| Omni: CometBFT, ~1 s blocks, instant finality; system contract at `0x8888…8888`; `react()` guarded by `onlySystem` | [Reactive docs](https://dev.reactive.network/) |
| Subscriptions accept `address(0)` as "any contract" and `REACTIVE_IGNORE` per topic | [Reactive Contracts](https://dev.reactive.network/reactive-contracts) |
| Testnet chains and callback proxies: Base Sepolia `0x476F44b11F5C942c58f4c8E3d0300E5710743585`, Unichain Sepolia `0x775c9B990ADe401060B78D0e98684eEf8d2466C1`; testnets and mainnets can't be mixed | [Origins & Destinations](https://dev.reactive.network/origins-and-destinations) |
| The proxy overwrites the first 160 bits of the callback payload with the requesting reactive contract's address | [Callback Contracts](https://dev.reactive.network/callback-contracts) |
| A reverting callback is still billed and the proxy emits `CallbackFailure` | same |
| `LogRecord` carries `chainId, contractAddress, topic0–3, data, blockNumber, opCode, blockHash, txHash, logIndex`, with no timestamp | [`IReactive.sol`](https://github.com/Reactive-Network/reactive-lib-omni/blob/master/src/interfaces/IReactive.sol) |

## Prior art

| What | How it works | The gap Cordon fills |
|---|---|---|
| Manual guardian freezes (Aave, Oct 29) | Multisig signers freeze reserves network by network | Took 1 h 22 min from first to last freeze (21:42 → 23:04), and started after the borrow |
| Hypernative automated pause | Off-chain detection; pause role granted to a company-controlled address | Trust in a company key; rules not public; paid enterprise product |
| Forta Attack Detector + OpenZeppelin Defender | Forta alert → Defender action calls `pause()` | Off-chain relayer key; Forta's own post describes it as an integration recipe, not a protocol |
| Stablecoin issuer blacklists | Issuer freezes the thief's address | Only covers that issuer's coin, and only after the thief has used it |
| Cross-chain circuit breakers on Reactive (other projects in the same field) | Pause a protocol's own contracts when its own funds or bridge are attacked | The trigger is the protocol's own state, not an outside exchange being drained |

## Our own measurements

Everything Cordon claims about itself comes from these files, and every hash in them can be re-read by anyone.

| Claim | Source |
|---|---|
| 2 s median, 3 s worst from drain to every guarded market frozen (50 drains) | [results/summary.md](../results/summary.md), raw rows in [results/bench.jsonl](../results/bench.jsonl) |
| 0 false freezes out of 50 honest transfers to the exchange's own wallet | same files |
| 100 of 100 thief borrows refused on guarded markets, 50 of 50 paid out on the unguarded one | same files |
| Wildcard subscription, emergency-role freeze, full loop and one-hop follow work live | [experiments/live-checks.md](../experiments/live-checks.md) |
| Every address and its verification | [DEPLOYMENTS.md](DEPLOYMENTS.md) |
| All 405 quoted transactions and deployments exist and succeeded as described | `cd ops && node verify.mjs` (also runs in CI) |

