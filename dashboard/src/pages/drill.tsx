import * as React from "react"
import { Check, X, Loader2, Circle, Minus } from "lucide-react"
import { BaseLayout } from "@/components/layouts/base-layout"
import { Button } from "@/components/ui/button"
import { Section, Tag, TxLink, Kv } from "@/components/cordon/parts"
import { NotDeployed } from "@/components/cordon/not-deployed"
import { MarketsTable } from "@/pages/overview"
import { useDrill, type Signer, type StepState } from "@/lib/drill"
import { useCordon, deployed, DEPLOYMENTS, CHAINS } from "@/lib/chain"
import { after, short } from "@/lib/format"

function Icon({ s }: { s: StepState }) {
  if (s === "done") return <Check className="size-4 text-success" />
  if (s === "failed") return <X className="size-4 text-destructive" />
  if (s === "running") return <Loader2 className="size-4 animate-spin text-muted-foreground" />
  if (s === "skipped") return <Minus className="size-4 text-muted-foreground" />
  return <Circle className="size-4 text-muted-foreground/40" />
}

function useNow(active: boolean) {
  const [now, setNow] = React.useState(Date.now())
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), active ? 200 : 1000)
    return () => clearInterval(t)
  }, [active])
  return now
}

export default function DrillPage() {
  const d = useDrill()
  const markets = useCordon((s) => s.markets)
  const now = useNow(!!d.running)
  React.useEffect(() => {
    d.probe()
    const t = setInterval(() => useDrill.getState().probe(), 10_000)
    return () => clearInterval(t)
  }, [])

  if (!deployed() || !DEPLOYMENTS.demo) return <BaseLayout><div className="px-4 lg:px-6"><NotDeployed /></div></BaseLayout>

  const signer: Signer | null = d.consoleUp ? "console" : d.account ? "wallet" : null
  const cooling = d.readyAt > now
  const wait = Math.ceil((d.readyAt - now) / 1000)
  const anyFrozen = markets.some((m) => m.reserves?.some((r) => r.frozen))
  const blocked = !!d.running || !signer || cooling
  const reason = d.running ? null : d.consoleUp === null && !d.account ? "Looking for the operator console on this machine…" : !signer ? "Connect a wallet on Base Sepolia, or start the operator console on this machine." : cooling ? `The demo exchange can move again in ${wait} s.` : null

  return (
    <BaseLayout>
      <div className="grid gap-4 px-4 xl:grid-cols-5 lg:px-6">
        <div className="grid gap-4 xl:col-span-3">
          <Section
            title="Drain the exchange"
            action={
              d.consoleUp ? (
                <Tag tone="info">Signed by this machine</Tag>
              ) : d.account ? (
                <Tag tone="info">Signed by {short(d.account)}</Tag>
              ) : (
                <Button size="sm" variant="outline" onClick={() => d.connect()}>
                  Connect wallet
                </Button>
              )
            }
          >
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={blocked} onClick={() => signer && d.run("drain", signer)}>
                {d.running === "drain" ? <Loader2 className="size-4 animate-spin" /> : null}
                Drain 5M tUSDT to a fresh address
              </Button>
              <Button variant="outline" disabled={blocked} onClick={() => signer && d.run("rebalance", signer)}>
                {d.running === "rebalance" ? <Loader2 className="size-4 animate-spin" /> : null}
                Move 10M tUSDT to the exchange's own wallet
              </Button>
              {d.startedAt && (
                <span className="num ml-auto text-xs text-muted-foreground">{Math.max(0, Math.round(((d.running ? now : d.steps.at(-1)?.at ?? now) - d.startedAt) / 1000))} s</span>
              )}
            </div>
            {reason && <p className="mt-2 text-xs text-muted-foreground">{reason}</p>}
            {d.error && <p className="mt-2 text-xs text-destructive">{d.error}</p>}

            {d.steps.length > 0 && (
              <div className="mt-4 divide-y rounded-lg border">
                {d.steps.map((s) => (
                  <div key={s.key} className="grid grid-cols-[1.25rem_4.5rem_1fr_auto_auto] items-center gap-3 px-3 py-2 text-sm">
                    <Icon s={s.state} />
                    <Tag>{s.chainId ? CHAINS[s.chainId].short : ""}</Tag>
                    <span className="min-w-0">
                      {s.label}
                      {s.detail && <span className="text-muted-foreground"> · {s.detail}</span>}
                    </span>
                    <span className="num text-xs text-muted-foreground">{s.at && d.originAt ? after(s.at - d.originAt) : ""}</span>
                    {s.tx && s.chainId ? <TxLink chainId={s.chainId} hash={s.tx} /> : <span />}
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title="The thief tries to borrow WETH" hint={d.consoleUp ? "Real borrow transactions from the thief's key, on all three markets." : "Each market answers what the thief's borrow would do right now."}>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" disabled={!!d.running} onClick={() => d.checkBorrow(signer ?? "wallet")}>
                {d.running === "borrow" ? <Loader2 className="size-4 animate-spin" /> : null}
                Try the borrow
              </Button>
            </div>
            {d.borrow && (
              <div className="mt-4 divide-y rounded-lg border">
                {d.borrow.map((b) => (
                  <div key={b.market} className="grid grid-cols-[1.25rem_4.5rem_1fr_auto_auto] items-center gap-3 px-3 py-2 text-sm">
                    {b.outcome === "frozen" ? <X className="size-4 text-destructive" /> : b.outcome === "open" ? <Check className="size-4 text-success" /> : <Minus className="size-4 text-muted-foreground" />}
                    <Tag>{CHAINS[b.chainId].short}</Tag>
                    <span>
                      {b.guarded ? "Guarded market" : "Unguarded market"}: {b.outcome === "frozen" ? "refused" : b.outcome === "open" ? "went through" : "refused"}
                      <span className="text-muted-foreground"> · {b.detail}</span>
                    </span>
                    {b.outcome === "frozen" ? <Tag tone="frozen">Blocked</Tag> : b.outcome === "open" ? <Tag>Escaped</Tag> : <span />}
                    {b.tx ? <TxLink chainId={b.chainId} hash={b.tx} /> : <span />}
                  </div>
                ))}
              </div>
            )}
          </Section>
        </div>

        <div className="grid content-start gap-4 xl:col-span-2">
          <Section
            title="Markets now"
            action={
              d.consoleUp && anyFrozen ? (
                <Button size="sm" variant="outline" disabled={!!d.running} onClick={() => d.lift()}>
                  {d.running === "lift" ? <Loader2 className="size-4 animate-spin" /> : null}
                  Lift as guardian
                </Button>
              ) : anyFrozen ? (
                <span className="text-xs text-muted-foreground">Only the guardian can lift</span>
              ) : null
            }
          >
            <MarketsTable />
          </Section>
          <Section title="Who signs">
            <Kv
              rows={[
                ["Operator console", d.consoleUp == null ? "checking…" : d.consoleUp ? "running on this machine" : "not running"],
                ["Browser wallet", d.account ? short(d.account) : "not connected"],
                ["Demo exchange", `5M tUSDT per drain, one move every ${DEPLOYMENTS.demo.cooldown} s`],
                ["Freezes sent by", "the watcher on Reactive Lasna"],
              ]}
            />
          </Section>
        </div>
      </div>
    </BaseLayout>
  )
}
