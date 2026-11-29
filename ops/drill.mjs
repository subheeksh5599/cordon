// One benchmark run on the live testnets, appended to results/bench.jsonl. Every time comes from block timestamps.
//   node drill.mjs drain    the hot wallet sends LINE tUSDT to the attacker; wait for every gate to freeze,
//                           then the attacker tries to borrow WETH on every market; the guardian lifts after
//   node drill.mjs honest   the hot wallet sends 2 x LINE to the exchange's own cold wallet; nothing may freeze
import { appendFileSync, mkdirSync } from "node:fs"
import path from "node:path"
import { encodeFunctionData, parseEther, toHex } from "viem"
import { ABI, ACCOUNTS, BASE, UNI, LASNA, LINE, ROOT, pub, wallet, markets, deployments, sleep } from "./lib.mjs"

const M = markets()
const COLD = deployments()["5318007-configured"].coldWallet
const RESULTS = path.join(ROOT, "results")
mkdirSync(RESULTS, { recursive: true })
const TIMEOUT_MS = Number(process.env.DRILL_TIMEOUT_MS ?? 120_000)
const BORROW = parseEther("0.0001")

const blockTs = async (chainId, n) => Number((await pub(chainId).getBlock({ blockNumber: n })).timestamp)
const blockTsMs = async (chainId, n) => {
  // Base Sepolia makes 200 ms blocks but block timestamps are whole seconds; keep seconds and say so.
  return (await blockTs(chainId, n)) * 1000
}

async function findDrain(originTx, fromBlock) {
  const logs = await pub(LASNA.id).getLogs({ address: M.watcher, event: ABI.watcher[3], fromBlock, toBlock: "latest" })
  return logs.find((l) => toHex(l.args.originTxHash, { size: 32 }) === originTx) ?? null
}

async function findCordoned(chainId, gate, originTx, fromBlock) {
  const logs = await pub(chainId).getLogs({ address: gate, event: ABI.gate[3], fromBlock, toBlock: "latest" })
  return logs.find((l) => toHex(l.args.originTxHash, { size: 32 }) === originTx) ?? null
}

/** Send a borrow and record whether the chain accepted it. Reverting borrows are sent with a fixed gas limit so the revert lands on chain. */
async function tryBorrow(chainId, m) {
  const w = wallet(chainId, "attacker")
  const data = encodeFunctionData({ abi: ABI.pool, functionName: "borrow", args: [m.tokens.WETH, BORROW, 2n, 0, ACCOUNTS.attacker.address] })
  const hash = await w.sendTransaction({ to: m.pool, data, gas: 600_000n })
  const r = await pub(chainId).waitForTransactionReceipt({ hash })
  return { market: m.label, chainId, tx: hash, status: r.status }
}

async function lift(chainId, gate, assets) {
  const w = wallet(chainId, "guardian")
  const hash = await w.writeContract({ address: gate, abi: ABI.gate, functionName: "lift", args: [assets] })
  const r = await pub(chainId).waitForTransactionReceipt({ hash })
  return { chainId, tx: hash, status: r.status }
}

