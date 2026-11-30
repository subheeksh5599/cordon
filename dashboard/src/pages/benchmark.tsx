import { BaseLayout } from "@/components/layouts/base-layout"
import { Section, Empty, Kv } from "@/components/cordon/parts"
import { after } from "@/lib/format"
import bench from "@/data/benchmark.json"

type Dist = { n: number; p50: number; p95: number; max: number; min: number }

export default function BenchmarkPage() {
  const b = bench as any
  return (
    <BaseLayout>
      <div className="grid gap-4 px-4 lg:grid-cols-2 lg:px-6">
        {!b.drains ? (
          <Section className="lg:col-span-2" title="Benchmark not run yet">
            <Empty>
              The benchmark runs drains and honest transfers on the live testnets, then writes every run to <code>results/bench.jsonl</code> and the summary shown here.
              Failures are kept. Nothing is shown until it has actually run.
            </Empty>
          </Section>
        ) : (
          <>
            <Section title="Drain to frozen" hint={`${b.drains.n} drains. From the drain's block timestamp to each freeze's block timestamp.`}>
              <DistTable rows={Object.entries(b.drains.perChain as Record<string, Dist>).map(([k, d]) => [k, d] as [string, Dist]).concat([["All markets frozen", b.drains.allFrozen]])} />
            </Section>
            <Section title="False alarms and races" hint="Honest transfers between the exchange's own wallets are mixed in between drains.">
              <Kv
                rows={[
                  ["Honest large transfers", String(b.honest.n)],
                  ["Freezes caused by them", String(b.honest.falseFreezes)],
                  ["Drains that never froze every market", String(b.drains.missed)],
                  ["Attacker borrows blocked on guarded markets", `${b.races.guardedBlocked} / ${b.races.guardedTried ?? b.races.n * 2}`],
                  ["Attacker borrows that went through on the unguarded market", `${b.races.unguardedWon} / ${b.races.n}`],
                ]}
              />
            </Section>
            <p className="text-xs text-muted-foreground lg:col-span-2">
              Generated from {b.generatedFrom}. Every run, including failures, is in that file. {b.note} The attacker tries its borrow once the freezes
              have landed (or the timeout passes), on all three markets, so each race shows what a borrow meets after Cordon acts.
            </p>
          </>
        )}
      </div>
    </BaseLayout>
  )
}

function DistTable({ rows }: { rows: [string, Dist][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-muted-foreground">
          <tr><th className="py-1 text-left font-normal"></th><th className="text-right font-normal">p50</th><th className="text-right font-normal">p95</th><th className="text-right font-normal">max</th></tr>
        </thead>
        <tbody>
          {rows.map(([k, d]) => (
            <tr key={k} className="border-t">
              <td className="py-2">{k}</td>
              <td className="num text-right">{after(d.p50)}</td>
              <td className="num text-right">{after(d.p95)}</td>
              <td className="num text-right">{after(d.max)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
