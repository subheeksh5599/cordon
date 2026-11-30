// Every value on the dashboard is read from the chains in the browser: Reactive Lasna for the watcher,
// Base Sepolia and Unichain Sepolia for the markets and gates. Addresses come from the committed
// deployment file. Nothing here is sample data: a value not read yet is shown as being read.
import { create } from "zustand"
import { createPublicClient, http, parseAbi, parseAbiItem, type Address, type Hex, type PublicClient } from "viem"
import deployments from "@/data/deployments.json"

export type ChainInfo = { id: number; name: string; short: string; rpc: string; explorer: string; native: string }
export const CHAINS: Record<number, ChainInfo> = {
  5318007: { id: 5318007, name: "Reactive Lasna", short: "Lasna", rpc: "https://lasna-rpc.rnk.dev/", explorer: "https://lasna.reactscan.net", native: "lREACT" },
  84532: { id: 84532, name: "Base Sepolia", short: "Base", rpc: "https://sepolia.base.org", explorer: "https://sepolia.basescan.org", native: "ETH" },
  1301: { id: 1301, name: "Unichain Sepolia", short: "Unichain", rpc: "https://sepolia.unichain.org", explorer: "https://sepolia.uniscan.xyz", native: "ETH" },
}

export type MarketDeployment = {
  label: string
  chainId: number
  guarded: boolean
  pool: Address
  configurator: Address
  gate?: Address
  guardian?: Address
  fromBlock: number
  tokens: Record<"tUSDT" | "tUSDC" | "WETH", Address>
}
export type Deployments = {
  lasna: { chainId: number; watcher: Address; owner: Address; fromBlock: number } | null
  origin: { chainId: number; hotWallet: Address; coldWallet: Address; token: Address; symbol: string; decimals: number; line: string } | null
  demo?: { chainId: number; exchange: Address; cooldown: number; drainAmount: string; attacker: Address; fromBlock: number } | null
  markets: MarketDeployment[]
}
export const DEPLOYMENTS = deployments as unknown as Deployments
export const deployed = () => !!DEPLOYMENTS.lasna && DEPLOYMENTS.markets.length > 0

const clients: Record<number, PublicClient> = {}
export function client(chainId: number): PublicClient {
  if (!clients[chainId]) {
    const c = CHAINS[chainId]
    clients[chainId] = createPublicClient({ transport: http(c.rpc, { batch: true, retryCount: 2 }) }) as PublicClient
  }
  return clients[chainId]
}

export const explorerTx = (chainId: number, hash: string) => `${CHAINS[chainId]?.explorer}/tx/${hash}`
export const explorerAddr = (chainId: number, a: string) => `${CHAINS[chainId]?.explorer}/address/${a}`

// ------------------------------------------------------------------------------------------------ ABIs

const poolAbi = parseAbi(["function getConfiguration(address asset) view returns (uint256)"])
const watcherAbi = parseAbi([
  "function window() view returns (uint256)",
  "function incidents() view returns (uint256)",
  "function owner() view returns (address)",
])
const ev = {
  drain: parseAbiItem(
    "event DrainDetected(uint256 indexed incidentId, uint256 indexed chainId, address indexed hotWallet, address token, address receiver, uint256 amount, uint256 windowSum, uint256 originTxHash, uint256 originBlock)",
  ),
  freezeRequested: parseAbiItem("event FreezeRequested(uint256 indexed incidentId, uint256 indexed chainId, address indexed gate)"),
  hop: parseAbiItem(
    "event Hop(uint256 indexed chainId, address indexed from, address indexed to, address token, uint256 amount, address hotWallet, uint256 originTxHash)",
  ),
  followed: parseAbiItem("event Followed(uint256 indexed chainId, address indexed wallet, address indexed hotWallet)"),
  retry: parseAbiItem("event RetryRequested(uint256 indexed chainId, address indexed gate, uint64 gasLimit)"),
  watching: parseAbiItem("event Watching(uint256 indexed chainId, address indexed hotWallet)"),
  allowed: parseAbiItem("event Allowed(uint256 indexed chainId, address indexed wallet, bool allowed)"),
  limit: parseAbiItem("event LimitSet(uint256 indexed chainId, address indexed token, uint256 limit)"),
  market: parseAbiItem("event MarketAdded(uint256 indexed chainId, address indexed gate, address callbackProxy, uint64 gasLimit)"),
  cordoned: parseAbiItem(
    "event Cordoned(uint256 indexed incidentId, uint256 indexed originChainId, address indexed originToken, uint256 originTxHash, uint256 originBlock, address[] frozen, uint256 timestamp)",
  ),
  lifted: parseAbiItem("event Lifted(address[] assets, uint256 timestamp)"),
}

const FROZEN = 1n << 57n

