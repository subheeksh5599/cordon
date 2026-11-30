import * as React from "react"
import { Wallet, Copy, ExternalLink, LogOut, ArrowLeftRight, Check } from "lucide-react"
import { formatEther, type Address } from "viem"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useDrill, walletMessage } from "@/lib/drill"
import { client, CHAINS } from "@/lib/chain"
import { short } from "@/lib/format"

const BASE = 84532

function useBalance(account: Address | null) {
  const [bal, setBal] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (!account) return setBal(null)
    let live = true
    const read = () =>
      client(BASE)
        .getBalance({ address: account })
        .then((b) => live && setBal(Number(formatEther(b)).toFixed(4)))
        .catch(() => {})
    read()
    const t = setInterval(read, 15_000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [account])
  return bal
}

export function WalletButton() {
  const { account, walletChain, hasWallet, wallets, walletName, walletError, connect, pick, restore, disconnect, switchToBase } = useDrill()
  const bal = useBalance(account)
  const [copied, setCopied] = React.useState(false)
  React.useEffect(() => {
    restore()
  }, [])

  if (!account) {
    if (!hasWallet)
      return (
        <Button size="sm" variant="outline" onClick={() => window.open("https://ethereum.org/wallets/find-wallet/", "_blank", "noopener")}>
          <Wallet className="size-4" /> Get a wallet
        </Button>
      )
    if (wallets.length < 2)
      return (
        <Button size="sm" variant="outline" onClick={() => (wallets[0] ? pick(wallets[0].name) : connect())}>
          {wallets[0] ? <img src={wallets[0].icon} alt="" className="size-4 rounded-sm" /> : <Wallet className="size-4" />}
          Connect wallet
        </Button>
      )
    return (
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" variant="outline" />}>
          <Wallet className="size-4" /> Connect wallet
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Choose a wallet</DropdownMenuLabel>
          </DropdownMenuGroup>
          {wallets.map((x) => (
            <DropdownMenuItem key={x.uuid} onClick={() => pick(x.name)}>
              <img src={x.icon} alt="" className="size-4 rounded-sm" /> {x.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  const wrong = walletChain !== BASE
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" variant="outline" className="gap-2" />}>
        <span className={`size-2 rounded-full ${wrong ? "bg-warning" : "bg-success"}`} />
        <span className="num">{short(account)}</span>
        {!wrong && bal != null && <span className="num hidden text-muted-foreground sm:inline">{bal} ETH</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
        <DropdownMenuLabel className="num text-xs font-normal text-muted-foreground">
          {walletName ? `${walletName} · ` : ""}{wrong ? `wrong network (chain ${walletChain ?? "?"})` : `Base Sepolia · ${bal ?? "…"} ETH`}
        </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {walletError && <p className="px-2 py-1.5 text-xs text-destructive">{walletError}</p>}
        {wrong && (
          <DropdownMenuItem onClick={() => switchToBase().catch((e) => useDrill.setState({ walletError: walletMessage(e, "switch") }))}>
            <ArrowLeftRight className="size-4" /> Switch to Base Sepolia
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          closeOnClick={false}
          onClick={() => {
            navigator.clipboard.writeText(account)
            setCopied(true)
            setTimeout(() => setCopied(false), 1200)
          }}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy address"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => window.open(`${CHAINS[BASE].explorer}/address/${account}`, "_blank", "noopener")}>
          <ExternalLink className="size-4" /> View on explorer
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => disconnect()}>
          <LogOut className="size-4" /> Disconnect
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
