// The drill: run the drain-to-freeze loop from the page and follow it across three chains.
// Two ways to sign, both against the same deployed demo exchange:
//  - "this machine": the local operator console (ops/console.mjs) signs with the keys configured there
//  - "your wallet": the visitor's injected wallet sends the drain itself
// Whatever signs, every step after the drain is read from the chains by the page.
import { create } from "zustand"
import { encodeFunctionData, parseAbi, parseAbiItem, toHex, type Address, type Hex } from "viem"
import { client, DEPLOYMENTS, CHAINS, useCordon } from "@/lib/chain"

export const CONSOLE_URL = "http://127.0.0.1:8813"
// The operator console only exists on the machine running ops/console.mjs. A public page must never call it:
// browsers treat a public site reaching 127.0.0.1 as a local-network request and ask the visitor for permission.
export const LOCAL_PAGE = typeof location !== "undefined" && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname)
const BASE = 84532
const LASNA = 5318007

export const demoAbi = parseAbi([
  "function drain(address to)",
  "function rebalance()",
  "function readyAt() view returns (uint256)",
  "function cooldown() view returns (uint256)",
  "function drains() view returns (uint256)",
  "function rebalances() view returns (uint256)",
  "error CoolingDown(uint256 readyAt)",
  "error OwnWallet()",
])
const poolAbi = parseAbi([
  "function borrow(address asset, uint256 amount, uint256 interestRateMode, uint16 referralCode, address onBehalfOf)",
  "error ReserveFrozen()",
])
const drainEv = parseAbiItem(
  "event DrainDetected(uint256 indexed incidentId, uint256 indexed chainId, address indexed hotWallet, address token, address receiver, uint256 amount, uint256 windowSum, uint256 originTxHash, uint256 originBlock)",
)
const cordonedEv = parseAbiItem(
  "event Cordoned(uint256 indexed incidentId, uint256 indexed originChainId, address indexed originToken, uint256 originTxHash, uint256 originBlock, address[] frozen, uint256 timestamp)",
)
const LOG_RANGE: Record<number, bigint> = { 5318007: 10_000n, 84532: 200n, 1301: 1_000n }

export type StepState = "wait" | "running" | "done" | "failed" | "skipped"
export type Step = { key: string; label: string; chainId?: number; state: StepState; tx?: Hex; at?: number; detail?: string }
export type BorrowCheck = { market: string; chainId: number; guarded: boolean; outcome: "frozen" | "open" | "other"; detail: string; tx?: Hex }
export type Signer = "console" | "wallet"

type Drill = {
  consoleUp: boolean | null
  consoleRoles: any
  account: Address | null
  walletChain: number | null
  hasWallet: boolean
  walletName: string | null
  walletError: string | null
  wallets: { name: string; rdns: string; icon: string; uuid: string }[]
  pick: (name: string) => Promise<void>
  readyAt: number
  running: string | null
  kind: "drain" | "rebalance" | null
  steps: Step[]
  startedAt: number | null
  originAt: number | null
  borrow: BorrowCheck[] | null
  error: string | null
  probe: () => Promise<void>
  connect: () => Promise<void>
  restore: () => Promise<void>
  disconnect: () => void
  switchToBase: () => Promise<void>
  run: (kind: "drain" | "rebalance", signer: Signer) => Promise<void>
  checkBorrow: (signer: Signer) => Promise<void>
  lift: () => Promise<void>
}

