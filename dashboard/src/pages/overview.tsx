import { Link } from "react-router-dom"
import { ArrowRight } from "lucide-react"
import { BaseLayout } from "@/components/layouts/base-layout"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatCard, Section, Reading, Tag, Empty } from "@/components/cordon/parts"
import { IncidentTimeline } from "@/components/cordon/incident"
import { NotDeployed } from "@/components/cordon/not-deployed"
import { useCordon, deployed, CHAINS } from "@/lib/chain"
import { secs, int } from "@/lib/format"
import bench from "@/data/benchmark.json"

export function MarketsTable() {
  const markets = useCordon((s) => s.markets)
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Market</TableHead>
          <TableHead>Chain</TableHead>
          <TableHead>Cordon</TableHead>
          {["tUSDT", "tUSDC", "WETH"].map((s) => (
            <TableHead key={s} className="text-right">
              {s}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {markets.map((m) => (
          <TableRow key={`${m.chainId}-${m.label}`}>
            <TableCell className="font-medium">{m.label}</TableCell>
            <TableCell>{CHAINS[m.chainId]?.short}</TableCell>
            <TableCell>{m.guarded ? <Tag tone="info">Guarded</Tag> : <Tag>Unguarded</Tag>}</TableCell>
            {["tUSDT", "tUSDC", "WETH"].map((s) => {
              const r = m.reserves?.find((x) => x.symbol === s)
              return (
                <TableCell key={s} className="text-right">
                  {m.error ? <span className="text-xs text-destructive">read failed</span> : !r ? <span className="text-xs text-muted-foreground">Reading…</span> : r.frozen ? <Tag tone="frozen">Frozen</Tag> : <Tag tone="open">Open</Tag>}
                </TableCell>
              )
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export default function OverviewPage() {
  const incidents = useCordon((s) => s.incidents)
  const watcher = useCordon((s) => s.watcher)
  const markets = useCordon((s) => s.markets)
  const err = useCordon((s) => s.errors.watcher)
  if (!deployed()) {
    return (
      <BaseLayout>
        <div className="px-4 lg:px-6">
          <NotDeployed />
        </div>
      </BaseLayout>
    )
  }
  const guarded = markets.filter((m) => m.guarded)
  const frozenNow = guarded.filter((m) => m.reserves?.some((r) => r.frozen)).length
  const last = incidents?.[0]
  const allFrozen = last && last.freezes.length ? Math.max(...last.freezes.map((f) => f.afterOriginMs)) : null
  return (
    <BaseLayout>
      <div className="grid grid-cols-1 gap-4 px-4 *:data-[slot=card]:shadow-xs @xl/main:grid-cols-2 @5xl/main:grid-cols-4 lg:px-6">
        <StatCard label="Guarded markets" value={markets.length ? `${guarded.length}` : null} foot={`${frozenNow} frozen right now`} sub={`${markets.length - guarded.length} unguarded market kept for comparison`} />
        <StatCard label="Drains detected" value={watcher ? int(watcher.incidents) : null} foot="by the watcher on Lasna" sub={watcher ? `outflows summed over ${watcher.window} s` : undefined} />
        <StatCard label="Last drain to every market frozen" value={incidents == null ? null : allFrozen != null ? secs(allFrozen) : "No drain yet"} foot="from block timestamps" sub="origin block to the last freeze block" />
        <StatCard
          label="Benchmark p50, drain to all frozen"
          value={bench.drains ? secs((bench.drains as any).allFrozen.p50) : "Not run yet"}
          foot={bench.drains ? `${(bench.drains as any).n} drains, ${(bench.honest as any)?.n ?? 0} honest transfers` : "runs after deployment"}
          sub={bench.drains ? `${(bench.honest as any)?.falseFreezes ?? 0} false freezes` : undefined}
        />
      </div>
      <div className="grid gap-4 px-4 xl:grid-cols-5 lg:px-6">
        <Section
          className="xl:col-span-3"
          title={last ? `Last incident #${last.id}` : "Last incident"}
          action={
            <Button variant="ghost" size="sm" render={<Link to="/incidents" />} nativeButton={false}>
              All incidents <ArrowRight className="size-4" />
            </Button>
          }
        >
          {incidents == null ? <Reading title={err ? "Couldn't read the chain yet, retrying" : "Reading the watcher's events on Lasna"} detail={err} height={200} /> : last ? <IncidentTimeline incident={last} /> : <Empty>No drain has been detected yet.</Empty>}
        </Section>
        <Section className="xl:col-span-2" title="Markets now" hint="Frozen means no new deposits or borrows of that asset. Repay, withdraw and liquidation stay open.">
          <MarketsTable />
        </Section>
      </div>
    </BaseLayout>
  )
}
