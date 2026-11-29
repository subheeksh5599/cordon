// Seed the testnet stage after deployment. Idempotent: each step checks state first.
//  - gas for the hot wallet, attacker and guardian on the chains they act on
//  - tUSDT for the exchange hot wallet on Base (what gets drained)
//  - lenders: the deployer wraps ETH and supplies WETH and tUSDC to every market, so there's something to borrow
//  - the attacker's collateral posted on each market before any incident (tUSDC on Base, tUSDT on Unichain,
//    minted to it as a stand-in for funds it already holds there)
//  - a 60 s outflow window on the watcher, so benchmark runs don't wait ten minutes between drains
import { parseEther, maxUint256 } from "viem"
import { ABI, ACCOUNTS, BASE, UNI, LASNA, pub, wallet, markets } from "./lib.mjs"

const M = markets()
const A = ACCOUNTS
const log = (...a) => console.log("setup:", ...a)

async function send(chainId, who, req) {
  const w = wallet(chainId, who)
  const hash = await w.writeContract(req)
  const r = await pub(chainId).waitForTransactionReceipt({ hash })
  if (r.status !== "success") throw new Error(`${req.functionName} reverted on ${chainId}: ${hash}`)
  return hash
}

async function topUp(chainId, who, min) {
  const bal = await pub(chainId).getBalance({ address: A[who].address })
  if (bal >= min) return
  const hash = await wallet(chainId, "deployer").sendTransaction({ to: A[who].address, value: min - bal })
  await pub(chainId).waitForTransactionReceipt({ hash })
  log(`gas -> ${who} on ${chainId}`)
}

async function mintTo(chainId, token, to, amount) {
  const bal = await pub(chainId).readContract({ address: token, abi: ABI.erc20, functionName: "balanceOf", args: [to] })
  if (bal >= amount) return
  await send(chainId, "deployer", { address: token, abi: ABI.erc20, functionName: "mint", args: [to, amount - bal] })
  log(`minted ${amount - bal} to ${to.slice(0, 8)} on ${chainId}`)
}

async function seedLender(chainId, m, weth) {
  const pool = m.pool
  const wbal = await pub(chainId).readContract({ address: m.tokens.WETH, abi: ABI.weth, functionName: "balanceOf", args: [A.deployer.address] })
  if (wbal < weth) {
    const hash = await wallet(chainId, "deployer").writeContract({ address: m.tokens.WETH, abi: ABI.weth, functionName: "deposit", value: weth - wbal })
    await pub(chainId).waitForTransactionReceipt({ hash })
  }
  await send(chainId, "deployer", { address: m.tokens.WETH, abi: ABI.weth, functionName: "approve", args: [pool, maxUint256] })
  await send(chainId, "deployer", { address: pool, abi: ABI.pool, functionName: "supply", args: [m.tokens.WETH, weth, A.deployer.address, 0] })
  await mintTo(chainId, m.tokens.tUSDC, A.deployer.address, 1_000_000n * 10n ** 6n)
  await send(chainId, "deployer", { address: m.tokens.tUSDC, abi: ABI.erc20, functionName: "approve", args: [pool, maxUint256] })
  await send(chainId, "deployer", { address: pool, abi: ABI.pool, functionName: "supply", args: [m.tokens.tUSDC, 1_000_000n * 10n ** 6n, A.deployer.address, 0] })
  log(`lender seeded ${m.label}`)
}

async function attackerCollateral(chainId, m, token, amount) {
  // Mint unconditionally: two markets share these tokens, and a public RPC can serve the balance from before the
  // previous market's supply landed.
  await send(chainId, "deployer", { address: token, abi: ABI.erc20, functionName: "mint", args: [A.attacker.address, amount] })
  await send(chainId, "attacker", { address: token, abi: ABI.erc20, functionName: "approve", args: [m.pool, maxUint256] })
  await send(chainId, "attacker", { address: m.pool, abi: ABI.pool, functionName: "supply", args: [token, amount, A.attacker.address, 0] })
  log(`attacker collateral on ${m.label}`)
}

const flag = (k) => process.argv.includes(k)

// Gas on these testnets costs a few millionths of an ETH per transaction; these cover hundreds of runs.
const GAS = parseEther(process.env.ROLE_GAS ?? "0.0005")
await topUp(BASE.id, "hotwallet", GAS)
await topUp(BASE.id, "attacker", GAS)
await topUp(UNI.id, "attacker", GAS)
await topUp(BASE.id, "guardian", GAS)
await topUp(UNI.id, "guardian", GAS)

await mintTo(BASE.id, M.baseGuarded.tokens.tUSDT, A.hotwallet.address, 2_000_000_000n * 10n ** 6n)

if (!flag("--skip-liquidity")) {
  const weth = parseEther(process.env.SEED_WETH ?? "0.0005")
  // --from=<label> resumes a partly finished seeding at that market's step.
  const steps = [
    ["lender:base-guarded", () => seedLender(BASE.id, M.baseGuarded, weth)],
    ["lender:uni-guarded", () => seedLender(UNI.id, M.uniGuarded, weth)],
    ["lender:uni-unguarded", () => seedLender(UNI.id, M.uniUnguarded, weth)],
    ["attacker:base-guarded", () => attackerCollateral(BASE.id, M.baseGuarded, M.baseGuarded.tokens.tUSDC, 100_000n * 10n ** 6n)],
    ["attacker:uni-guarded", () => attackerCollateral(UNI.id, M.uniGuarded, M.uniGuarded.tokens.tUSDT, 100_000n * 10n ** 6n)],
    ["attacker:uni-unguarded", () => attackerCollateral(UNI.id, M.uniUnguarded, M.uniUnguarded.tokens.tUSDT, 100_000n * 10n ** 6n)],
  ]
  const from = process.argv.find((a) => a.startsWith("--from="))?.slice(7)
  let on = !from
  for (const [k, f] of steps) {
    if (k === from) on = true
    if (on) await f()
  }
}

const win = await pub(LASNA.id).readContract({ address: M.watcher, abi: ABI.watcher, functionName: "window" })
const want = BigInt(process.env.WINDOW ?? 60)
if (win !== want) {
  await send(LASNA.id, "deployer", { address: M.watcher, abi: ABI.watcher, functionName: "setWindow", args: [want] })
  log(`watcher window ${win} -> ${want} s`)
}
log("done")
