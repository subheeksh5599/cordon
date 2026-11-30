import { BaseLayout } from "@/components/layouts/base-layout"
import { Section, Kv } from "@/components/cordon/parts"

// The Oct 29, 2026 sequence, from the public sources linked below. Times are UTC.
const ROWS: [string, string][] = [
  ["20:16:19", "First unusual transfer out of an exchange hot wallet, on Base"],
  ["20:24:23", "One transaction moves 167,464 ETH and 1.62B USDT out of a hot wallet on Ethereum"],
  ["20:58 to 21:01", "A wallet in the attacker's group supplies 60M USDT on the largest lending market and borrows 19,762 WETH (about $44.6M)"],
  ["21:01:35", "The USDT issuer freezes the attacker's main address"],
  ["21:42 to 23:04", "Guardians freeze 175 reserves on 16 networks by hand, through multisigs"],
]

export default function CasePage() {
  return (
    <BaseLayout>
      <div className="grid gap-4 px-4 lg:grid-cols-5 lg:px-6">
        <Section className="lg:col-span-3" title="Oct 29, 2026: $6.43B drained from exchange hot wallets on 11 chains">
          <div className="divide-y rounded-lg border">
            {ROWS.map(([t, what]) => (
              <div key={t} className="grid grid-cols-[8rem_1fr] gap-3 px-3 py-2 text-sm">
                <span className="num text-muted-foreground">{t}</span>
                <span>{what}</span>
              </div>
            ))}
          </div>
        </Section>
        <Section className="lg:col-span-2" title="The gaps Cordon closes">
          <Kv
            rows={[
              ["Main drain to the $44.6M borrow", "34 min"],
              ["Borrow to the first freeze", "about 40 min"],
              ["First sign to the last freeze", "2 h 48 min"],
              ["Cordon, drain to every market frozen", "2 s median, 3 s worst, over 50 live drains"],
            ]}
          />
          <p className="mt-4 text-xs text-muted-foreground">
            The lending market's own report says the attacker's position never put its lenders at risk. Cordon doesn't stop a theft. It closes the route from freezable
            stablecoins into ETH nobody can freeze.
          </p>
          <ul className="mt-3 grid gap-1 text-xs">
            <li><a className="text-primary hover:underline" href="https://www.elliptic.co/insights/binance-largest-hack-in-history/" target="_blank" rel="noopener">Elliptic: the $6.43B figure</a></li>
            <li><a className="text-primary hover:underline" href="https://governance.aave.com/t/binance-hot-wallet-exploit-aaves-response/25954" target="_blank" rel="noopener">Lending market's response: the borrow and the 175 freezes</a></li>
            <li><a className="text-primary hover:underline" href="https://onchainbenchmark.com/reports/binance-hack-freeze-race" target="_blank" rel="noopener">OnChain Benchmark: the minute-by-minute timeline</a></li>
          </ul>
        </Section>
      </div>
    </BaseLayout>
  )
}
