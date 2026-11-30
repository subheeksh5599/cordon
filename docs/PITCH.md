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
2. **Decide.** It triggers when a hot wallet sends more than a set amount of a token, within a short window (60 s on the testnets), to addresses outside the exchange's own wallet list.
3. **Fan out.** One `react()` sends a freeze callback to every protected market on every chain, the attacked chain included.
4. **Freeze narrowly.** Each market's gate freezes the drained token's reserve and the reserves of coins that can't be frozen (WETH and similar). Repay, withdraw and liquidation stay open, and every other reserve keeps working.
5. **Follow one hop.** The receiving address is added to the watch list, so a second hop is caught and logged.
6. **Record.** Each freeze stores the origin chain, transaction and block, so the delay is measured from chain timestamps.
7. **Lift by hand.** Only the guardian can lift a freeze. There's no timer to wait out.

## Why Reactive is load-bearing

Take Reactive away and you need an off-chain indexer watching several chains, plus a bot holding a key with the power to freeze markets. That's the company-key model this project replaces. With Reactive, the watching and the decision happen in one on-chain contract, and the freeze arrives through each chain's callback proxy. The gate trusts nothing else. Omni's ~1 s blocks with instant finality are what make "seconds" possible.

## Demo beats (under 3 minutes)

The recorded demo: [https://youtu.be/17U3jS9WFvU](https://youtu.be/17U3jS9WFvU).

Everything in the video happens on the live site and the dashboard's **Run a drain** page, against the deployed contracts.

1. **0:00** The landing page: the Oct 29 timeline in one screen. The borrow lands 34 minutes after the drain, and the last freeze lands 2 h 48 min after the first sign.
2. **0:25** Run a drain: a demo exchange wallet on Base Sepolia, two guarded markets (Base Sepolia, Unichain Sepolia) and one unguarded market on Unichain Sepolia, all open.
3. **0:35** The honest move: the exchange sends 10M test USDT to its own cold wallet. The watcher ignores it and nothing freezes.
4. **0:55** The drain: 5M test USDT to an address the exchange has never paid. The page follows it across three chains: the drain on Base, `react()` on Lasna, then the freeze on each market, with seconds measured from block timestamps.
5. **1:40** The thief tries to borrow WETH on all three markets. Both guarded markets revert with `ReserveFrozen`. The unguarded one pays out, which is what happened on Oct 29.
6. **2:10** Benchmark page: 50 drains, p50 2 s and p95 3 s to every market frozen, 0 false freezes out of 50 honest transfers, 100 of 100 guarded borrows refused.
7. **2:25** Incidents page: one incident as a timeline, every step linked to its transaction.
8. **2:40** The guardian lifts the freeze from the page. There's no timer a thief could wait out.

## How it meets the judging criteria

| Criterion | What a judge can check |
|---|---|
| Execution | 50 benchmarked live drains, each with a `react()` on Lasna and a freeze callback on both chains. Every hash is in [`results/bench.jsonl`](../results/bench.jsonl), and `node ops/verify.mjs` re-reads all 405 transactions and deployments with no keys |
| Integration | The watcher does all the deciding: one transfer log on Base becomes one `react()` that freezes markets on two chains. The gate obeys nothing but the callback proxy carrying the watcher's address |
| Usefulness | It automates the exact freeze the guardians did by hand on Oct 29, which took 2 h 48 min. Measured here: 2 s at the median |
| Craft | Unmodified lending code, 40 contract tests, a benchmark that keeps every run (failures included), a keyless verify script, CI, and a dashboard where anyone can run the loop |

## Honest limits

- It doesn't stop the theft. It closes one exit.
- The lending market in question says the Oct 29 position didn't put its lenders at risk. The harm Cordon targets is laundering: stolen USDT escaping the issuer's freeze.
- Native coin transfers emit no event, so the watcher sees token drains only.
- On testnets the hot wallets are ours, including the public demo exchange. A real deployment needs a market's governance to grant the emergency role to the gate.

## Day-one checks

| Check | Kills or changes | Status |
|---|---|---|
| A wildcard-contract subscription (`address(0)` plus `topic1 = hotWallet`) delivers logs from two different test tokens on Base Sepolia | If it fails, subscribe per token contract instead | Confirmed live: [experiments/live-checks.md](../experiments/live-checks.md#1-a-wildcard-contract-subscription-delivers-token-transfers) |
| A gate holding only the emergency role can call `setReserveFreeze` on our deployed market | If it fails, the design needs the risk admin role and must say so | Confirmed: `test_gateHoldsOnlyTheEmergencyRole` and every freeze test |
| A deliberately failing callback emits `CallbackFailure`, and Lasna can subscribe to it | If it fails, the retry moves to the incident page as a flag | Confirmed in the proxy source: `CallbackFailure(address indexed target_, bytes payload_)` |
| Repay and withdraw succeed on a frozen reserve | Core claim, so it must pass | Confirmed: `test_frozen_borrowerCanStillRepay`, `test_frozen_lenderCanStillWithdraw` |
