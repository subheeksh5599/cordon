# Live checks

Checks the design depended on, each run on the live testnets with its transactions.

## 1. A wildcard-contract subscription delivers token transfers

The watcher subscribes to `Transfer` logs from **any** contract on Base Sepolia whose sender is the hot wallet
(`contract_ = address(0)`, `topic1 = hot wallet`). The first live drill proved it end to end:

| Step | Chain | Transaction |
|---|---|---|
| Hot wallet sends 5,000,000 tUSDT to a fresh address | Base Sepolia | [`0x32f6655b…072055`](https://sepolia.basescan.org/tx/0x32f6655be0d870e989d83651c11c06bd1b294fc970d767685e9ad75666072055) |
| Watcher's `react()` emits `DrainDetected` and requests two freezes | Reactive Lasna | [`0x1bf5e014…5a2576`](https://lasna.reactscan.net/tx/0x1bf5e0143cd9eaf10002765cc34052ab4e41b9d2a52020b74d8d53dc4f5a2576) |
| Gate freezes tUSDT and WETH | Base Sepolia | [`0x1ce0e73b…5b2067`](https://sepolia.basescan.org/tx/0x1ce0e73b9911a22a93c6423d34a41044af0bfbffb5c35af10fb3e3b6555b2067) |
| Gate freezes tUSDT and WETH | Unichain Sepolia | [`0x19c06ca1…228d1f`](https://sepolia.uniscan.xyz/tx/0x19c06ca177c82d7dcd77e92c7717e36500601692cb164da254036aa9db228d1f) |
| Attacker's WETH borrow reverts | Base Sepolia, guarded | [`0xaed3ea72…f60e8e`](https://sepolia.basescan.org/tx/0xaed3ea727d41a24b65030a83c4fe516e5bda67c098a4641830a86d0f2af60e8e) |
| Attacker's WETH borrow reverts | Unichain Sepolia, guarded | [`0xb02e4b4b…952de3`](https://sepolia.uniscan.xyz/tx/0xb02e4b4b2541caa88b47515df789f5b93295e6c277b0b5894d54df7a4b952de3) |
| Attacker's WETH borrow succeeds | Unichain Sepolia, unguarded | [`0xc823d59a…36f0ba`](https://sepolia.uniscan.xyz/tx/0xc823d59a106a7e009caf21a33ff07f3aaddcde2476cc9137e184bccaf036f0ba) |
| Guardian lifts both freezes | Base, Unichain | [`0xfc032698…377686`](https://sepolia.basescan.org/tx/0xfc032698d2293f72786607dcf63be8d22821dc5846d32a0e19f1fe480c377686), [`0xac4d474d…61c7b9`](https://sepolia.uniscan.xyz/tx/0xac4d474daf6862e0fd39385cce83b2ae886be289d103f94c4abe73748161c7b9) |

Delays in that run, from block timestamps: Lasna `react()` −1 s (its clock read a second behind Base), Base frozen +1 s, Unichain frozen +2 s.

Every row in `results/bench.jsonl` repeats this check. `ops/verify.mjs` re-reads each transaction from public RPCs.

## 2. The emergency role is enough to freeze

Both gates hold only `EMERGENCY_ADMIN` on their markets (granted in the deploy broadcast) and every live freeze
succeeded. See `docs/DEPLOYMENTS.md`.

## 3. One-hop follow

After the drains, the drain's receiver was added to the watcher's subscriptions. It then sent 1,000,000 tUSDT to a
fresh address, and the watcher logged the hop:

| Step | Chain | Transaction |
|---|---|---|
| Receiver sends 1,000,000 tUSDT on to `0x57e39cA2fa9D7822b6c9B1f8D204FF0EDbCA02f3` | Base Sepolia | [`0x069f6428…beef9d`](https://sepolia.basescan.org/tx/0x069f6428a66f470592bf1bab0e7a0ba35922c113575b6a83dc5c800d6cbeef9d) |
| Watcher emits `Hop(84532, receiver, 0x57e3…02f3, …)` | Reactive Lasna | [`0x9b0792a0…210280`](https://lasna.reactscan.net/tx/0x9b0792a0070b63f70106da2668978fc3237aa8a4886350116635e3b2e6210280) |

No freeze round followed: a hop is logged, never treated as a new drain.

## 4. Failed-callback retry

Not exercised live. The proxy's `CallbackFailure(address indexed target_, bytes payload_)` event is taken from the
Omni proxy source, and the retry is covered by `test_failedCallback_isRetriedOnceWithDoubleGas`. No live freeze has
failed so far, so the retry path hasn't been needed.
