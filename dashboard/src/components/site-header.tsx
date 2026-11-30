import { Moon, Sun } from "lucide-react"
import { useLocation } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { useTheme } from "@/hooks/use-theme"
import { deployed } from "@/lib/chain"
import { WalletButton } from "@/components/cordon/wallet-button"
import { useDrill } from "@/lib/drill"

const TITLES: Record<string, string> = {
  "/": "Overview",
  "/drill": "Run a drain",
  "/incidents": "Incidents",
  "/markets": "Markets",
  "/watchlist": "Watchlist",
  "/benchmark": "Benchmark",
  "/contracts": "Contracts",
  "/oct-29": "Oct 29, 2026",
}

function ModeToggle() {
  const { theme, setTheme } = useTheme()
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  return (
    <Button variant="ghost" size="icon" onClick={() => setTheme(dark ? "light" : "dark")} aria-label={`Switch to ${dark ? "light" : "dark"} mode`}>
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  )
}

// Wallet problems show under the header on every page, so a refused network switch is never silent.
function WalletNotice() {
  const msg = useDrill((s) => s.walletError)
  if (!msg) return null
  return (
    <div className="flex items-start gap-3 border-b bg-destructive/10 px-4 py-2 text-sm lg:px-6">
      <span className="flex-1">{msg}</span>
      <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => useDrill.setState({ walletError: null })}>
        Dismiss
      </button>
    </div>
  )
}

export function SiteHeader() {
  const { pathname } = useLocation()
  return (
    <>
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 py-3 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-2 data-vertical:self-center data-vertical:h-4" />
        <h1 className="text-base font-medium">{TITLES[pathname] ?? "Cordon"}</h1>
        <span className="hidden text-sm text-muted-foreground md:inline">{deployed() ? "Live from Reactive Lasna, Base Sepolia and Unichain Sepolia" : "Read live from the chains. Contracts not deployed yet"}</span>
        <div className="ml-auto flex items-center gap-2">
          <WalletButton />
          <ModeToggle />
        </div>
      </div>
    </header>
    <WalletNotice />
    </>
  )
}
