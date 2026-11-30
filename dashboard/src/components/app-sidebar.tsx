import * as React from "react"
import { LayoutDashboard, Siren, Landmark, Eye, Timer, FileCode2, ArrowLeft, History, Zap } from "lucide-react"
import { Logo } from "@/components/logo"
import { NavMain } from "@/components/nav-main"
import { useCordon, CHAINS } from "@/lib/chain"
import { int } from "@/lib/format"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"

const navGroups = [
  {
    label: "Cordon",
    items: [
      { title: "Run a drain", url: "/drill", icon: Zap },
      { title: "Overview", url: "/", icon: LayoutDashboard },
      { title: "Incidents", url: "/incidents", icon: Siren },
      { title: "Markets", url: "/markets", icon: Landmark },
      { title: "Watchlist", url: "/watchlist", icon: Eye },
    ],
  },
  {
    label: "Evidence",
    items: [
      { title: "Benchmark", url: "/benchmark", icon: Timer },
      { title: "Oct 29, 2026", url: "/oct-29", icon: History },
      { title: "Contracts", url: "/contracts", icon: FileCode2 },
    ],
  },
]

function ChainStatus() {
  const heads = useCordon((s) => s.heads)
  const seen = useCordon((s) => s.headSeenAt)
  const stale = !seen || Date.now() - seen > 90_000
  return (
    <div className="grid gap-1.5 rounded-lg border border-sidebar-border bg-sidebar-accent/40 p-3 text-xs">
      {[5318007, 84532, 1301].map((id) => {
        const h = heads[id]
        return (
          <div key={id} className="flex items-center gap-2">
            <span className={`size-1.5 rounded-full ${h === null ? "bg-destructive" : h === undefined || stale ? "bg-warning" : "bg-success"}`} />
            <span className="text-sidebar-foreground">{CHAINS[id].short}</span>
            <span className="num ml-auto text-muted-foreground">{h === null ? "not answering" : h === undefined ? "reading" : int(Number(h))}</span>
          </div>
        )
      })}
    </div>
  )
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<a href="/" aria-label="Cordon home page" />}>
              <div className="flex aspect-square size-8 items-center justify-center text-primary">
                <Logo size={28} />
              </div>
              <div className="grid flex-1 text-left leading-tight">
                <span className="truncate text-base font-medium" style={{ fontFamily: "var(--font-display)" }}>
                  Cordon
                </span>
                <span className="truncate text-xs text-muted-foreground">Drain-triggered lending freeze</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {navGroups.map((group) => (
          <NavMain key={group.label} label={group.label} items={group.items} />
        ))}
      </SidebarContent>
      <SidebarFooter>
        <ChainStatus />
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton render={<a href="/" />}>
              <ArrowLeft />
              <span>Back to site</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
