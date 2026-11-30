import * as React from "react"
import { createHashRouter, RouterProvider } from "react-router-dom"
import { ThemeProvider } from "@/components/theme-provider"
import { SidebarConfigProvider } from "@/contexts/sidebar-context"
import { Toaster } from "@/components/ui/toast"
import { RootFallback, RootLayout } from "@/components/router/root-layout"
import { startPolling } from "@/lib/chain"
import OverviewPage from "@/pages/overview"
import IncidentsPage from "@/pages/incidents"
import MarketsPage from "@/pages/markets"
import WatchlistPage from "@/pages/watchlist"
import BenchmarkPage from "@/pages/benchmark"
import ContractsPage from "@/pages/contracts"
import CasePage from "@/pages/case"
import DrillPage from "@/pages/drill"

// Hash routes (/app/#/incidents) so any static host serves every page without rewrite rules.
const router = createHashRouter([
  {
    element: <RootLayout />,
    HydrateFallback: RootFallback,
    children: [
      { path: "/", element: <OverviewPage /> },
      { path: "/drill", element: <DrillPage /> },
      { path: "/incidents", element: <IncidentsPage /> },
      { path: "/markets", element: <MarketsPage /> },
      { path: "/watchlist", element: <WatchlistPage /> },
      { path: "/benchmark", element: <BenchmarkPage /> },
      { path: "/contracts", element: <ContractsPage /> },
      { path: "/oct-29", element: <CasePage /> },
      { path: "*", element: <OverviewPage /> },
    ],
  },
])

export default function App() {
  React.useEffect(() => startPolling(), [])
  return (
    <ThemeProvider defaultTheme="dark" storageKey="cordon-theme">
      <SidebarConfigProvider>
        <Toaster>
          <RouterProvider router={router} />
        </Toaster>
      </SidebarConfigProvider>
    </ThemeProvider>
  )
}
