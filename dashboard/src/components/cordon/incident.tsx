import type * as React from "react"
import { TxLink, AddrLink, Tag } from "@/components/cordon/parts"
import { CHAINS, symbolOf, type Incident, DEPLOYMENTS } from "@/lib/chain"
import { after, units, when } from "@/lib/format"

/** One drain, step by step, with every step's transaction and its delay from the drain's block. */
export function IncidentTimeline({ incident: i }: { incident: Incident }) {
  const sym = symbolOf(i.token) ?? "token"
  const dec = DEPLOYMENTS.origin?.decimals ?? 6
  const rows: { t: string; what: React.ReactNode; tx: React.ReactNode; chain: string }[] = [
    {
      t: "0.0 s",
      chain: CHAINS[i.chainId]?.short ?? String(i.chainId),
      what: (
        <>
          Hot wallet <AddrLink chainId={i.chainId} address={i.hotWallet} /> sends <span className="num">{units(i.amount, dec)}</span> {sym} to <AddrLink chainId={i.chainId} address={i.receiver} />
        </>
      ),
      tx: <TxLink chainId={i.chainId} hash={i.originTx} />,
    },
    {
      t: i.reactAt && i.originAt ? after(i.reactAt - i.originAt) : "—",
      chain: "Lasna",
      what: (
        <>
          Watcher sees <span className="num">{units(i.windowSum, dec)}</span> {sym} out in the window and requests {i.requested.length} freezes
        </>
      ),
      tx: <TxLink chainId={5318007} hash={i.reactTx} />,
    },
    ...i.freezes.map((f) => ({
      t: after(f.afterOriginMs),
      chain: CHAINS[f.chainId]?.short ?? String(f.chainId),
      what: (
        <>
          Gate freezes {f.frozen.length ? f.frozen.map((a) => symbolOf(a) ?? a.slice(0, 8)).join(", ") : "nothing new (already frozen)"}
        </>
      ),
      tx: <TxLink chainId={f.chainId} hash={f.tx} />,
    })),
  ]
  const missing = i.requested.filter((r) => !i.freezes.some((f) => f.chainId === r.chainId && f.gate.toLowerCase() === r.gate.toLowerCase()))
  return (
    <div className="grid gap-3">
      <div className="divide-y rounded-lg border">
        {rows.map((r, k) => (
          <div key={k} className="grid grid-cols-[4.5rem_4.5rem_1fr_auto] items-center gap-3 px-3 py-2 text-sm">
            <span className="num text-xs text-muted-foreground">{r.t}</span>
            <Tag>{r.chain}</Tag>
            <span className="min-w-0">{r.what}</span>
            {r.tx}
          </div>
        ))}
      </div>
      {missing.length > 0 && <p className="text-xs text-warning">Still waiting on {missing.map((m) => CHAINS[m.chainId]?.short).join(", ")}.</p>}
      <p className="text-xs text-muted-foreground">Drain block at {when(i.originAt)}. Delays are each block's timestamp minus the drain block's. Timestamps are whole seconds and each chain keeps its own clock, so a step can read up to a second early.</p>
    </div>
  )
}