async function drain() {
  const lasnaFrom = await pub(LASNA.id).getBlockNumber()
  const baseFrom = await pub(BASE.id).getBlockNumber()
  const uniFrom = await pub(UNI.id).getBlockNumber()
  const w = wallet(BASE.id, "hotwallet")
  const hash = await w.writeContract({ address: M.baseGuarded.tokens.tUSDT, abi: ABI.erc20, functionName: "transfer", args: [ACCOUNTS.attacker.address, LINE] })
  const rc = await pub(BASE.id).waitForTransactionReceipt({ hash })
  const sentAt = Date.now()
  const origin = { chainId: BASE.id, tx: hash, block: Number(rc.blockNumber), ts: await blockTsMs(BASE.id, rc.blockNumber) }

  let react = null
  const freezes = {}
  while (Date.now() - sentAt < TIMEOUT_MS && (!react || !freezes.base || !freezes.uni)) {
    await sleep(1000)
    if (!react) {
      const l = await findDrain(hash, lasnaFrom).catch(() => null)
      if (l) react = { chainId: LASNA.id, tx: l.transactionHash, block: Number(l.blockNumber), ts: await blockTsMs(LASNA.id, l.blockNumber), incident: Number(l.args.incidentId) }
    }
    if (!freezes.base) {
      const l = await findCordoned(BASE.id, M.baseGuarded.gate, hash, baseFrom).catch(() => null)
      if (l) freezes.base = { chainId: BASE.id, tx: l.transactionHash, block: Number(l.blockNumber), ts: await blockTsMs(BASE.id, l.blockNumber), frozen: l.args.frozen }
    }
    if (!freezes.uni) {
      const l = await findCordoned(UNI.id, M.uniGuarded.gate, hash, uniFrom).catch(() => null)
      if (l) freezes.uni = { chainId: UNI.id, tx: l.transactionHash, block: Number(l.blockNumber), ts: await blockTsMs(UNI.id, l.blockNumber), frozen: l.args.frozen }
    }
  }

  // The race, after the freezes (or the timeout): the attacker tries to take WETH out of every market.
  const race = []
  for (const [c, m] of [[BASE.id, M.baseGuarded], [UNI.id, M.uniGuarded], [UNI.id, M.uniUnguarded]]) {
    try {
      race.push(await tryBorrow(c, m))
    } catch (e) {
      race.push({ market: m.label, chainId: c, error: e.shortMessage ?? String(e) })
    }
  }

  // Hand back what the attacker borrowed on the unguarded market, so its WETH liquidity lasts the whole benchmark.
  const won = race.find((x) => x.market === M.uniUnguarded.label && x.status === "success")
  if (won) {
    const w = wallet(UNI.id, "attacker")
    const ap = await w.writeContract({ address: M.uniUnguarded.tokens.WETH, abi: ABI.weth, functionName: "approve", args: [M.uniUnguarded.pool, 2n ** 255n] })
    await pub(UNI.id).waitForTransactionReceipt({ hash: ap })
    const rp = await w.writeContract({ address: M.uniUnguarded.pool, abi: ABI.pool, functionName: "repay", args: [M.uniUnguarded.tokens.WETH, BORROW, 2n, ACCOUNTS.attacker.address] })
    await pub(UNI.id).waitForTransactionReceipt({ hash: rp })
    won.repaid = rp
  }

  // Reset for the next run: the guardian lifts what was frozen.
  const lifts = []
  if (freezes.base?.frozen?.length) lifts.push(await lift(BASE.id, M.baseGuarded.gate, freezes.base.frozen))
  if (freezes.uni?.frozen?.length) lifts.push(await lift(UNI.id, M.uniGuarded.gate, freezes.uni.frozen))

  const row = {
    kind: "drain",
    at: new Date().toISOString(),
    amount: LINE.toString(),
    origin,
    react,
    freezes,
    delays: {
      react: react ? react.ts - origin.ts : null,
      base: freezes.base ? freezes.base.ts - origin.ts : null,
      uni: freezes.uni ? freezes.uni.ts - origin.ts : null,
      allFrozen: freezes.base && freezes.uni ? Math.max(freezes.base.ts, freezes.uni.ts) - origin.ts : null,
    },
    race,
    lifts,
    complete: !!(react && freezes.base && freezes.uni),
  }
  return row
}

async function honest() {
  const lasnaFrom = await pub(LASNA.id).getBlockNumber()
  const baseFrom = await pub(BASE.id).getBlockNumber()
  const uniFrom = await pub(UNI.id).getBlockNumber()
  const w = wallet(BASE.id, "hotwallet")
  const hash = await w.writeContract({ address: M.baseGuarded.tokens.tUSDT, abi: ABI.erc20, functionName: "transfer", args: [COLD, LINE * 2n] })
  const rc = await pub(BASE.id).waitForTransactionReceipt({ hash })
  await sleep(Number(process.env.HONEST_WAIT_MS ?? 30_000))
  const drainLog = await findDrain(hash, lasnaFrom)
  const fb = await findCordoned(BASE.id, M.baseGuarded.gate, hash, baseFrom)
  const fu = await findCordoned(UNI.id, M.uniGuarded.gate, hash, uniFrom)
  return {
    kind: "honest",
    at: new Date().toISOString(),
    amount: (LINE * 2n).toString(),
    origin: { chainId: BASE.id, tx: hash, block: Number(rc.blockNumber), ts: await blockTsMs(BASE.id, rc.blockNumber) },
    detected: !!drainLog,
    froze: !!(fb || fu),
  }
}

export async function runOne(kind) {
  const row = kind === "honest" ? await honest() : await drain()
  appendFileSync(path.join(RESULTS, "bench.jsonl"), JSON.stringify(row) + "\n")
  return row
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const kind = process.argv[2] ?? "drain"
  const row = await runOne(kind)
  console.log(JSON.stringify(row, null, 2))
}