// ------------------------------------------------------------------------------------------------ log reads

/** Largest eth_getLogs block range each public RPC accepts. */
const LOG_RANGE: Record<number, bigint> = { 5318007: 10_000n, 84532: 200n, 1301: 1_000n }

/** getLogs in chunks from a start block, so public RPC range limits don't drop history. */
async function logsFrom<T extends (typeof ev)[keyof typeof ev]>(chainId: number, address: Address, event: T, fromBlock: number, head: bigint, step = LOG_RANGE[chainId] ?? 1_000n) {
  const c = client(chainId)
  const out: any[] = []
  for (let from = BigInt(fromBlock); from <= head; from += step) {
    const to = from + step - 1n > head ? head : from + step - 1n
    const logs = await c.getLogs({ address, event: event as any, fromBlock: from, toBlock: to })
    out.push(...logs)
  }
  return out as Array<{ args: any; blockNumber: bigint; transactionHash: Hex; logIndex: number }>
}

/** Seconds per block, for finding the block at a timestamp. */
const BLOCK_SECONDS: Record<number, number> = { 5318007: 1, 84532: 0.2, 1301: 1 }

/** The block on `chainId` produced at about `ms`: estimate from the head, then correct once from the estimate's own timestamp. */
const headTimes = new Map<string, number>()
async function blockNear(chainId: number, ms: number, head: bigint): Promise<bigint> {
  // Both testnets keep a fixed block time, so one head timestamp per refresh is enough; callers pad the range.
  const k = `${chainId}:${head}`
  if (!headTimes.has(k)) headTimes.set(k, Number((await client(chainId).getBlock({ blockNumber: head })).timestamp) * 1000)
  const per = BLOCK_SECONDS[chainId] * 1000
  const est = head - BigInt(Math.max(0, Math.round((headTimes.get(k)! - ms) / per)))
  return est > head ? head : est
}

const blockTimes = new Map<string, number>()
const windowCache = new Map<string, any[]>()
async function blockTime(chainId: number, n: bigint): Promise<number> {
  const k = `${chainId}:${n}`
  if (!blockTimes.has(k)) {
    const b = await client(chainId).getBlock({ blockNumber: n })
    blockTimes.set(k, Number(b.timestamp) * 1000)
  }
  return blockTimes.get(k)!
}

// ------------------------------------------------------------------------------------------------ state

export type ReserveState = { symbol: string; asset: Address; frozen: boolean }
export type MarketState = MarketDeployment & { reserves: ReserveState[] | null; gateBalance: bigint | null; error?: string }
export type Freeze = { chainId: number; gate: Address; tx: Hex; block: bigint; at: number; frozen: Address[]; afterOriginMs: number }
export type Incident = {
  id: number
  chainId: number
  hotWallet: Address
  token: Address
  receiver: Address
  amount: bigint
  windowSum: bigint
  originTx: Hex
  originBlock: bigint
  originAt: number | null
  reactTx: Hex
  reactAt: number | null
  freezes: Freeze[]
  requested: { chainId: number; gate: Address }[]
}
export type HopRow = { chainId: number; from: Address; to: Address; amount: bigint; tx: Hex; originTx: Hex }
export type WatcherConfig = {
  window: number
  incidents: number
  owner: Address
  balance: bigint
  watching: { chainId: number; wallet: Address }[]
  allowed: { chainId: number; wallet: Address }[]
  limits: { chainId: number; token: Address; line: bigint }[]
  markets: { chainId: number; gate: Address; gasLimit: bigint }[]
}
export type Lift = { chainId: number; gate: Address; tx: Hex; at: number; assets: Address[] }

type Store = {
  heads: Record<number, bigint | null>
  headSeenAt: number
  markets: MarketState[]
  watcher: WatcherConfig | null
  incidents: Incident[] | null
  hops: HopRow[]
  lifts: Lift[]
  errors: Record<string, string>
  refresh: () => Promise<void>
}

const hex = (x: bigint) => (`0x${x.toString(16).padStart(64, "0")}`) as Hex

