// Local operator console: lets the dashboard run the drill with the keys configured on THIS machine, so a
// recording needs no browser wallet. Listens on 127.0.0.1 only and accepts requests from local pages only.
//   GET  /api/health     roles, addresses and gas balances
//   POST /api/drain      the attacker drains the demo exchange to itself
//   POST /api/rebalance  the exchange moves funds to its own cold wallet
//   POST /api/borrow     the attacker sends a real WETH borrow to every market   body: {}
//   POST /api/lift       the guardian lifts whatever each gate has frozen
// Each POST returns the transaction hashes; the page reads everything else from the chains itself.
import http from "node:http"
import { encodeFunctionData, parseAbi, parseEther, formatEther } from "viem"
import { ABI, ACCOUNTS, BASE, UNI, pub, wallet, markets, deployments } from "./lib.mjs"

const PORT = Number(process.env.CONSOLE_PORT ?? 8813)
const M = markets()
const DEMO = deployments()["84532-demo-exchange"]
if (!DEMO) throw new Error("deployments/84532-demo-exchange.json is missing: deploy the demo exchange first")
const demoAbi = parseAbi(["function drain(address to)", "function rebalance()", "function readyAt() view returns (uint256)"])
const BORROW = parseEther("0.0001")
const MARKETS = [
  [BASE.id, M.baseGuarded],
  [UNI.id, M.uniGuarded],
  [UNI.id, M.uniUnguarded],
]

const ok = (o) => /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(o ?? "")

async function receipt(chainId, hash) {
  const r = await pub(chainId).waitForTransactionReceipt({ hash })
  return { chainId, tx: hash, status: r.status, block: Number(r.blockNumber) }
}

const actions = {
  async drain() {
    const w = wallet(BASE.id, "attacker")
    const hash = await w.writeContract({ address: DEMO.exchange, abi: demoAbi, functionName: "drain", args: [ACCOUNTS.attacker.address] })
    return { signer: "attacker", steps: [await receipt(BASE.id, hash)] }
  },
  async rebalance() {
    const w = wallet(BASE.id, "hotwallet")
    const hash = await w.writeContract({ address: DEMO.exchange, abi: demoAbi, functionName: "rebalance" })
    return { signer: "exchange", steps: [await receipt(BASE.id, hash)] }
  },
  async borrow() {
    const steps = []
    for (const [c, m] of MARKETS) {
      const data = encodeFunctionData({ abi: ABI.pool, functionName: "borrow", args: [m.tokens.WETH, BORROW, 2n, 0, ACCOUNTS.attacker.address] })
      // Fixed gas so a frozen market's revert lands on chain instead of failing estimation.
      const hash = await wallet(c, "attacker").sendTransaction({ to: m.pool, data, gas: 600_000n })
      const r = await receipt(c, hash)
      r.market = m.label
      if (r.status === "success") {
        // Hand the WETH back so the comparison market keeps its liquidity.
        const w = wallet(c, "attacker")
        const ap = await w.writeContract({ address: m.tokens.WETH, abi: ABI.weth, functionName: "approve", args: [m.pool, 2n ** 255n] })
        await pub(c).waitForTransactionReceipt({ hash: ap })
        const rp = await w.writeContract({ address: m.pool, abi: ABI.pool, functionName: "repay", args: [m.tokens.WETH, BORROW, 2n, ACCOUNTS.attacker.address] })
        await pub(c).waitForTransactionReceipt({ hash: rp })
        r.repaid = rp
      }
      steps.push(r)
    }
    return { signer: "attacker", steps }
  },
  async lift() {
    const steps = []
    for (const [c, m] of MARKETS.filter(([, m]) => m.gate)) {
      const frozen = []
      for (const a of Object.values(m.tokens)) if (await pub(c).readContract({ address: m.gate, abi: ABI.gate, functionName: "isFrozen", args: [a] })) frozen.push(a)
      if (!frozen.length) continue
      const hash = await wallet(c, "guardian").writeContract({ address: m.gate, abi: ABI.gate, functionName: "lift", args: [frozen] })
      steps.push({ ...(await receipt(c, hash)), market: m.label, assets: frozen })
    }
    return { signer: "guardian", steps }
  },
}

async function health() {
  const bal = async (c, who) => formatEther(await pub(c).getBalance({ address: ACCOUNTS[who].address }))
  return {
    ok: true,
    roles: {
      attacker: { address: ACCOUNTS.attacker.address, base: await bal(BASE.id, "attacker"), unichain: await bal(UNI.id, "attacker") },
      exchange: { address: ACCOUNTS.hotwallet.address, base: await bal(BASE.id, "hotwallet") },
      guardian: { address: ACCOUNTS.guardian.address, base: await bal(BASE.id, "guardian"), unichain: await bal(UNI.id, "guardian") },
    },
    readyAt: Number(await pub(BASE.id).readContract({ address: DEMO.exchange, abi: demoAbi, functionName: "readyAt" })),
  }
}

let busy = null
http
  .createServer(async (req, res) => {
    const origin = req.headers.origin
    const cors = ok(origin) ? { "access-control-allow-origin": origin, "access-control-allow-headers": "content-type", vary: "origin" } : {}
    const send = (code, body) => {
      res.writeHead(code, { "content-type": "application/json", ...cors })
      res.end(JSON.stringify(body))
    }
    if (req.method === "OPTIONS") return send(204, {})
    if (origin && !ok(origin)) return send(403, { error: "local pages only" })
    try {
      if (req.method === "GET" && req.url === "/api/health") return send(200, await health())
      const name = req.method === "POST" && req.url?.startsWith("/api/") ? req.url.slice(5) : null
      if (!name || !actions[name]) return send(404, { error: "unknown route" })
      if (busy) return send(409, { error: `still running ${busy}` })
      busy = name
      try {
        return send(200, await actions[name]())
      } finally {
        busy = null
      }
    } catch (e) {
      return send(500, { error: e.shortMessage ?? String(e) })
    }
  })
  .listen(PORT, "127.0.0.1", () => console.log(`cordon console on http://127.0.0.1:${PORT}`))
