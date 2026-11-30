<div align="center">

# CORDON

### When an exchange wallet starts getting drained, Cordon closes the lending escape route on every chain, in seconds.

**[Demo video](https://youtu.be/17U3jS9WFvU)** · **[Live site](https://impressive-narwhal-635.convex.site)** · **[Dashboard](https://impressive-narwhal-635.convex.site/app/)** · **[Run a drain](https://impressive-narwhal-635.convex.site/app/#/drill)**

[![Stage](https://img.shields.io/badge/status-live%20on%20Lasna%20%C2%B7%20Base%20Sepolia%20%C2%B7%20Unichain%20Sepolia-16a34a)](#live-status)
[![CI](https://github.com/subheeksh5599/cordon/actions/workflows/ci.yml/badge.svg)](https://github.com/subheeksh5599/cordon/actions/workflows/ci.yml)
[![Tests](https://img.shields.io/badge/forge%20tests-40%20passing-16a34a)](#attack--test)
[![Contracts](https://img.shields.io/badge/contracts-Solidity%200.8.29-363636?logo=solidity)](docs/DESIGN.md)
[![Network](https://img.shields.io/badge/reactive-Lasna%20%C2%B7%20Base%20Sepolia%20%C2%B7%20Unichain%20Sepolia-6b4fbb)](docs/DESIGN.md#chains-and-roles)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

[![Pitch](https://img.shields.io/badge/read-the%20pitch-black)](docs/PITCH.md)
[![Design](https://img.shields.io/badge/read-the%20design-black)](docs/DESIGN.md)
[![Evidence](https://img.shields.io/badge/check-every%20figure-black)](docs/EVIDENCE.md)
[![Build plan](https://img.shields.io/badge/see-build%20plan-black)](docs/BUILD.md)

</div>

> **Status: live on Reactive Lasna, Base Sepolia and Unichain Sepolia. Every address is in [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md), every run is in [`results/bench.jsonl`](results/bench.jsonl), and `node ops/verify.mjs` re-reads every quoted transaction with no keys.**

Thieves who drain an exchange have a problem: most stolen dollars are stablecoins, and stablecoin issuers can freeze them. So the first thing a thief does is swap them into something nobody can freeze. A lending market is the fastest way to do that. Deposit the stolen stablecoins, borrow ETH, walk away. Cordon watches exchange hot wallets on every chain, spots a drain in about a second, and freezes new deposits and borrows on lending markets everywhere before the thief can get there. Repay, withdraw and liquidation stay open.

```
DRAIN SEEN  →  ONE REACTION  →  EVERY CHAIN FROZEN      (seconds, not hours)
```

## Demo video

[![Cordon demo: a drain on Base Sepolia freezes lending markets on Base and Unichain in about 2 seconds](site/static/images/6R8aNZPKF0dsZXvptpAfjjpWzk.png)](https://youtu.be/17U3jS9WFvU)

**[Watch on YouTube](https://youtu.be/17U3jS9WFvU)** (2:35). A drain on Base Sepolia, the watcher reacting on Lasna, both guarded markets freezing, the thief's borrow refused, then every incident, market and rule read live from the chains.

## Live status

| Surface | Status | The evidence |
|---|---|---|
| Contracts and tests | Built | `forge test`: 40 passing, 17 of them against the unmodified lending code; CI runs them on every push |
| Watcher on Lasna | Live, verified | [`0x26cB…6F99`](https://lasna.reactscan.net/address/0x26cBdaE5d9C8ef01B5d91E79f4c86bd403e66F99), Sourcify exact match |
| Gates on Base Sepolia and Unichain Sepolia | Live, verified | [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md), Sourcify exact match |
| Lending markets (2 guarded, 1 unguarded) | Live | unmodified open-source lending code, [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md) |
| Full loop: drain → `react()` → freezes on both chains → attacker's borrow reverts | Live | [experiments/live-checks.md](experiments/live-checks.md) |
| One-hop follow | Live | [experiments/live-checks.md](experiments/live-checks.md#3-one-hop-follow) |
| Benchmark: 50 drains, 50 honest transfers | Done | [results/summary.md](results/summary.md): every market frozen p50 2 s, p95 3 s; 0 false freezes; 100/100 guarded borrows reverted |
| Run a drain from the dashboard | Live | [Demo exchange](https://sepolia.basescan.org/address/0x514860Fb3f8212b9db751C2fFa5BDeBC9ece6E9C) anyone can drain; the **Run a drain** page follows the drain, the watcher and both freezes from chain logs, then tries the thief's borrow |
| Landing and dashboard | Live at [impressive-narwhal-635.convex.site](https://impressive-narwhal-635.convex.site), reads the chains directly | [`site/`](site), [`dashboard/`](dashboard) |
| Demo video | Up | [https://youtu.be/17U3jS9WFvU](https://youtu.be/17U3jS9WFvU), 2:35 |

## The 20-second pitch

On Oct 29, 2026, $6.43B was drained from an exchange's hot wallets across 11 chains, the largest theft on record. 34 minutes after the main drain, a wallet in the attacker's group deposited 60M stolen USDT into the largest lending market and borrowed $44.6M of ETH. The market's guardians froze 175 markets on 16 networks, by hand, through multisigs. The last freeze landed 2 h 48 min after the first sign. Cordon does that same freeze, automatically, on every chain, in seconds. It applies the same reserve freeze the guardians applied, holds no key that can move money, and only blocks new deposits and borrows.

## Table of contents

- [Demo video](#demo-video)
- [Live status](#live-status)
- [The 20-second pitch](#the-20-second-pitch)
- [Without Reactive, there is no Cordon](#without-reactive-there-is-no-cordon)
- [What Cordon is NOT](#what-cordon-is-not)
- [The problem I set out to solve](#the-problem-i-set-out-to-solve)
- [What I'm building](#what-im-building)
- [Architecture](#architecture)
- [The freeze loop, step by step](#the-freeze-loop-step-by-step)
- [Where the guarantee is enforced](#where-the-guarantee-is-enforced)
- [Benchmark results](#benchmark-results)
- [Who can do what](#who-can-do-what)
- [Attack → test](#attack--test)
- [Run it](#run-it)
- [Repository layout](#repository-layout)
- [Limitations](#limitations)
- [Documentation](#documentation)
- [Build plan](#build-plan)
- [License](#license)

## Without Reactive, there is no Cordon

Take Reactive Network out and nothing of Cordon is left. Every part of the idea depends on it:

| What Cordon needs | Why only Reactive gives it | What you'd have without it |
|---|---|---|
| See a transfer on one chain and act on markets on other chains | A contract on Base can't read Unichain, and a lending market can't see an exchange wallet anywhere. Reactive subscriptions deliver another chain's logs into a contract | Nothing on chain can see the drain. Someone has to run an indexer |
| Decide on chain, with rules anyone can read | The drain rule, the allowlist and the lines live in `CordonWatcher` on Lasna as public state | The rules live on a company's server, private |
| Freeze with no key that someone holds | Freezes arrive through each chain's callback proxy, and the gate accepts nothing else | A bot with a private key that can freeze markets, which is the paid company-key model that exists today |
| Every chain in seconds | One `react()` fans out to every market. Lasna's ~1 s blocks with instant finality make it 2 s at the median | Multisig signers working one network at a time: 2 h 48 min on Oct 29 |

The gates next to the markets only know how to say yes to the watcher. All the watching, deciding and reaching across chains is Reactive's job. Remove it and Cordon is a reserve freeze that nobody calls, which is exactly where the markets were on Oct 29 until people woke up.

## What Cordon is NOT

- **Not a theft stopper.** Cordon can't stop a hot wallet from being drained. It closes one exit the thief uses afterwards: turning freezable stablecoins into unfreezable ETH through a lending market.
- **Not a market-wide pause.** It never pauses repay, withdraw or liquidation. Borrowers can still save their positions, and lenders can still leave.
- **Not a company bot with a hot key.** Automated pausing exists today as a paid service: the protocol hands its pause role to an address the security company controls. Cordon hands it to a contract that only accepts calls from the Reactive Network, running rules anyone can read on-chain.
- **Not new as an idea.** Freezing lending markets during an incident is standard practice, and was done by hand on Oct 29. The new part is doing it from a signal on another chain, with no human and no off-chain key in the loop.

## The problem I set out to solve

On Oct 29, 2026 ([sources](docs/EVIDENCE.md#the-oct-29-theft)):

| Time (UTC) | What happened |
|---|---|
| 20:16:19 | First unusual transfer out of an exchange hot wallet, on Base |
| 20:24:23 | One transaction moves 167,464 ETH and 1.62B USDT out of a hot wallet on Ethereum |
| 20:58–21:01 | A wallet in the attacker's group supplies 60M USDT on the largest lending market and borrows 19,762 WETH (~$44.6M) |
| 21:01:35 | The USDT issuer freezes the attacker's main address, 37 minutes in |
| 21:42–23:04 | The lending market's guardians freeze 175 reserves on 16 networks, by hand |

The borrow landed **40 minutes before the first freeze**. Four days later a second exchange lost over $40M in plain transfers to fresh addresses across at least 10 chains ([source](docs/EVIDENCE.md#the-nov-2-incident)). So Oct 29 wasn't a one-off.

The lending market's own report says the attacker's position never put its lenders at risk, and I repeat that here. The harm is different: once stolen USDT becomes borrowed ETH, it's out of reach of the issuer's freeze.

## What I'm building

1. **A watcher on Lasna** that follows the token transfers of a list of exchange hot wallets on several chains at once.
2. **A drain rule:** fire when a watched wallet sends more than a set amount, within a short window, to addresses that aren't on the exchange's own list of wallets. Exchanges move large sums every day, but almost always between their own wallets.
3. **One reaction, many callbacks:** a single `react()` sends a freeze to every protected market on every chain, the attacked chain included.
4. **A narrow freeze:** each market freezes only the drained token's reserve (no new deposits of the stolen coin) and the reserves of coins nobody can freeze, like WETH (no new borrows of the exit coin). It's the same kind of reserve freeze the guardians applied by hand, done through the market's own `setReserveFreeze`, from a contract that holds only the emergency role.
5. **Following the money one hop:** when a drain lands on a fresh address, the watcher subscribes to that address too. A second hop to another wallet is caught and logged.
6. **Latency from chain data:** every freeze records the origin chain, the origin transaction hash and the origin block, so delay is computed from block timestamps, not from a stopwatch.
7. **A guardian lift:** a freeze stays until a guardian lifts it in one transaction. There is no timer an attacker could wait out.

## Architecture

```mermaid
flowchart TB
  subgraph Origin["Origin chains: exchange hot wallets"]
    direction LR
    HW1["Hot wallet, Base Sepolia<br/>ERC-20 Transfer logs"]
    HW2["Hot wallet, Unichain Sepolia<br/>ERC-20 Transfer logs"]
  end
  subgraph Reactive["Reactive Lasna"]
    direction LR
    W["CordonWatcher.sol<br/>drain rule, one-hop follow,<br/>fan-out callbacks"]
  end
  subgraph Dest["Destination chains: lending markets"]
    direction LR
    G1["CordonGate.sol, Base Sepolia<br/>emergency role only"]
    M1["Lending market, Base Sepolia<br/>setReserveFreeze"]
    G2["CordonGate.sol, Unichain Sepolia<br/>emergency role only"]
    M2["Lending market, Unichain Sepolia<br/>setReserveFreeze"]
  end
  HW1 -- "Transfer log" --> W
  HW2 -- "Transfer log" --> W
  W -- "callback via proxy" --> G1
  W -- "callback via proxy" --> G2
  G1 --> M1
  G2 --> M2
```

Transfer logs cross from the origin chains into Lasna through Reactive's subscriptions. Freeze callbacks cross back through each chain's callback proxy, and the gate rejects anything that isn't the proxy carrying the watcher's own address. Full spec in [docs/DESIGN.md](docs/DESIGN.md).

## The freeze loop, step by step

1. A watched hot wallet sends 5M test USDT to a fresh address on Base Sepolia.
2. Reactive delivers the `Transfer` log to `CordonWatcher` on Lasna.
3. The watcher adds the amount to that wallet's outflow window. It crosses the line, and the receiver isn't on the allowlist.
4. In the same `react()` the watcher requests one callback per protected market, plus a subscription to the receiver's own transfers.
5. Each `CordonGate` checks the proxy and the watcher address, then calls `setReserveFreeze` on the drained token and on each exit coin.
6. Each gate emits `Cordoned(originChainId, originTxHash, originBlock, assets)`.
7. The attacker's deposit and borrow now revert. Repay, withdraw and liquidation still work.

## Where the guarantee is enforced

| Guarantee | Where | Test |
|---|---|---|
| Only the watcher, through the callback proxy, can freeze | `CordonGate` | `test_onlyTheCallbackProxy`, `test_onlyTheWatcherThroughTheProxy` |
| The gate holds the emergency role and nothing more | `CordonGate` + the market's access control | `test_gateHoldsOnlyTheEmergencyRole` |
| A freeze blocks new deposits of the drained token and new borrows of the exit coin | lending market (unmodified) | `test_guarded_attackerCanNotSupplyTheDrainedToken`, `test_guarded_noOneCanBorrowTheExitAsset` |
| Every other reserve stays open | `CordonGate` | `test_freezesExactlyTheConfiguredReserves` |
| Repay, withdraw and liquidation keep working while frozen | lending market (unmodified) | `test_frozen_borrowerCanStillRepay`, `test_frozen_lenderCanStillWithdraw`, `test_frozen_liquidationStillWorks` |
| Transfers between allowlisted exchange wallets never trigger | `CordonWatcher` | `test_transferToAllowlistedExchangeWallet_neverTriggers`, `testFuzz_allowlisted_neverFires` |
| One drain triggers one freeze round per market, never a callback storm | `CordonWatcher` | `test_oneFreezeRoundPerWindow_noCallbackStorm` |
| A freeze is lifted only by the guardian | `CordonGate` | `test_onlyGuardianLifts_andMarketReopens`, `test_guardianCanNotFreeze` |
| The whole loop, watcher to market | both | `test_endToEnd_drainOnOriginFreezesTheMarket` |

## Benchmark results

50 drains and 50 honest transfers on the live testnets, interleaved, every run kept ([`results/bench.jsonl`](results/bench.jsonl), summary in [results/summary.md](results/summary.md)). Delays run from the drain's block timestamp on Base Sepolia to each step's block timestamp.

| Step | Runs | Min | p50 | p95 | Max |
|---|---|---|---|---|---|
| Watcher `react()` on Lasna | 50 | −1 s | −1 s | 0 s | 0 s |
| Base Sepolia market frozen | 50 | 0 s | 1 s | 2 s | 2 s |
| Unichain Sepolia market frozen | 50 | 2 s | 2 s | 3 s | 3 s |
| **Every guarded market frozen** | 50 | 2 s | **2 s** | **3 s** | 3 s |

- Drains that failed to freeze every market: **0 of 50**
- Honest 10M transfers to the exchange's own wallet: **50**, detected as drains: **0**, freezes caused: **0**
- The thief's WETH borrow after the freeze: **100 of 100 reverted** on the guarded markets, **50 of 50 went through** on the unguarded one
- `node ops/verify.mjs` re-reads every quoted transaction and contract deployment from public RPCs with no keys: **405/405 ok**

Block timestamps are whole seconds and each chain keeps its own clock, so every figure is accurate to about a second. When the Lasna step reads −1 s, Lasna stamped its block a second "before" Base's. In each run the thief's borrow is sent once the freezes have landed, so the race rows show what a borrow meets after Cordon acts.

### Method

- **Time to frozen:** origin block timestamp to destination block timestamp, per chain, p50/p95/max over every run, failures included.
- **False alarms:** honest large transfers between the exchange's own wallets run between drains.
- **Race outcome:** after each drain, a scripted thief sends a real WETH borrow to both guarded markets and the unguarded one. The guardian then lifts the freezes so the next run starts open.

## Who can do what

| Role | Can | Cannot |
|---|---|---|
| Watcher (Lasna contract) | request freeze callbacks, add one-hop subscriptions | move funds, lift a freeze |
| Gate (one per market) | freeze reserves it was configured for | move funds, pause repay, withdraw or liquidation, change rates |
| Guardian | lift a freeze, edit allowlist and thresholds | trigger a freeze |
| Anyone | read every rule, threshold and incident on-chain | change anything |

## Attack → test

| Abuse | The answer | Test |
|---|---|---|
| A random caller calls the gate's freeze | rejected: sender isn't the callback proxy | `test_onlyTheCallbackProxy` |
| A fake reactive contract sends a callback | rejected: the proxy's injected sender isn't the watcher | `test_onlyTheWatcherThroughTheProxy` |
| An exchange rebalances 50M between its own wallets | no trigger: the receiver is allowlisted | `test_transferToAllowlistedExchangeWallet_neverTriggers` |
| Junk token emits a fake Transfer from the hot wallet | ignored: only tokens with a configured line count | `test_unknownToken_isIgnored` |
| An attacker drains in many small transfers | caught: the rule sums outflows over a window | `test_splitDrain_isSummedOverTheWindow`, `testFuzz_belowLine_neverFires` |
| An attacker waits out the freeze | no timer exists; only the guardian lifts it | `test_frozenStaysFrozenOverTime` |
| A freeze callback fails on one chain | the watcher sees `CallbackFailure` and retries once with double gas | `test_failedCallback_isRetriedOnceWithDoubleGas` |
| The thief hops funds to a second fresh wallet | the one-hop follow catches it and logs it | `test_drainReceiver_isFollowed_andItsNextHopIsLogged` |

## Run it

```bash
# contracts and tests (needs Foundry)
cd contracts && forge test

# deploy everything to the testnets from the keys in .env, then seed balances and sync the dashboard
ops/deploy.sh

# run the drill from the dashboard with this machine's keys (Run a drain page), no wallet needed
cd ops && node console.mjs

# one drain or one honest transfer on the live testnets, then a benchmark of N drains with honest traffic mixed in
cd ops && node drill.mjs drain && node bench.mjs 50 1 && node summarize.mjs

# re-read every quoted transaction from public RPCs, no keys needed
cd ops && node verify.mjs

# landing at / and dashboard at /app/
npm run build && python3 -m http.server -d dist 8812

# publish the same build on Convex static hosting (needs `npx convex login` once)
cd hosting && npm install && npm run deploy
```

## Repository layout

| Path | What's in it |
|---|---|
| `contracts/src/CordonWatcher.sol` | The reactive contract on Lasna: drain rule, fan-out, one-hop follow, retry |
| `contracts/src/CordonGate.sol` | The callback contract next to each market: freeze, lift, nothing else |
| `contracts/src/DemoExchange.sol` | A testnet hot wallet anyone can drain or rebalance, so the loop runs from the dashboard |
| `contracts/test/` | Watcher unit and fuzz tests, and gate tests against the unmodified lending code |
| `contracts/script/` | Market, gate and watcher deployment scripts |
| `ops/` | Deploy orchestration, seeding, drills, benchmark, summary and keyless verify |
| `dashboard/` | The console at `/app/`, reading Lasna, Base Sepolia and Unichain Sepolia straight from the browser |
| `site/` | The landing page at `/` |
| `hosting/` | Convex static hosting for the built site, with `/app` mapped to the dashboard |
| `scripts/assets/` | Generators for every piece of landing artwork that carries the product |

## Limitations

- **Native coin transfers emit no event.** Reactive reads logs, so a plain ETH send out of a hot wallet is invisible to the watcher. Token transfers are visible. On Oct 29 the same transaction that moved 167k ETH also moved 1.62B USDT, which emits logs.
- **The list of exchange wallets is public data that someone has to keep current.** Addresses come from public explorer labels and the exchange's own proof-of-reserves lists.
- **A freeze also zeroes the frozen asset's LTV.** That's how the lending code freezes a reserve, and it's what the guardians did on Oct 29. Existing borrowers keep their positions and can repay, but can't borrow more against that asset until the freeze is lifted.
- **Testnet markets, not the real one.** The demo runs the unmodified open-source lending code on testnets, with the gate given the emergency role. The real market would have to grant that role through its own governance.
- **The hot wallets in the demo are ours.** A key-held wallet (the benchmark) and the public demo exchange (the dashboard) stand in for an exchange's hot wallets. The watcher treats them exactly as it would a real one.
- **The demo exchange is public.** Anyone can drain it once every 180 s, and each drain spends the watcher's lREACT and the gates' gas. That's the price of a demo anyone can run. A real deployment would watch only real exchange wallets.
- **The failed-callback retry hasn't fired live.** No freeze callback failed in any live run, so the retry path is covered by `test_failedCallback_isRetriedOnceWithDoubleGas` only.
- **The demo watch window is 60 s.** The contract default is 600 s. The testnet deploy uses 60 s so benchmark runs don't spill into each other.

## Documentation

| File | What's in it |
|---|---|
| [docs/PITCH.md](docs/PITCH.md) | The full pitch: problem, mechanism, demo beats, scoring against the judging criteria |
| [docs/DESIGN.md](docs/DESIGN.md) | Contracts, drain rule, freeze scope, roles, threat model, benchmark method |
| [docs/EVIDENCE.md](docs/EVIDENCE.md) | Every figure with its source link, plus prior art |
| [docs/BUILD.md](docs/BUILD.md) | Build order with acceptance criteria and what's done |
| [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md) | Every deployed address, with explorer and Sourcify links |
| [experiments/live-checks.md](experiments/live-checks.md) | The first live runs: wildcard subscription, emergency role, full loop, one-hop follow |
| [results/summary.md](results/summary.md) | The benchmark summary, generated from [`results/bench.jsonl`](results/bench.jsonl) |

## Build plan

The full list is in [docs/BUILD.md](docs/BUILD.md). Everything on it is done and live, including the demo video.

## License

MIT, see [LICENSE](LICENSE). The lending market code this project deploys on testnets keeps its own licence (see [docs/EVIDENCE.md](docs/EVIDENCE.md#lending-market-code)).
