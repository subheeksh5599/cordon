import { BaseLayout } from "@/components/layouts/base-layout"
import { Section, AddrLink, Reading, Kv, Empty } from "@/components/cordon/parts"
import { NotDeployed } from "@/components/cordon/not-deployed"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useCordon, deployed, CHAINS, symbolOf, DEPLOYMENTS } from "@/lib/chain"
import { units } from "@/lib/format"
import { formatEther } from "viem"

export default function WatchlistPage() {
  const w = useCordon((s) => s.watcher)
  if (!deployed()) return <BaseLayout><div className="px-4 lg:px-6"><NotDeployed /></div></BaseLayout>
  const L = DEPLOYMENTS.lasna!
  return (
    <BaseLayout>
      <div className="grid gap-4 px-4 lg:grid-cols-2 lg:px-6">
        {!w ? (
          <Reading title="Reading the watcher's configuration on Lasna" />
        ) : (
          <>
            <Section title="Watcher" hint="Every rule below is public state on Lasna, set through events anyone can read.">
              <Kv
                rows={[
                  ["Contract", <AddrLink chainId={L.chainId} address={L.watcher} />],
                  ["Owner (configures, can't freeze or move funds)", <AddrLink chainId={L.chainId} address={w.owner} />],
                  ["Outflow window", `${w.window} s`],
                  ["Balance for subscriptions and callbacks", `${Number(formatEther(w.balance)).toFixed(3)} lREACT`],
                  ["Drains detected", String(w.incidents)],
                ]}
              />
            </Section>
            <Section title="Drain lines" hint="A watched wallet sending at least this much of a token to non-exchange addresses inside the window triggers a freeze. Other tokens are ignored.">
              {w.limits.length === 0 ? <Empty>No token lines set.</Empty> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Chain</TableHead><TableHead>Token</TableHead><TableHead className="text-right">Line</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {w.limits.map((l) => (
                      <TableRow key={`${l.chainId}-${l.token}`}>
                        <TableCell>{CHAINS[l.chainId]?.short}</TableCell>
                        <TableCell>{symbolOf(l.token) ?? <AddrLink chainId={l.chainId} address={l.token} />}</TableCell>
                        <TableCell className="num text-right">{units(l.line, DEPLOYMENTS.origin?.decimals ?? 6)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Section>
            <Section title="Watched hot wallets">
              <AddrTable rows={w.watching} />
            </Section>
            <Section title="The exchange's own wallets" hint="Transfers to these never count, so normal rebalancing never freezes anything.">
              <AddrTable rows={w.allowed} />
            </Section>
            <Section className="lg:col-span-2" title="Markets this watcher freezes" hint="One callback per market per drain, each with its own gas limit. A failed callback is retried once with double gas.">
              <Table>
                <TableHeader><TableRow><TableHead>Chain</TableHead><TableHead>Gate</TableHead><TableHead className="text-right">Gas limit</TableHead></TableRow></TableHeader>
                <TableBody>
                  {w.markets.map((m) => (
                    <TableRow key={m.gate}>
                      <TableCell>{CHAINS[m.chainId]?.short}</TableCell>
                      <TableCell><AddrLink chainId={m.chainId} address={m.gate} /></TableCell>
                      <TableCell className="num text-right">{m.gasLimit.toLocaleString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Section>
          </>
        )}
      </div>
    </BaseLayout>
  )
}

function AddrTable({ rows }: { rows: { chainId: number; wallet: string }[] }) {
  if (rows.length === 0) return <Empty>None.</Empty>
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Chain</TableHead><TableHead>Address</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={`${r.chainId}-${r.wallet}`}>
            <TableCell>{CHAINS[r.chainId]?.short}</TableCell>
            <TableCell><AddrLink chainId={r.chainId} address={r.wallet} full /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
