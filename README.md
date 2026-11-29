<div align="center">

# CORDON

### When an exchange wallet starts getting drained, Cordon closes the lending escape route on every chain, in seconds.

[![Stage](https://img.shields.io/badge/stage-design%20%E2%80%94%20not%20deployed-orange)](#live-status)
[![Contracts](https://img.shields.io/badge/contracts-Solidity%200.8.29-363636?logo=solidity)](docs/DESIGN.md)
[![Network](https://img.shields.io/badge/reactive-Lasna%20%C2%B7%20Base%20Sepolia%20%C2%B7%20Unichain%20Sepolia-6b4fbb)](docs/DESIGN.md#chains-and-roles)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

[![Pitch](https://img.shields.io/badge/read-the%20pitch-black)](docs/PITCH.md)
[![Design](https://img.shields.io/badge/read-the%20design-black)](docs/DESIGN.md)
[![Evidence](https://img.shields.io/badge/check-every%20figure-black)](docs/EVIDENCE.md)
[![Build plan](https://img.shields.io/badge/see-build%20plan-black)](docs/BUILD.md)

</div>

> **Status: design stage. No contract is deployed yet. Every address, hash and latency figure in this repo will come from a real testnet run, and nothing below is claimed as live until the Live status table says so.**

Thieves who drain an exchange have a problem: most stolen dollars are stablecoins, and stablecoin issuers can freeze them. So the first thing a thief does is swap them into something nobody can freeze. A lending market is the fastest way to do that. Deposit the stolen stablecoins, borrow ETH, walk away. Cordon watches exchange hot wallets on every chain, spots a drain in about a second, and freezes new deposits and borrows on lending markets everywhere before the thief can get there. Repay, withdraw and liquidation stay open.

```
DRAIN SEEN  →  ONE REACTION  →  EVERY CHAIN FROZEN      (seconds, not hours)
```

## Live status

| Surface | Status | The evidence |
|---|---|---|
| Watcher contract (Lasna) | Not deployed | nothing yet |
| Freeze callbacks (Base Sepolia, Unichain Sepolia) | Not deployed | nothing yet |
| Lending markets on both testnets | Not deployed | nothing yet |
| Benchmark (drains plus honest transfers) | Not run | nothing yet |
| Incident page | Not built | nothing yet |
| Demo video | Not recorded | nothing yet |

## The 20-second pitch

On Oct 29, 2026, $6.43B was drained from an exchange's hot wallets across 11 chains, the largest theft on record. 34 minutes after the main drain, a wallet in the attacker's group deposited 60M stolen USDT into the largest lending market and borrowed $44.6M of ETH. The market's guardians froze 175 markets on 16 networks, by hand, through multisigs. The last freeze landed 2 h 48 min after the first sign. Cordon does that same freeze, automatically, on every chain, in about two seconds. It applies the same reserve freeze the guardians applied, holds no key that can move money, and only blocks new deposits and borrows.

## Table of contents

- [Live status](#live-status)
- [The 20-second pitch](#the-20-second-pitch)
- [What Cordon is NOT](#what-cordon-is-not)
- [The problem I set out to solve](#the-problem-i-set-out-to-solve)
- [What I'm building](#what-im-building)
- [Architecture](#architecture)
- [The freeze loop, step by step](#the-freeze-loop-step-by-step)
- [Where the guarantee is enforced](#where-the-guarantee-is-enforced)
- [What the benchmark measures](#what-the-benchmark-measures)
- [Who can do what](#who-can-do-what)
- [Attack → test](#attack--test)
- [Limitations](#limitations)
- [Documentation](#documentation)
- [Build plan](#build-plan)
- [License](#license)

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

The borrow landed **40 minutes before the first freeze**. Four days later a second exchange lost over $40M in plain transfers to fresh addresses across at least 10 chains ([source](docs/EVIDENCE.md#the-nov-2-incident)). This is a pattern, not a one-off.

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
| Only the watcher, through the callback proxy, can freeze | `CordonGate` | planned |
| The gate can freeze, and can do nothing else | `CordonGate` (holds only the emergency role) | planned |
| Transfers between allowlisted exchange wallets never trigger | `CordonWatcher` | planned |
| Repay, withdraw and liquidation keep working while frozen | lending market (unmodified) | planned |
| One drain triggers one freeze per market, never a callback storm | `CordonWatcher` (per-incident latch) | planned |
| A freeze is lifted only by the guardian | `CordonGate` | planned |

## What the benchmark measures

- **Time to frozen:** origin block timestamp to destination block timestamp, per chain. Reported as p50, p95 and max over every run, failures included.
- **False alarms:** honest large transfers between the exchange's own wallets run in between drains. The target is zero freezes from them, and every result is published.
- **Race outcome:** in each drain run, a scripted attacker tries to deposit and borrow on both a guarded and an unguarded market. The table records who won each race.

Method and run size: [docs/DESIGN.md#benchmark](docs/DESIGN.md#benchmark).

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
| A random caller calls the gate's freeze | rejected: sender isn't the callback proxy | planned |
| A fake reactive contract sends a callback | rejected: the proxy's reported sender isn't the watcher | planned |
| An exchange rebalances 50M between its own wallets | no trigger: the receiver is allowlisted | planned |
| An attacker drains in many small transfers | caught: the rule sums outflows over a window | planned |
| An attacker waits out the freeze | no timer exists; only the guardian lifts it | planned |
| A freeze callback fails on one chain | the watcher sees the failure and retries | planned |
| The thief hops funds to a second fresh wallet | the one-hop subscription catches it and logs it | planned |

## Limitations

- **Native coin transfers emit no event.** Reactive reads logs, so a plain ETH send out of a hot wallet is invisible to the watcher. Token transfers are visible. On Oct 29 the same transaction that moved 167k ETH also moved 1.62B USDT, which emits logs.
- **The list of exchange wallets is public data that someone has to keep current.** Addresses come from public explorer labels and the exchange's own proof-of-reserves lists.
- **Testnet markets, not the real one.** The demo runs the unmodified open-source lending code on testnets, with the gate given the emergency role. The real market would have to grant that role through its own governance.
- **The hot wallet in the demo is ours.** It stands in for an exchange wallet. The amounts and timing replay the Oct 29 sequence at scale.

## Documentation

| File | What's in it |
|---|---|
| [docs/PITCH.md](docs/PITCH.md) | The full pitch: problem, mechanism, demo beats, scoring against the judging criteria |
| [docs/DESIGN.md](docs/DESIGN.md) | Contracts, drain rule, freeze scope, roles, threat model, benchmark method |
| [docs/EVIDENCE.md](docs/EVIDENCE.md) | Every figure with its source link, plus prior art |
| [docs/BUILD.md](docs/BUILD.md) | Build order with acceptance criteria |

## Build plan

The full list is in [docs/BUILD.md](docs/BUILD.md). In short: contracts and tests, deploy the lending markets, wire the watcher, replay the Oct 29 sequence, benchmark, incident page, video.

## License

MIT, see [LICENSE](LICENSE). The lending market code this project deploys on testnets keeps its own licence (see [docs/EVIDENCE.md](docs/EVIDENCE.md#lending-market-code)).
