// Print every role's balance on every chain, so funding gaps show before a deploy or a run.
import { formatEther } from "viem"
import { ACCOUNTS, CHAINS, pub } from "./lib.mjs"

for (const [role, acct] of Object.entries(ACCOUNTS)) {
  const parts = await Promise.all(
    Object.values(CHAINS).map(async (c) => {
      try {
        return `${c.name}: ${Number(formatEther(await pub(c.id).getBalance({ address: acct.address }))).toFixed(5)}`
      } catch (e) {
        return `${c.name}: read failed`
      }
    }),
  )
  console.log(role.padEnd(10), acct.address, "|", parts.join(" | "))
}
