// Interleave honest transfers and drains on the live testnets. Usage: node bench.mjs <drains> [honest per drain]
import { runOne } from "./drill.mjs"
import { sleep, pub, LASNA, markets, ABI } from "./lib.mjs"

const n = Number(process.argv[2] ?? 10)
const perDrain = Number(process.argv[3] ?? 1)
const M = markets()
const win = Number(await pub(LASNA.id).readContract({ address: M.watcher, abi: ABI.watcher, functionName: "window" }))

for (let i = 0; i < n; i++) {
  for (let h = 0; h < perDrain; h++) {
    const r = await runOne("honest")
    console.log(`honest ${i + 1}.${h + 1}: detected=${r.detected} froze=${r.froze}`)
  }
  const started = Date.now()
  const r = await runOne("drain")
  const d = r.delays
  console.log(`drain ${i + 1}/${n}: react ${d.react}ms base ${d.base}ms uni ${d.uni}ms all ${d.allFrozen}ms race ${r.race.map((x) => `${x.market}:${x.status ?? "err"}`).join(" ")}`)
  // One freeze round per watcher window: wait it out before the next drain.
  const wait = win * 1000 + 3000 - (Date.now() - started)
  if (wait > 0) await sleep(wait)
}