// Turn wallet errors into something a visitor can act on. 4100 means "this site isn't authorised for that": with
// Phantom it's usually Base Sepolia hidden behind Testnet Mode; with MetaMask it's an account the site isn't
// connected to. `during` says which call failed so the message points at the right fix.
export function walletMessage(e: any, during: "switch" | "send" | "connect" = "connect"): string {
  const code = e?.code ?? e?.cause?.code ?? e?.cause?.cause?.code
  const name = useDrill.getState().walletName ?? ""
  const phantom = /phantom/i.test(name)
  const unauthorised = code === 4100 || /not been authorized/i.test(String(e?.message ?? e?.details))
  if (code === 4001 || /user rejected|user denied/i.test(String(e?.message))) return "You declined the request in your wallet."
  if (during === "switch" && (unauthorised || code === 4902 || /unrecognized chain|unsupported chain/i.test(String(e?.message))))
    return phantom
      ? "Phantom only shows Base Sepolia in Testnet Mode. In Phantom: Settings → Developer Settings → turn on Testnet Mode, then try again."
      : `${name || "Your wallet"} refused to switch to Base Sepolia (chain 84532). Switch to it in the wallet, then try again.`
  if (unauthorised)
    return `${name || "Your wallet"} hasn't connected this site to the account it was asked to sign with. Open the wallet, connect this site to your account, and try again.`
  return e?.shortMessage ?? e?.message ?? String(e)
}

const errName = (e: any): string => {
  const n = e?.cause?.data?.errorName ?? e?.data?.errorName ?? e?.cause?.cause?.data?.errorName
  if (n) return n
  const m = String(e?.shortMessage ?? e?.message ?? e).match(/reverted with the following reason:\s*(.+)/)
  return m ? m[1] : e?.shortMessage ?? e?.message ?? String(e)
}

