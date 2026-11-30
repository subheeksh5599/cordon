// Write dashboard/src/data/deployments.json from contracts/deployments/*.json.
// Start blocks come from the chain itself (binary search for the block where each contract's code appears).
import { writeFileSync } from "node:fs"
import path from "node:path"
import { ROOT, deployments, pub, LASNA, BASE, UNI, ACCOUNTS } from "./lib.mjs"

async function createdAt(chainId, address) {
  const c = pub(chainId)
  let hi = await c.getBlockNumber()
  let lo = 0n
  if (!(await c.getCode({ address, blockNumber: hi }))) throw new Error(`${address} has no code on ${chainId}`)
  while (lo < hi) {
    const mid = (lo + hi) / 2n
    const code = await c.getCode({ address, blockNumber: mid }).catch(() => undefined)
    if (code && code !== "0x") hi = mid
    else lo = mid + 1n
  }
  return Number(lo)
}

const d = deployments()
const w = d["5318007-watcher"]
const cfg = d["5318007-configured"]
const out = { lasna: null, origin: null, demo: null, markets: [] }
if (w) out.lasna = { chainId: LASNA.id, watcher: w.watcher, owner: w.owner, fromBlock: await createdAt(LASNA.id, w.watcher) }
if (cfg) out.origin = { chainId: cfg.originChainId, hotWallet: cfg.hotWallet, coldWallet: cfg.coldWallet, token: cfg.token, symbol: cfg.symbol, decimals: cfg.decimals, line: cfg.line }

const demo = d["84532-demo-exchange"]
if (demo) out.demo = { chainId: demo.chainId, exchange: demo.exchange, cooldown: demo.cooldown, drainAmount: String(demo.drainAmount), attacker: ACCOUNTS.attacker.address, fromBlock: await createdAt(demo.chainId, demo.exchange) }

const gates = { [BASE.id]: d["84532-gate"], [UNI.id]: d["1301-gate"] }
for (const key of ["84532-base-guarded", "1301-uni-guarded", "1301-uni-unguarded"]) {
  const m = d[key]
  if (!m) continue
  const g = m.label.endsWith("-guarded") && !m.label.endsWith("unguarded") ? gates[m.chainId] : null
  out.markets.push({
    label: m.label,
    chainId: m.chainId,
    guarded: !!g,
    pool: m.pool,
    configurator: m.poolConfigurator,
    ...(g ? { gate: g.gate, guardian: g.guardian } : {}),
    fromBlock: await createdAt(m.chainId, g ? g.gate : m.pool),
    tokens: m.tokens,
  })
}
const file = path.join(ROOT, "dashboard", "src", "data", "deployments.json")
writeFileSync(file, JSON.stringify(out, null, 2) + "\n")
console.log("sync: wrote", path.relative(ROOT, file), `(${out.markets.length} markets, watcher ${out.lasna ? "yes" : "no"})`)
