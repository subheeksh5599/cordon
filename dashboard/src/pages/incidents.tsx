import { BaseLayout } from "@/components/layouts/base-layout"
import { Section, Reading, Empty, TxLink, AddrLink, Tag } from "@/components/cordon/parts"
import { IncidentTimeline } from "@/components/cordon/incident"
import { NotDeployed } from "@/components/cordon/not-deployed"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useCordon, deployed, CHAINS, symbolOf } from "@/lib/chain"
import { units, when } from "@/lib/format"

export default function IncidentsPage() {
  const incidents = useCordon((s) => s.incidents)
  const hops = useCordon((s) => s.hops)
  const lifts = useCordon((s) => s.lifts)
  if (!deployed()) return <BaseLayout><div className="px-4 lg:px-6"><NotDeployed /></div></BaseLayout>
  return (
    <BaseLayout>
      <div className="grid gap-4 px-4 lg:px-6">
        {incidents == null ? (
          <Reading title="Reading the watcher's events on Lasna" />
        ) : incidents.length === 0 ? (
          <Empty>No drain has been detected yet.</Empty>
        ) : (
          incidents.map((i) => (
            <Section key={i.id} title={`Incident #${i.id}`} action={<Tag tone={i.freezes.length >= i.requested.length ? "frozen" : "muted"}>{i.freezes.length}/{i.requested.length} markets frozen</Tag>}>
              <IncidentTimeline incident={i} />
            </Section>
          ))
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Where the money went next" hint="The watcher follows each drain's receiver one hop and logs where it sends the tokens.">
            {hops.length === 0 ? (
              <Empty>No onward transfer seen yet.</Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Chain</TableHead><TableHead>From</TableHead><TableHead>To</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Tx</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {hops.map((h, k) => (
                    <TableRow key={k}>
                      <TableCell>{CHAINS[h.chainId]?.short}</TableCell>
                      <TableCell><AddrLink chainId={h.chainId} address={h.from} /></TableCell>
                      <TableCell><AddrLink chainId={h.chainId} address={h.to} /></TableCell>
                      <TableCell className="num text-right">{units(h.amount)}</TableCell>
                      <TableCell><TxLink chainId={h.chainId} hash={h.tx} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Section>
          <Section title="Lifted by the guardian" hint="A freeze ends only when the guardian lifts it. There is no timer.">
            {lifts.length === 0 ? (
              <Empty>No freeze has been lifted yet.</Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Chain</TableHead><TableHead>Assets</TableHead><TableHead>When</TableHead><TableHead>Tx</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {lifts.map((l) => (
                    <TableRow key={l.tx}>
                      <TableCell>{CHAINS[l.chainId]?.short}</TableCell>
                      <TableCell>{l.assets.map((a) => symbolOf(a) ?? a.slice(0, 8)).join(", ")}</TableCell>
                      <TableCell className="num text-xs">{when(l.at)}</TableCell>
                      <TableCell><TxLink chainId={l.chainId} hash={l.tx} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Section>
        </div>
      </div>
    </BaseLayout>
  )
}