async function consoleCall(path: string, body?: unknown) {
  const r = await fetch(`${CONSOLE_URL}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error ?? `console answered ${r.status}`)
  return j
}

async function findLog(chainId: number, address: Address, event: any, fromBlock: bigint, match: (l: any) => boolean) {
  const c = client(chainId)
  const head = await c.getBlockNumber()
  const step = LOG_RANGE[chainId] ?? 1_000n
  for (let f = fromBlock; f <= head; f += step) {
    const t = f + step - 1n > head ? head : f + step - 1n
    const logs = await c.getLogs({ address, event, fromBlock: f, toBlock: t })
    const hit = logs.find(match)
    if (hit) return hit
  }
  return null
}

// Providers announced through EIP-6963 (Phantom, MetaMask, Rabby, Coinbase…), newest preferred by name.
type Announced = { info: { name: string; rdns: string; icon: string; uuid: string }; provider: any }
const announced: Announced[] = []
// Called once the store exists: wallets answer requestProvider synchronously.
function discover() {
  if (typeof window === "undefined") return
  window.addEventListener("eip6963:announceProvider", (e: any) => {
    if (!announced.some((a) => a.info.uuid === e.detail.info.uuid)) announced.push(e.detail)
    useDrill.setState({ hasWallet: true, wallets: announced.map((a) => a.info) })
  })
  window.dispatchEvent(new Event("eip6963:requestProvider"))
}
// The provider an account came from. Every later request goes to the same object: asking a different wallet
// (Phantom and MetaMask both inject) to sign for that account is exactly what MetaMask rejects with 4100.
let active: any = null
function chooseProvider(): any {
  const w = window as any
  const name = useDrill.getState().walletName
  const chosen = (name && announced.find((a) => a.info.name === name)) || announced[0]
  return chosen?.provider ?? w.ethereum ?? w.phantom?.ethereum ?? null
}
export function provider(): any {
  return active ?? chooseProvider()
}

let listeningOn: any = null
function listen(eth: any) {
  if (!eth?.on || listeningOn === eth) return
  if (listeningOn?.removeListener) {
    listeningOn.removeListener("accountsChanged", onAccounts)
    listeningOn.removeListener("chainChanged", onChain)
  }
  listeningOn = eth
  eth.on("accountsChanged", onAccounts)
  eth.on("chainChanged", onChain)
}
function onAccounts(a: Address[]) {
  useDrill.setState({ account: a[0] ?? null })
}
function onChain(c: string) {
  const id = parseInt(c, 16)
  useDrill.setState({ walletChain: id, ...(id === BASE ? { walletError: null } : {}) })
}

// The account the wallet will actually sign with right now; asks for access again if the site lost it.
async function signingAccount(eth: any): Promise<Address> {
  let [a] = (await eth.request({ method: "eth_accounts" })) as Address[]
  if (!a) [a] = (await eth.request({ method: "eth_requestAccounts" })) as Address[]
  if (!a) throw new Error("The wallet returned no account")
  useDrill.setState({ account: a })
  return a
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export const useDrill = create<Drill>((set, get) => ({
  consoleUp: null,
  consoleRoles: null,
  account: null,
  walletChain: null,
  hasWallet: typeof window !== "undefined" && !!((window as any).ethereum ?? (window as any).phantom?.ethereum),
  walletName: null,
  walletError: null,
  wallets: [],
  readyAt: 0,
  running: null,
  kind: null,
  steps: [],
  startedAt: null,
  originAt: null,
  borrow: null,
  error: null,

  probe: async () => {
    const demo = DEPLOYMENTS.demo
    if (demo) {
      try {
        const r = await client(BASE).readContract({ address: demo.exchange, abi: demoAbi, functionName: "readyAt" })
        set({ readyAt: Number(r) * 1000 })
      } catch {}
    }
    if (!LOCAL_PAGE) return set({ consoleUp: false, consoleRoles: null })
    try {
      const h = await consoleCall("/api/health")
      set({ consoleUp: true, consoleRoles: h.roles })
    } catch {
      set({ consoleUp: false, consoleRoles: null })
    }
  },

  connect: async () => {
    const eth = chooseProvider()
    if (!eth) return set({ walletError: "No browser wallet found. Install one to sign from this page." })
    try {
      const [a] = (await eth.request({ method: "eth_requestAccounts" })) as Address[]
      active = eth
      localStorage.removeItem("cordon:disconnected")
      const name = get().walletName ?? announced.find((x) => x.provider === eth)?.info.name ?? null
      if (name) localStorage.setItem("cordon:wallet", name)
      set({ account: a ?? null, walletName: name, error: null, walletError: null })
      listen(eth)
      set({ walletChain: parseInt((await eth.request({ method: "eth_chainId" })) as string, 16) })
      if (get().walletChain !== BASE) await get().switchToBase().catch((e) => set({ walletError: walletMessage(e, "switch") }))
    } catch (e: any) {
      set({ walletError: walletMessage(e, "connect") })
    }
  },

  pick: async (name) => {
    active = null
    set({ walletName: name })
    await get().connect()
  },

  // Reconnect silently on load if the site is already authorised (no prompt).
  restore: async () => {
    const saved = localStorage.getItem("cordon:wallet")
    if (saved) set({ walletName: saved })
    await new Promise((r) => setTimeout(r, 400)) // give wallets time to announce
    if (localStorage.getItem("cordon:disconnected")) return
    const eth = chooseProvider()
    if (!eth) return
    try {
      const [a] = (await eth.request({ method: "eth_accounts" })) as Address[]
      if (!a) return
      active = eth
      const c = parseInt((await eth.request({ method: "eth_chainId" })) as string, 16)
      set({ account: a, walletChain: c, walletName: get().walletName ?? announced.find((x) => x.provider === eth)?.info.name ?? null })
      listen(eth)
    } catch {}
  },

  // Wallets can't be disconnected from a page; forget the account here and stop auto-reconnecting.
  disconnect: () => {
    localStorage.setItem("cordon:disconnected", "1")
    active = null
    set({ account: null, walletChain: null, walletError: null })
  },

  switchToBase: async () => {
    const eth = provider()
    if (!eth) return
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: toHex(BASE) }] })
    } catch (e: any) {
      // Only wallets that say the chain is unknown get an add request; Phantom doesn't support adding chains.
      if (e?.code !== 4902) throw e
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId: toHex(BASE), chainName: "Base Sepolia", rpcUrls: [CHAINS[BASE].rpc], nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, blockExplorerUrls: [CHAINS[BASE].explorer] }],
      })
    }
    set({ walletChain: parseInt((await eth.request({ method: "eth_chainId" })) as string, 16), walletError: null })
  },

  run: async (kind, signer) => {
    const demo = DEPLOYMENTS.demo
    const L = DEPLOYMENTS.lasna
    if (!demo || !L) return
    const gates = DEPLOYMENTS.markets.filter((m) => m.gate)
    const steps: Step[] = [
      { key: "origin", label: kind === "drain" ? "The thief drains 5,000,000 tUSDT out of the exchange" : "The exchange moves 10,000,000 tUSDT to its own cold wallet", chainId: BASE, state: "running" },
      { key: "react", label: kind === "drain" ? "The watcher sees the drain and sends freezes" : "The watcher ignores it: the receiver is the exchange's own wallet", chainId: LASNA, state: "wait" },
      ...gates.map((m) => ({ key: `gate:${m.chainId}`, label: `${CHAINS[m.chainId].short} market freezes tUSDT and WETH`, chainId: m.chainId, state: "wait" as StepState })),
    ]
    const started = Date.now()
    set({ running: kind, kind, steps, startedAt: started, originAt: null, borrow: null, error: null })
    const patch = (key: string, p: Partial<Step>) => set({ steps: get().steps.map((s) => (s.key === key ? { ...s, ...p } : s)) })

    try {
      // Start points for the log searches, taken before anything is sent.
      const from: Record<number, bigint> = {}
      await Promise.all([LASNA, ...gates.map((g) => g.chainId)].map(async (c) => (from[c] = (await client(c).getBlockNumber()) - 2n)))

      let tx: Hex
      if (signer === "console") {
        const r = await consoleCall(`/api/${kind}`, {})
        tx = r.steps[0].tx
      } else {
        const eth = provider()
        if (!eth || !get().account) throw new Error("Connect a wallet first (top right)")
        try {
          await get().switchToBase()
        } catch (e) {
          throw new Error(walletMessage(e, "switch"))
        }
        const fn = kind === "drain" ? "drain" : "rebalance"
        const send = async () => {
          const account = await signingAccount(eth)
          // Simulate first: a cooldown or an own-wallet refusal shows its name and nothing is signed.
          await client(BASE).simulateContract({ account, address: demo.exchange, abi: demoAbi, functionName: fn, args: (fn === "drain" ? [account] : []) as any })
          const data = encodeFunctionData({ abi: demoAbi, functionName: fn, args: (fn === "drain" ? [account] : []) as any })
          return (await eth.request({ method: "eth_sendTransaction", params: [{ from: account, to: demo.exchange, data }] })) as Hex
        }
        try {
          tx = await send()
        } catch (e: any) {
          const code = e?.code ?? e?.cause?.code
          if (code !== 4100) throw e.code ? new Error(walletMessage(e, "send")) : e
          // The site lost access to that account: ask once more, then retry with whatever account the wallet grants.
          await eth.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] }).catch(() => eth.request({ method: "eth_requestAccounts" }))
          try {
            tx = await send()
          } catch (e2: any) {
            throw new Error(walletMessage(e2, "send"))
          }
        }
      }
      const rc = await client(BASE).waitForTransactionReceipt({ hash: tx })
      const originAt = Number((await client(BASE).getBlock({ blockNumber: rc.blockNumber })).timestamp) * 1000
      patch("origin", { state: rc.status === "success" ? "done" : "failed", tx, at: originAt })
      set({ originAt })
      if (rc.status !== "success") throw new Error("the drain transaction reverted")
      get().probe()

      const txNum = BigInt(tx)
      const timeout = kind === "drain" ? 150_000 : 45_000
      patch("react", { state: "running" })
      for (const g of gates) patch(`gate:${g.chainId}`, { state: kind === "drain" ? "running" : "wait" })

      const pending = new Set(["react", ...gates.map((g) => `gate:${g.chainId}`)])
      while (pending.size && Date.now() - started < timeout) {
        await sleep(1500)
        if (pending.has("react")) {
          const l = await findLog(LASNA, L.watcher, drainEv, from[LASNA], (x) => x.args.originTxHash === txNum).catch(() => null)
          if (l) {
            const at = Number((await client(LASNA).getBlock({ blockNumber: l.blockNumber })).timestamp) * 1000
            patch("react", { state: kind === "drain" ? "done" : "failed", tx: l.transactionHash, at, detail: kind === "drain" ? undefined : "it fired on an honest move" })
            pending.delete("react")
          }
        }
        for (const g of gates) {
          const k = `gate:${g.chainId}`
          if (!pending.has(k)) continue
          const l = await findLog(g.chainId, g.gate!, cordonedEv, from[g.chainId], (x) => x.args.originTxHash === txNum).catch(() => null)
          if (l) {
            const at = Number((await client(g.chainId).getBlock({ blockNumber: l.blockNumber })).timestamp) * 1000
            const n = (l as any).args.frozen.length
            patch(k, { state: kind === "drain" ? "done" : "failed", tx: l.transactionHash, at, detail: n ? undefined : "already frozen from an earlier drain" })
            pending.delete(k)
          }
        }
      }
      for (const k of pending) {
        // An honest move must produce nothing: silence is the pass.
        if (kind === "rebalance") patch(k, { state: "done", detail: k === "react" ? "no drain detected" : "stayed open" })
        else patch(k, { state: "failed", detail: "not seen within the time limit" })
      }
      useCordon.getState().refresh()
      if (kind === "drain") await get().checkBorrow(signer)
    } catch (e: any) {
      const name = errName(e)
      set({ error: name === "CoolingDown" ? "The demo exchange is cooling down between moves. Try again when the timer ends." : name })
      set({ steps: get().steps.map((s) => (s.state === "running" ? { ...s, state: "failed" } : s)) })
    } finally {
      set({ running: null })
    }
  },

  checkBorrow: async (signer) => {
    const demo = DEPLOYMENTS.demo
    if (!demo) return
    set({ running: "borrow" })
    try {
      if (signer === "console") {
        // Real transactions from the attacker key: a frozen market's revert lands on chain.
        const r = await consoleCall("/api/borrow", {})
        set({
          borrow: r.steps.map((s: any) => {
            const m = DEPLOYMENTS.markets.find((x) => x.label === s.market)!
            return { market: s.market, chainId: s.chainId, guarded: m.guarded, outcome: s.status === "success" ? "open" : "frozen", detail: s.status === "success" ? "borrowed WETH, then repaid it" : "reverted on chain", tx: s.tx }
          }),
        })
      } else {
        // Without the attacker's key the page asks each market what the attacker's borrow would do right now.
        const checks = await Promise.all(
          DEPLOYMENTS.markets.map(async (m): Promise<BorrowCheck> => {
            try {
              await client(m.chainId).simulateContract({ account: demo.attacker, address: m.pool, abi: poolAbi, functionName: "borrow", args: [m.tokens.WETH, 10n ** 14n, 2n, 0, demo.attacker] })
              return { market: m.label, chainId: m.chainId, guarded: m.guarded, outcome: "open", detail: "the borrow would go through" }
            } catch (e) {
              const n = errName(e)
              return { market: m.label, chainId: m.chainId, guarded: m.guarded, outcome: n === "ReserveFrozen" ? "frozen" : "other", detail: n === "ReserveFrozen" ? "ReserveFrozen" : n }
            }
          }),
        )
        set({ borrow: checks })
      }
    } catch (e: any) {
      set({ error: errName(e) })
    } finally {
      set({ running: null })
    }
  },

  lift: async () => {
    set({ running: "lift", error: null })
    try {
      await consoleCall("/api/lift", {})
      useCordon.getState().refresh()
    } catch (e: any) {
      set({ error: errName(e) })
    } finally {
      set({ running: null })
    }
  },
}))

discover()
