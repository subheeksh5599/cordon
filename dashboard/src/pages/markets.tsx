import type * as React from "react"
import { BaseLayout } from "@/components/layouts/base-layout"
import { Section, AddrLink, Kv, Tag } from "@/components/cordon/parts"
import { NotDeployed } from "@/components/cordon/not-deployed"
import { MarketsTable } from "@/pages/overview"
import { useCordon, deployed, CHAINS } from "@/lib/chain"
import { formatEther } from "viem"

export default function MarketsPage() {
  const markets = useCordon((s) => s.markets)
  if (!deployed()) return <BaseLayout><div className="px-4 lg:px-6"><NotDeployed /></div></BaseLayout>
  return (
    <BaseLayout>
      <div className="grid gap-4 px-4 lg:px-6">
        <Section title="Reserve status" hint="Read from each market's own configuration word every 15 seconds.">
          <MarketsTable />
        </Section>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {markets.map((m) => (
            <Section key={`${m.chainId}-${m.label}`} title={m.label} action={m.guarded ? <Tag tone="info">Guarded</Tag> : <Tag>Unguarded</Tag>}>
              <Kv
                rows={[
                  ["Chain", CHAINS[m.chainId]?.name],
                  ["Pool", <AddrLink chainId={m.chainId} address={m.pool} />],
                  ["Configurator", <AddrLink chainId={m.chainId} address={m.configurator} />],
                  ...(m.gate
                    ? ([
                        ["Gate", <AddrLink chainId={m.chainId} address={m.gate} />],
                        ["Guardian (can lift only)", m.guardian ? <AddrLink chainId={m.chainId} address={m.guardian} /> : "—"],
                        ["Gate balance for callbacks", m.gateBalance == null ? "Reading…" : `${Number(formatEther(m.gateBalance)).toFixed(5)} ETH`],
                      ] as [React.ReactNode, React.ReactNode][])
                    : ([["Gate", "none, for comparison"]] as [React.ReactNode, React.ReactNode][])),
                ]}
              />
            </Section>
          ))}
        </div>
      </div>
    </BaseLayout>
  )
}
