# Build plan

Each step lists what ships and what "done" means. A step is done only when its acceptance line is true on a live testnet or in the test runner, with the evidence committed.

| # | Ships | Accepted when |
|---|---|---|
| 1 | Foundry repo with `reactive-lib-omni` and the lending code as dependencies | `forge build` passes on a clean clone |
| 2 | `CordonGate` plus unit tests | Tests cover: proxy-only, watcher-only, freeze sets the flags, lift is guardian-only, retry is idempotent, no path to pause |
| 3 | `CordonWatcher` plus unit tests | Tests cover: allowlisted transfer ignored, single big transfer triggers, split transfers trigger through the window, unknown token ignored, latch gives one round per incident, one-hop subscription added |
| 4 | Fork test against the real lending code | On a local deployment, a frozen reserve rejects supply and borrow while repay, withdraw and liquidation succeed |
| 5 | Day-one checks from [PITCH.md](PITCH.md#day-one-checks) run live | Each check has a script and its real output committed under `experiments/` |
| 6 | Lending markets deployed: Base Sepolia (guarded), Unichain Sepolia (guarded and unguarded) | Addresses in `deployments/testnet.json`, contracts verified, reserves seeded with test USDT, USDC and WETH |
| 7 | Watcher on Lasna, gates on both chains, roles granted | One drain gives a `react()` on Lasna and a `Cordoned` event on both chains; hashes in `deployments/receipts.md` |
| 8 | Replay script for the Oct 29 sequence at scale | `script/replay.sh` runs drain → attacker supply → attacker borrow, and shows the revert on guarded markets and success on the unguarded one |
| 9 | Benchmark: at least 50 drains plus at least 50 honest transfers, interleaved | Raw JSON lines plus a generated summary committed; p50, p95, max, false alarms and race wins reported, failures included |
| 10 | Keyless verify script | `script/verify-receipts.sh` re-reads every quoted tx from public RPCs and prints `N/N ok` |
| 11 | Incident page | Shows each incident as a timeline from chain data: drain, `react()`, each freeze, attacker attempt, lift; plus gate balances |
| 12 | README moves to "live" | Every Live status row has a link; validation script passes; humanizer pass |
| 13 | Demo video under 3 minutes | Follows the beats in [PITCH.md](PITCH.md#demo-beats-under-3-minutes); every number on screen comes from the benchmark files |

## Keys

Four separate testnet keys, never reused across roles: deployer, guardian, exchange hot wallet, attacker. Kept in `.env`, which is gitignored.
