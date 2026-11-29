// Re-read every quoted transaction from public RPCs with no keys: deployments and every benchmark row.
// Prints N/N ok and exits non-zero on any mismatch.
import { readFileSync, existsSync } from "node:fs"
import path from "node:path"
import { createPublicClient, http } from "viem"
import { fileURLToPath } from "node:url"

// Standalone on purpose: no .env, no keys, so anyone (and CI) can run it.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

const RPC = { 5318007: "https://lasna-rpc.rnk.dev/", 84532: "https://sepolia.base.org", 1301: "https://sepolia.unichain.org" }
const c = (id) => createPublicClient({ transport: http(RPC[id], { retryCount: 4 }) })

const checks = []
const file = path.join(ROOT, "results", "bench.jsonl")
if (existsSync(file)) {
  for (const r of readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))) {
    checks.push({ what: `${r.kind} origin`, chainId: r.origin.chainId, tx: r.origin.tx, expect: "success" })
    if (r.react) checks.push({ what: "react()", chainId: r.react.chainId, tx: r.react.tx, expect: "success" })
    for (const f of Object.values(r.freezes ?? {})) checks.push({ what: "freeze", chainId: f.chainId, tx: f.tx, expect: "success" })
    for (const x of r.race ?? []) if (x.tx) checks.push({ what: `race ${x.market}`, chainId: x.chainId, tx: x.tx, expect: x.status })
  }
}
const dep = JSON.parse(readFileSync(path.join(ROOT, "dashboard", "src", "data", "deployments.json"), "utf8"))
const codeChecks = []
if (dep.lasna) codeChecks.push({ chainId: dep.lasna.chainId, address: dep.lasna.watcher, what: "watcher" })
for (const m of dep.markets) {
  codeChecks.push({ chainId: m.chainId, address: m.pool, what: `${m.label} pool` })
  if (m.gate) codeChecks.push({ chainId: m.chainId, address: m.gate, what: `${m.label} gate` })
}

let ok = 0
let bad = 0
for (const k of codeChecks) {
  const code = await c(k.chainId).getCode({ address: k.address })
  if (code && code !== "0x") ok++
  else (bad++, console.log("MISSING CODE", k.what, k.chainId, k.address))
}
for (const k of checks) {
  try {
    const r = await c(k.chainId).getTransactionReceipt({ hash: k.tx })
    if (r.status === k.expect) ok++
    else (bad++, console.log("STATUS MISMATCH", k.what, k.chainId, k.tx, r.status, "!=", k.expect))
  } catch (e) {
    bad++
    console.log("NOT FOUND", k.what, k.chainId, k.tx)
  }
}
console.log(`${ok}/${ok + bad} ok`)
process.exit(bad ? 1 : 0)