export const useCordon = create<Store>((set, get) => ({
  heads: {},
  headSeenAt: 0,
  markets: DEPLOYMENTS.markets.map((m) => ({ ...m, reserves: null, gateBalance: null })),
  watcher: null,
  incidents: null,
  hops: [],
  lifts: [],
  errors: {},
  refresh: async () => {
    const errors: Record<string, string> = {}
    const ids = [5318007, 84532, 1301]
    const heads: Record<number, bigint | null> = {}
    await Promise.all(
      ids.map(async (id) => {
        try {
          heads[id] = await client(id).getBlockNumber()
        } catch (e: any) {
          heads[id] = null
          errors[`head:${id}`] = e?.shortMessage ?? String(e)
        }
      }),
    )
    set({ heads, headSeenAt: Date.now() })
    if (!deployed()) return set({ errors })

    // Markets: frozen flag of every reserve, gate balance.
    const markets = await Promise.all(
      DEPLOYMENTS.markets.map(async (m): Promise<MarketState> => {
        try {
          const c = client(m.chainId)
          const entries = Object.entries(m.tokens) as [string, Address][]
          const cfgs = await Promise.all(entries.map(([, a]) => c.readContract({ address: m.pool, abi: poolAbi, functionName: "getConfiguration", args: [a] })))
          const reserves = entries.map(([symbol, asset], i) => ({ symbol, asset, frozen: ((cfgs[i] as bigint) & FROZEN) !== 0n }))
          const gateBalance = m.gate ? await c.getBalance({ address: m.gate }) : null
          return { ...m, reserves, gateBalance }
        } catch (e: any) {
          return { ...m, reserves: null, gateBalance: null, error: e?.shortMessage ?? String(e) }
        }
      }),
    )
    set({ markets })

    // Watcher: config from its own events and views.
    const L = DEPLOYMENTS.lasna!
    const lh = heads[L.chainId]
    if (lh == null) return set({ errors })
    try {
      const lc = client(L.chainId)
      const [win, count, owner, balance, watching, allowed, limits, mk, drains, reqs, hops, retries] = await Promise.all([
        lc.readContract({ address: L.watcher, abi: watcherAbi, functionName: "window" }),
        lc.readContract({ address: L.watcher, abi: watcherAbi, functionName: "incidents" }),
        lc.readContract({ address: L.watcher, abi: watcherAbi, functionName: "owner" }),
        lc.getBalance({ address: L.watcher }),
        logsFrom(L.chainId, L.watcher, ev.watching, L.fromBlock, lh),
        logsFrom(L.chainId, L.watcher, ev.allowed, L.fromBlock, lh),
        logsFrom(L.chainId, L.watcher, ev.limit, L.fromBlock, lh),
        logsFrom(L.chainId, L.watcher, ev.market, L.fromBlock, lh),
        logsFrom(L.chainId, L.watcher, ev.drain, L.fromBlock, lh),
        logsFrom(L.chainId, L.watcher, ev.freezeRequested, L.fromBlock, lh),
        logsFrom(L.chainId, L.watcher, ev.hop, L.fromBlock, lh),
        logsFrom(L.chainId, L.watcher, ev.retry, L.fromBlock, lh),
      ])
      void retries
      const allowMap = new Map<string, { chainId: number; wallet: Address; on: boolean }>()
      for (const l of allowed) allowMap.set(`${l.args.chainId}:${l.args.wallet}`, { chainId: Number(l.args.chainId), wallet: l.args.wallet, on: l.args.allowed })
      const limitMap = new Map<string, { chainId: number; token: Address; line: bigint }>()
      for (const l of limits) limitMap.set(`${l.args.chainId}:${l.args.token}`, { chainId: Number(l.args.chainId), token: l.args.token, line: l.args.limit })
      set({
        watcher: {
          window: Number(win),
          incidents: Number(count),
          owner: owner as Address,
          balance,
          watching: watching.map((l) => ({ chainId: Number(l.args.chainId), wallet: l.args.hotWallet })),
          allowed: [...allowMap.values()].filter((a) => a.on).map(({ chainId, wallet }) => ({ chainId, wallet })),
          limits: [...limitMap.values()].filter((x) => x.line > 0n),
          markets: mk.map((l) => ({ chainId: Number(l.args.chainId), gate: l.args.gate, gasLimit: l.args.gasLimit })),
        },
        hops: hops.map((l) => ({ chainId: Number(l.args.chainId), from: l.args.from, to: l.args.to, amount: l.args.amount, tx: hex(l.args.originTxHash), originTx: l.transactionHash })),
      })

      // Gates: look for each incident's freeze in a short window after its drain, since public RPCs only answer
      // small block ranges (200 blocks on Base Sepolia). Lifts are searched in the same windows.
      // Newest drains first, capped so a long history doesn't flood public RPCs.
      drains.reverse()
      drains.splice(12)
      const gated = DEPLOYMENTS.markets.filter((m) => m.gate)
      const WINDOW_MS = 90_000
      const gateLogs = await Promise.all(
        gated.map(async (m) => {
          const h = heads[m.chainId]
          const cordoned: any[] = []
          const lifted: any[] = []
          if (h == null) return { m, cordoned, lifted }
          // One block range per drain, merged where they overlap, then read in RPC-sized chunks.
          const span = BigInt(Math.ceil(WINDOW_MS / (BLOCK_SECONDS[m.chainId] * 1000)))
          const ranges = (
            await Promise.all(
              drains.map(async (d): Promise<[bigint, bigint] | null> => {
                const at = await blockTime(Number(d.args.chainId), d.args.originBlock).catch(() => null)
                if (at == null) return null
                const from = await blockNear(m.chainId, at - 15_000, h)
                return [from, from + span > h ? h : from + span]
              }),
            )
          ).filter((r): r is [bigint, bigint] => r !== null)
          ranges.sort((x, y) => (x[0] < y[0] ? -1 : 1))
          const merged: [bigint, bigint][] = []
          for (const r of ranges) {
            const last = merged[merged.length - 1]
            if (last && r[0] <= last[1] + 1n) last[1] = r[1] > last[1] ? r[1] : last[1]
            else merged.push([r[0], r[1]])
          }
          const step = LOG_RANGE[m.chainId] ?? 1_000n
          const seen = new Set<string>()
          const chunks: [bigint, bigint][] = []
          for (const [from, to] of merged) for (let f = from; f <= to; f += step) chunks.push([f, f + step - 1n > to ? to : f + step - 1n])
          const results = await Promise.all(
            chunks.map(async ([f, t]) => {
              const ck = `${m.gate}:${f}:${t}`
              let logs = windowCache.get(ck)
              if (!logs) {
                logs = (await client(m.chainId).getLogs({ address: m.gate!, events: [ev.cordoned, ev.lifted] as any, fromBlock: f, toBlock: t })) as any[]
                if (t < h) windowCache.set(ck, logs) // a fully passed range never changes again
              }
              return logs
            }),
          )
          for (const logs of results) {
            {
              for (const l of logs) {
                const id = `${l.transactionHash}:${l.logIndex}`
                if (seen.has(id)) continue
                seen.add(id)
                ;(l.eventName === "Cordoned" ? cordoned : lifted).push(l)
              }
            }
          }
          return { m, cordoned, lifted }
        }),
      )

      const incidents: Incident[] = await Promise.all(
        drains.map(async (d): Promise<Incident> => {
          const originChain = Number(d.args.chainId)
          const originTx = hex(d.args.originTxHash)
          const [originAt, reactAt] = await Promise.all([
            blockTime(originChain, d.args.originBlock).catch(() => null),
            blockTime(L.chainId, d.blockNumber).catch(() => null),
          ])
          const matches = gateLogs.flatMap((g) =>
            g.cordoned.filter((c) => hex(c.args.originTxHash) === originTx && Number(c.args.originChainId) === originChain).map((c) => ({ g, c })),
          )
          const freezes: Freeze[] = await Promise.all(
            matches.map(async ({ g, c }) => {
              const at = await blockTime(g.m.chainId, c.blockNumber)
              return { chainId: g.m.chainId, gate: g.m.gate!, tx: c.transactionHash, block: c.blockNumber, at, frozen: c.args.frozen, afterOriginMs: originAt ? at - originAt : NaN }
            }),
          )
          return {
            id: Number(d.args.incidentId),
            chainId: originChain,
            hotWallet: d.args.hotWallet,
            token: d.args.token,
            receiver: d.args.receiver,
            amount: d.args.amount,
            windowSum: d.args.windowSum,
            originTx,
            originBlock: d.args.originBlock,
            originAt,
            reactTx: d.transactionHash,
            reactAt,
            freezes: freezes.sort((a, b) => a.at - b.at),
            requested: reqs.filter((r) => Number(r.args.incidentId) === Number(d.args.incidentId)).map((r) => ({ chainId: Number(r.args.chainId), gate: r.args.gate })),
          }
        }),
      )
      const lifts: Lift[] = []
      for (const g of gateLogs) for (const l of g.lifted) lifts.push({ chainId: g.m.chainId, gate: g.m.gate!, tx: l.transactionHash, at: Number(l.args.timestamp) * 1000, assets: l.args.assets })
      set({ incidents: incidents.sort((a, b) => b.id - a.id), lifts: lifts.sort((a, b) => b.at - a.at) })
    } catch (e: any) {
      errors.watcher = e?.shortMessage ?? String(e)
    }
    set({ errors: { ...get().errors, ...errors } })
  },
}))

let started = false
export function startPolling() {
  if (started) return
  started = true
  const tick = () => useCordon.getState().refresh().catch(() => {})
  tick()
  setInterval(tick, 15_000)
}

export const symbolOf = (a: string) => {
  for (const m of DEPLOYMENTS.markets) for (const [s, x] of Object.entries(m.tokens)) if (x.toLowerCase() === a.toLowerCase()) return s
  if (DEPLOYMENTS.origin && DEPLOYMENTS.origin.token.toLowerCase() === a.toLowerCase()) return DEPLOYMENTS.origin.symbol
  return null
}
