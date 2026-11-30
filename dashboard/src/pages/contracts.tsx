import { BaseLayout } from "@/components/layouts/base-layout"
import { Section, AddrLink } from "@/components/cordon/parts"
import { NotDeployed } from "@/components/cordon/not-deployed"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { deployed, DEPLOYMENTS, CHAINS } from "@/lib/chain"

export default function ContractsPage() {
  if (!deployed()) return <BaseLayout><div className="px-4 lg:px-6"><NotDeployed /></div></BaseLayout>
  const L = DEPLOYMENTS.lasna!
  const O = DEPLOYMENTS.origin
  const rows: [string, number, string][] = [["CordonWatcher", L.chainId, L.watcher]]
  if (DEPLOYMENTS.demo) rows.push(["Demo exchange (anyone can drain it)", DEPLOYMENTS.demo.chainId, DEPLOYMENTS.demo.exchange])
  if (O) rows.push(["Exchange hot wallet (benchmark key)", O.chainId, O.hotWallet], ["Exchange cold wallet (allowlisted)", O.chainId, O.coldWallet], [`Drained token (${O.symbol})`, O.chainId, O.token])
  for (const m of DEPLOYMENTS.markets) {
    rows.push([`${m.label}: pool`, m.chainId, m.pool])
    if (m.gate) rows.push([`${m.label}: CordonGate`, m.chainId, m.gate])
    for (const [s, a] of Object.entries(m.tokens)) rows.push([`${m.label}: ${s}`, m.chainId, a])
  }
  return (
    <BaseLayout>
      <div className="px-4 lg:px-6">
        <Section title="Deployed addresses" hint="Every address links to its explorer.">
          <Table>
            <TableHeader><TableRow><TableHead>What</TableHead><TableHead>Chain</TableHead><TableHead>Address</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map(([what, c, a]) => (
                <TableRow key={`${what}-${a}`}>
                  <TableCell>{what}</TableCell>
                  <TableCell>{CHAINS[c]?.name}</TableCell>
                  <TableCell><AddrLink chainId={c} address={a} full /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      </div>
    </BaseLayout>
  )
}
