# Benchmark summary

Generated from `results/bench.jsonl` (100 runs). Delays run from the drain's block timestamp on Base Sepolia to each
step's block timestamp. Block timestamps are whole seconds and each chain keeps its own clock, so every figure is
accurate to about one second, and the Lasna step can show up to a second *before* the drain.

| Step | Runs | Min | p50 | p95 | Max |
|---|---|---|---|---|---|
| Watcher react() on Lasna | 50 | -1 s | -1 s | 0 s | 0 s |
| Base Sepolia market frozen | 50 | 0 s | 1 s | 2 s | 2 s |
| Unichain Sepolia market frozen | 50 | 2 s | 2 s | 3 s | 3 s |
| Every guarded market frozen | 50 | 2 s | 2 s | 3 s | 3 s |

- Drains that didn't freeze every market within the timeout: **0 of 50**
- Honest transfers to the exchange's own wallet: **50**, detected as drains: **0**, freezes caused: **0**
- Attacker WETH borrows after the freeze on guarded markets: **100 of 100 reverted**
- Attacker WETH borrows on the unguarded market: **50 of 50 went through**
