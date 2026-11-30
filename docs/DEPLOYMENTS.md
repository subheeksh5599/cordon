# Deployments

Live on Reactive Lasna, Base Sepolia and Unichain Sepolia. Raw files are in [`contracts/deployments/`](../contracts/deployments) and every deployment transaction is in [`contracts/broadcast/`](../contracts/broadcast).

| What | Chain | Address | Source |
|---|---|---|---|
| CordonWatcher | Reactive Lasna | [`0x26cBdaE5d9C8ef01B5d91E79f4c86bd403e66F99`](https://lasna.reactscan.net/address/0x26cBdaE5d9C8ef01B5d91E79f4c86bd403e66F99) | [Sourcify](https://repo.sourcify.dev/5318007/0x26cBdaE5d9C8ef01B5d91E79f4c86bd403e66F99) |
| CordonGate (Base market) | Base Sepolia | [`0x6E755700E4CcfB97339C36EAac1F7fFa8Fb11A9e`](https://sepolia.basescan.org/address/0x6E755700E4CcfB97339C36EAac1F7fFa8Fb11A9e) | [Sourcify](https://repo.sourcify.dev/84532/0x6E755700E4CcfB97339C36EAac1F7fFa8Fb11A9e) |
| CordonGate (Unichain market) | Unichain Sepolia | [`0x9141A5c81f146cB3DDF73e53B3006dF57F30A00D`](https://sepolia.uniscan.xyz/address/0x9141A5c81f146cB3DDF73e53B3006dF57F30A00D) | [Sourcify](https://repo.sourcify.dev/1301/0x9141A5c81f146cB3DDF73e53B3006dF57F30A00D) |
| Lending pool, guarded | Base Sepolia | [`0xA2E5719e820919Dae7eA417333da8bA21453ee08`](https://sepolia.basescan.org/address/0xA2E5719e820919Dae7eA417333da8bA21453ee08) |  |
| Lending pool, guarded | Unichain Sepolia | [`0xA2E5719e820919Dae7eA417333da8bA21453ee08`](https://sepolia.uniscan.xyz/address/0xA2E5719e820919Dae7eA417333da8bA21453ee08) |  |
| Lending pool, unguarded (comparison) | Unichain Sepolia | [`0x75c19135807FC77370fC4b9fEF653001c36de568`](https://sepolia.uniscan.xyz/address/0x75c19135807FC77370fC4b9fEF653001c36de568) |  |
| tUSDT (the drained token) | Base Sepolia | [`0x11132288d35D6306D2b6eCE735Ab4DE255586bf5`](https://sepolia.basescan.org/address/0x11132288d35D6306D2b6eCE735Ab4DE255586bf5) |  |
| Demo exchange (anyone can drain, 180 s cooldown) | Base Sepolia | [`0x514860Fb3f8212b9db751C2fFa5BDeBC9ece6E9C`](https://sepolia.basescan.org/address/0x514860Fb3f8212b9db751C2fFa5BDeBC9ece6E9C) | [Sourcify](https://repo.sourcify.dev/84532/0x514860Fb3f8212b9db751C2fFa5BDeBC9ece6E9C) |
| Exchange hot wallet (demo key) | Base Sepolia | [`0x1f06cC372f9bFED003f77C48fe8D906DfFB05518`](https://sepolia.basescan.org/address/0x1f06cC372f9bFED003f77C48fe8D906DfFB05518) |  |
| Exchange cold wallet (allowlisted) | Base Sepolia | [`0xa432f753B3Cfb5e8669d44db12049e97c6DF70Be`](https://sepolia.basescan.org/address/0xa432f753B3Cfb5e8669d44db12049e97c6DF70Be) |  |
| Guardian (lift only) | Base Sepolia | [`0x309Cd188221a6E27605379018959df6D67C7d668`](https://sepolia.basescan.org/address/0x309Cd188221a6E27605379018959df6D67C7d668) |  |

The Cordon contracts and the demo exchange are verified on Sourcify (exact match). The lending pools are the unmodified open-source lending code (v3.7), deployed by `contracts/script/DeployMarket.s.sol`.

## Watcher rules (public state on Lasna)

- Watched hot wallets on Base Sepolia: the demo exchange `0x514860Fb3f8212b9db751C2fFa5BDeBC9ece6E9C` and `0x1f06cC372f9bFED003f77C48fe8D906DfFB05518`
- Allowlisted (the exchange's own wallet): `0xa432f753B3Cfb5e8669d44db12049e97c6DF70Be`
- Drain line: 5,000,000 tUSDT summed over the outflow window (60 s for the benchmark)
- Markets frozen on a drain: the Base Sepolia gate and the Unichain Sepolia gate, 3,000,000 gas each
