// Turn results/bench.jsonl into the dashboard's benchmark file and results/summary.md. Every run counts, failures too.
import { readFileSync, writeFileSync, existsSync } from "node:fs"
import path from "node:path"
import { ROOT } from "./lib.mjs"

const file = path.join(ROOT, "results", "bench.jsonl")
if (!existsSync(file)) throw new Error("results/bench.jsonl is missing: run node bench.mjs first")
const rows = readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l))
const drains = rows.filter((r) => r.kind === "drain")
const honest = rows.filter((r) => r.kind === "honest")

const q = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b)
  if (!s.length) return null
  return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]
}
const dist = (xs) => ({ n: xs.length, min: Math.min(...xs), p50: q(xs, 0.5), p95: q(xs, 0.95), max: Math.max(...xs) })
const vals = (k) => drains.map((r) => r.delays[k]).filter((x) => x != null)

const raceOf = (label) => drains.flatMap((r) => r.race.filter((x) => x.market === label))
const blocked = (label) => raceOf(label).filter((x) => x.status === "reverted").length

const out = {
  runs: rows.length,
  generatedFrom: "results/bench.jsonl",
  drains: {
    n: drains.length,
    missed: drains.filter((r) => !r.complete).length,
    perChain: { "Lasna react()": dist(vals("react")), "Base Sepolia frozen": dist(vals("base")), "Unichain Sepolia frozen": dist(vals("uni")) },
    allFrozen: dist(vals("allFrozen")),
  },
  honest: { n: honest.length, detected: honest.filter((r) => r.detected).length, falseFreezes: honest.filter((r) => r.froze).length },
  races: {
    n: drains.length,
    guardedBlocked: blocked("base-guarded") + blocked("uni-guarded"),
    guardedTried: raceOf("base-guarded").length + raceOf("uni-guarded").length,
    unguardedWon: raceOf("uni-unguarded").filter((x) => x.status === "success").length,
  },
  note: "Block timestamps are whole seconds and each chain keeps its own clock, so each delay is accurate to about one second; a react() can even show a timestamp before the drain's.",
}
writeFileSync(path.join(ROOT, "dashboard", "src", "data", "benchmark.json"), JSON.stringify(out, null, 2) + "\n")

const s = (ms) => (ms == null ? "n/a" : `${(ms / 1000).toFixed(0)} s`)
const line = (k, d) => `| ${k} | ${d.n} | ${s(d.min)} | ${s(d.p50)} | ${s(d.p95)} | ${s(d.max)} |`
const md = `# Benchmark summary

Generated from \`results/bench.jsonl\` (${rows.length} runs). Delays run from the drain's block timestamp on Base Sepolia to each
step's block timestamp. Block timestamps are whole seconds and each chain keeps its own clock, so every figure is
accurate to about one second, and the Lasna step can show up to a second *before* the drain.

| Step | Runs | Min | p50 | p95 | Max |
|---|---|---|---|---|---|
${line("Watcher react() on Lasna", out.drains.perChain["Lasna react()"])}
${line("Base Sepolia market frozen", out.drains.perChain["Base Sepolia frozen"])}
${line("Unichain Sepolia market frozen", out.drains.perChain["Unichain Sepolia frozen"])}
${line("Every guarded market frozen", out.drains.allFrozen)}

- Drains that didn't freeze every market within the timeout: **${out.drains.missed} of ${out.drains.n}**
- Honest transfers to the exchange's own wallet: **${out.honest.n}**, detected as drains: **${out.honest.detected}**, freezes caused: **${out.honest.falseFreezes}**
- Attacker WETH borrows after the freeze on guarded markets: **${out.races.guardedBlocked} of ${out.races.guardedTried} reverted**
- Attacker WETH borrows on the unguarded market: **${out.races.unguardedWon} of ${out.races.n} went through**
`
writeFileSync(path.join(ROOT, "results", "summary.md"), md)
console.log(md)
