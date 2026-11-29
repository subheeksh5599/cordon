import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

/** Shown on every live page until the contracts are deployed and the deployment file is synced. */
export function NotDeployed() {
  return (
    <Card className="border-dashed shadow-xs">
      <CardHeader>
        <CardTitle className="text-base">Not deployed yet</CardTitle>
        <CardDescription>
          The watcher on Reactive Lasna and the gates on Base Sepolia and Unichain Sepolia aren't deployed yet. This page reads them straight from the chains, so
          it stays empty until they exist. No sample data is shown in the meantime.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">The chain heads in the sidebar are live.</CardContent>
    </Card>
  )
}
