# Cordon: the pitch

## In one sentence

When an exchange's wallet starts getting drained, Cordon freezes new deposits and borrows on lending markets on every chain within seconds, so thieves can't turn stolen stablecoins into ETH nobody can freeze.

## The problem

Stablecoins can be frozen by their issuer. ETH can't. So after a drain, the race is between the issuer's freeze and the thief's swap into ETH. A lending market is the quickest swap: deposit stolen USDT as collateral, borrow ETH, never repay.

On Oct 29, 2026, the largest theft on record ($6.43B from exchange hot wallets on 11 chains) played out exactly like that. 34 minutes after the main drain, a wallet in the attacker's group deposited 60M USDT on the largest lending market and borrowed $44.6M of ETH. The market's guardians then froze 175 reserves on 16 networks by hand, through multisigs. The first freeze came 40 minutes after the borrow, and the last came 2 h 48 min after the first sign of the drain. Four days later, a second exchange lost over $40M in plain transfers across at least 10 chains. Every figure is sourced in [EVIDENCE.md](EVIDENCE.md).

## Why it can't be done well today

- A lending market on one chain can't see a transfer on another chain.
- Guardians work through multisigs, one network at a time. It took 1 h 22 min to get from the first freeze to the last.
- Automated pausing exists, but as a paid service that holds the pause role in a company-controlled key, with private rules.

## How Cordon works

1. **Watch.** One reactive contract on Lasna follows the token transfers of a list of exchange hot wallets on several chains.
2. **Decide.** It triggers when a hot wallet sends more than a set amount of a token, within ten minutes, to addresses outside the exchange's own wallet list.
3. **Fan out.** One `react()` sends a freeze callback to every protected market on every chain, the attacked chain included.
4. **Freeze narrowly.** Each market's gate freezes the drained token's reserve and the reserves of coins that can't be frozen (WETH and similar). Repay, withdraw and liquidation stay open, and every other reserve keeps working.
5. **Follow one hop.** The receiving address is added to the watch list, so a second hop is caught and logged.
6. **Record.** Each freeze stores the origin chain, transaction and block, so the delay is measured from chain timestamps.
7. **Lift by hand.** Only the guardian can lift a freeze. There's no timer to wait out.

## Why Reactive is load-bearing

Take Reactive away and you need an off-chain indexer watching several chains, plus a bot holding a key with the power to freeze markets. That's the company-key model this project replaces. With Reactive, the watching and the decision happen in one on-chain contract, and the freeze arrives through each chain's callback proxy. The gate trusts nothing else. Omni's ~1 s blocks with instant finality are what make "seconds" possible.

## Demo beats (under 3 minutes)

1. **0:00** The Oct 29 timeline in one screen: drain, borrow 34 minutes later, last freeze 2 h 48 min after the first sign.
2. **0:20** Setup: an exchange hot wallet on Base Sepolia, guarded markets on Base Sepolia and Unichain Sepolia, and one unguarded market on Unichain Sepolia.
3. **0:35** Honest move: the exchange sends 50M test USDT to its own cold wallet. Nothing freezes.
4. **0:55** The drain: 5M test USDT to a fresh address. The watcher reacts on Lasna, and both guarded markets freeze. The screen shows the four transactions and the measured seconds.
5. **1:25** The race: the attacker deposits USDT and tries to borrow WETH. It reverts on both guarded markets and succeeds on the unguarded one.
6. **1:50** Still open: a borrower repays and a lender withdraws on the frozen market, and both work.
7. **2:10** One hop: the thief forwards to a second wallet, and the incident page shows the path.
8. **2:25** Benchmark table: p50, p95, false alarms out of the honest transfers, and races won.
9. **2:45** The guardian lifts the freeze in one transaction.

## Scoring against the judging criteria

| Criterion (1–5) | Score | Why |
|---|---|---|
| Execution | 5 | Origin transfer → Lasna `react()` → freeze callbacks on two chains, all on-chain and benchmarked |
| Integration | 5 | One log on one chain fans out to markets on several chains; the gate only obeys the reactive contract |
| Usefulness | 4 | Tied to the largest theft on record and a nearly three-hour manual freeze; the benefit is a narrow, real one |
| Craft | 5 | Unmodified lending code, a published benchmark including failures, a keyless verify script and a clear incident page |

## Honest limits

- It doesn't stop the theft. It closes one exit.
- The lending market in question says the Oct 29 position didn't put its lenders at risk. The harm Cordon targets is laundering: stolen USDT escaping the issuer's freeze.
- Native coin transfers emit no event, so the watcher sees token drains only.
- On testnets the hot wallet is ours. A real deployment needs a market's governance to grant the emergency role to the gate.

## Day-one checks

| Check | Kills or changes | Status |
|---|---|---|
| A wildcard-contract subscription (`address(0)` plus `topic1 = hotWallet`) delivers logs from two different test tokens on Base Sepolia | If it fails, subscribe per token contract instead | Confirmed live: [experiments/live-checks.md](../experiments/live-checks.md#1-a-wildcard-contract-subscription-delivers-token-transfers) |
| A gate holding only the emergency role can call `setReserveFreeze` on our deployed market | If it fails, the design needs the risk admin role and must say so | Confirmed: `test_gateHoldsOnlyTheEmergencyRole` and every freeze test |
| A deliberately failing callback emits `CallbackFailure`, and Lasna can subscribe to it | If it fails, the retry moves to the incident page as a flag | Confirmed in the proxy source: `CallbackFailure(address indexed target_, bytes payload_)` |
| Repay and withdraw succeed on a frozen reserve | Core claim, so it must pass | Confirmed: `test_frozen_borrowerCanStillRepay`, `test_frozen_lenderCanStillWithdraw` |
