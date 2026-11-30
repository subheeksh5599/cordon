# Cordon design

> Design stage. Everything here is the spec the build follows. Items marked **day-one check** must be confirmed on a live testnet before the code depends on them.

## Contents

- [Chains and roles](#chains-and-roles)
- [Contracts](#contracts)
- [The drain rule](#the-drain-rule)
- [Freeze scope](#freeze-scope)
- [Following the money one hop](#following-the-money-one-hop)
- [Callback failure and retry](#callback-failure-and-retry)
- [Lifting a freeze](#lifting-a-freeze)
- [Threat model](#threat-model)
- [Benchmark](#benchmark)
- [Traps to design around](#traps-to-design-around)

## Chains and roles

| Chain | Chain ID | Role | Callback proxy |
|---|---|---|---|
| Reactive Lasna | 5318007 | runs `CordonWatcher` | `0x8888888888888888888888888888888888888888` (system contract) |
| Base Sepolia | 84532 | origin (hot wallet) and destination (market) | `0x476F44b11F5C942c58f4c8E3d0300E5710743585` |
| Unichain Sepolia | 1301 | origin (hot wallet) and destination (market) | `0x775c9B990ADe401060B78D0e98684eEf8d2466C1` |

Proxy addresses are from the network's own docs, linked in [EVIDENCE.md](EVIDENCE.md#reactive-network-facts). Both chains act as origin and destination, so the demo covers the case where the drain and the borrow happen on the same chain, which is what happened on Oct 29.

## Contracts

### `CordonWatcher` (Lasna)

- Inherits `AbstractReactive` from the Omni library. `react()` is `onlySystem`.
- **Subscriptions:** for each watched `(chainId, hotWallet)`, one subscription to `Transfer(address,address,uint256)` with `contract_ = address(0)` (any token), `topic1 = hotWallet` (sender), others `REACTIVE_IGNORE`. Wildcard contract with a fixed topic is a documented subscription shape.
- **State:**
  - `allow[chainId][addr]`: the exchange's own wallets.
  - `limit[chainId][token]`: outflow line per token, in token units.
  - `window[chainId][hotWallet][token]`: running sum plus window start, keyed on Lasna `block.timestamp`.
  - `markets[]`: `(chainId, gate)` pairs to freeze.
  - `exitAssets[chainId][]`: unfreezable coins to freeze on each market (WETH and similar).
  - `incidentOpen[chainId][token]`: a latch so one drain gives one freeze round.
- **Output:** for each market, `SYSTEM.requestCallbackV_1_0({chainId, recipient: gate, gasLimit, payload: abi.encodeCall(CordonGate.cordon, (address(0), originChainId, originTx, originBlock, drainedToken))})`. The first argument is overwritten by the callback proxy with the watcher's address, which is how the gate authenticates it (confirmed in the Omni callback docs, see [EVIDENCE.md](EVIDENCE.md#reactive-network-facts)).
- **Events:** `DrainDetected(chainId, hotWallet, token, receiver, amount, windowSum, originTx)`, `FollowAdded(chainId, addr)`, `FreezeRequested(chainId, gate, originTx)`.

### `CordonGate` (one per market, on each destination chain)

- Holds **only** `EMERGENCY_ADMIN` on the market's access control. In the lending code used here (v3.7), `setReserveFreeze` is callable by `onlyRiskOrPoolOrEmergencyAdmins`, so the emergency role is enough ([source](EVIDENCE.md#lending-market-code)).
- `cordon(address rvmSender, uint256 originChainId, bytes32 originTx, uint256 originBlock, address drainedToken)`:
  - `require(msg.sender == callbackProxy)` and `require(rvmSender == watcher)`.
  - Maps `drainedToken` from the origin chain to the local reserve (a guardian-set map). Calls `setReserveFreeze(localToken, true)`, then the same for each configured exit asset.
  - Emits `Cordoned(originChainId, originTx, originBlock, assets, block.timestamp)`.
  - Idempotent: freezing a frozen reserve is a no-op, so a retry never reverts the whole callback.
- `lift(address[] assets)`: `onlyGuardian`, calls `setReserveFreeze(asset, false)`, emits `Lifted`.
- No other external function touches the market. The emergency role could also pause the pool, but the gate exposes no path to it.

### Lending market

The unmodified open-source lending protocol (v3.7), deployed by us on both testnets with test USDT, test USDC and WETH reserves. Two markets on Unichain Sepolia (one guarded, one not) and one guarded market on Base Sepolia.

### `DemoExchange` (Base Sepolia, demo only)

A stand-in exchange hot wallet holding tUSDT that anyone can call, so the loop can be run from the dashboard by
whoever is watching. `drain(to)` sends 5,000,000 tUSDT to any address outside the exchange (a theft) and
`rebalance()` sends 10,000,000 to the exchange's allowlisted cold wallet (normal business). One shared 180 s
cooldown keeps the public from burning the watcher's funds. The watcher watches it exactly as it watches any hot
wallet: by its outgoing `Transfer` logs. Nothing in Cordon knows it is a demo.

## The drain rule

A transfer counts toward the window when **all** hold:

1. `from` is a watched hot wallet on that chain.
2. `to` is not in `allow[chainId]`.
3. The token has a configured `limit`. Unknown tokens are ignored, because junk tokens can emit any `Transfer` log.

Trigger when the window sum for `(chainId, hotWallet, token)` reaches `limit[chainId][token]` within `WINDOW` seconds (default 600; the testnet deploy uses 60 so benchmark runs don't overlap). A single transfer at or above the limit triggers at once.

Why amounts and not "% of balance": a reactive contract only sees logs and can't read the hot wallet's balance on the origin chain. A balance estimate built from events would drift. Fixed per-token lines are simple, public and checkable.

## Freeze scope

| Freeze | Why |
|---|---|
| The drained token's reserve, if the market lists it | No new deposits of stolen coins as collateral |
| Each exit asset's reserve (WETH and others nobody can freeze) | No new borrows of the coin thieves exit into |

Freezing a reserve blocks new supply and borrow of that asset. Repay, withdraw and liquidation keep working (tested against the lending code). The lending code also sets the frozen asset's LTV to zero, so positions using it as collateral can't borrow more until the freeze is lifted. A reserve that's already frozen can't be frozen again (the call reverts), so the gate checks the flag first. Every other reserve stays fully open.

## Following the money one hop

When a drain triggers, the watcher subscribes to `Transfer` logs where `topic1 = receiver` on the same chain. If that receiver forwards the tokens to another fresh address, the watcher emits `DrainDetected` again with `hop = 1`. It does not follow further hops, which keeps the subscription count small and predictable. The incident page shows the path.

## Callback failure and retry

If a freeze callback fails on a destination chain (out of gas, gate misconfigured), the watcher must know. Per the Omni docs, a reverting callback still gets billed and the proxy emits `CallbackFailure`. The watcher subscribes to `CallbackFailure` on each destination proxy, matches it to the open incident, and re-requests once with a higher gas limit. The event is `CallbackFailure(address indexed target_, bytes payload_)` in the Omni proxy source, so the watcher subscribes with `topic1 = gate` and re-sends the logged payload. The incident page also reads each gate's `Cordoned` events and flags any market that never froze.

Each gate is billed by its proxy for every callback, so every gate is funded with testnet ETH before a run, and its balance is shown on the incident page.

## Lifting a freeze

A freeze stays until the guardian calls `lift`. There is no expiry timer, because a timer is something an attacker can wait out. The cost of a false alarm is that new deposits and borrows of a few assets are blocked until a human looks, which is exactly what guardians did by hand on Oct 29 for nearly three hours.

## Threat model

| Threat | Answer |
|---|---|
| Spoofed callback to the gate | Gate checks `msg.sender == callbackProxy` and the injected sender `== watcher` |
| Junk token emitting fake `Transfer` logs from the hot wallet | Only tokens with a configured `limit` count |
| Attacker splits the drain into small transfers | Window sum over `WINDOW` seconds |
| Attacker sends to an allowlisted exchange wallet first | That wallet is itself watched. A drain out of it triggers too |
| Griefing: someone tricks Cordon into freezing markets | Only real outflows from the watched wallets count, and only an exchange (or its attacker) can send those |
| Watcher runs out of REACT | Funding is checked before each demo run. `coverDebt()` is exposed so anyone can refill it |
| Gate key compromise | The gate has no key. The guardian can only lift freezes and edit config, never trigger one |
| Shared keys in the demo | Deployer, guardian, exchange wallet and attacker are four separate keys |

## Benchmark

- **Runs:** at least 50 drain runs, with at least 50 honest large transfers between allowlisted wallets mixed in between. All runs are published, failures included.
- **Each drain run:** the exchange wallet drains to a fresh address. A scripted attacker immediately tries supply plus borrow on the guarded and the unguarded market on the same chain.
- **Measured from chain data only:** origin block timestamp, the Lasna `react()` block timestamp, each gate's `Cordoned` block timestamp, and the attacker's transaction status.
- **Reported:** p50, p95 and max time to frozen per chain and for "all chains frozen"; false freezes out of the honest transfers; race wins per market.
- **Output files:** raw runs as JSON lines and a summary table generated from them, both committed.

## Traps to design around

- **No timestamp in the log record.** The record a reactive contract receives carries the origin block number, not its timestamp. Windows use Lasna `block.timestamp`, and latency is computed off-chain from each chain's block timestamps.
- **Base Sepolia blocks every 200 ms.** Any timer on Base uses timestamps, never block counts.
- **Native coin moves emit no log.** Covered in the README's Limitations. The demo drains tokens.
- **Testnet and mainnet can't mix.** Lasna only pairs with testnets, so the watcher can't watch real exchange wallets during the demo.
