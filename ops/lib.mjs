// Shared plumbing for the ops scripts: env, chains, accounts, deployment files, ABIs.
import { readFileSync, readdirSync, existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"
import { createPublicClient, createWalletClient, http, parseAbi, defineChain } from "viem"
import { privateKeyToAccount } from "viem/accounts"

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
export const DEPLOY_DIR = path.join(ROOT, "contracts", "deployments")

export function loadEnv() {
  const p = path.join(ROOT, ".env")
  if (!existsSync(p)) throw new Error(".env is missing at the repo root (see .env.example)")
  for (const line of readFileSync(p, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2]
  }
}
loadEnv()

const need = (k) => {
  const v = process.env[k]
  if (!v) throw new Error(`${k} is not set in .env`)
  return v
}

export const LASNA = defineChain({ id: 5318007, name: "Reactive Lasna", nativeCurrency: { name: "lREACT", symbol: "lREACT", decimals: 18 }, rpcUrls: { default: { http: [need("LASNA_RPC_URL")] } },
  // Lasna rejects a zero priority fee, which is what viem estimates there.
  fees: { maxPriorityFeePerGas: async () => 1_000_000_000n } })
export const BASE = defineChain({ id: 84532, name: "Base Sepolia", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [need("BASE_SEPOLIA_RPC_URL")] } } })
export const UNI = defineChain({ id: 1301, name: "Unichain Sepolia", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [need("UNICHAIN_SEPOLIA_RPC_URL")] } } })
export const CHAINS = { [LASNA.id]: LASNA, [BASE.id]: BASE, [UNI.id]: UNI }

const pubs = {}
export const pub = (id) => (pubs[id] ??= createPublicClient({ chain: CHAINS[id], transport: http(CHAINS[id].rpcUrls.default.http[0], { retryCount: 4 }) }))

export const ACCOUNTS = Object.fromEntries(
  ["DEPLOYER", "GUARDIAN", "HOTWALLET", "ATTACKER"].map((r) => [r.toLowerCase(), privateKeyToAccount(need(`${r}_PRIVATE_KEY`))]),
)
export const wallet = (id, who) => createWalletClient({ chain: CHAINS[id], account: ACCOUNTS[who], transport: http(CHAINS[id].rpcUrls.default.http[0], { retryCount: 4 }) })

export function deployments() {
  const out = {}
  if (!existsSync(DEPLOY_DIR)) return out
  for (const f of readdirSync(DEPLOY_DIR)) if (f.endsWith(".json")) out[f.replace(/\.json$/, "")] = JSON.parse(readFileSync(path.join(DEPLOY_DIR, f), "utf8"))
  return out
}

/** The three markets by role, from the deployment files. */
export function markets() {
  const d = deployments()
  const m = (key) => {
    if (!d[key]) throw new Error(`deployments/${key}.json is missing`)
    return d[key]
  }
  return {
    baseGuarded: { ...m("84532-base-guarded"), gate: d["84532-gate"]?.gate },
    uniGuarded: { ...m("1301-uni-guarded"), gate: d["1301-gate"]?.gate },
    uniUnguarded: { ...m("1301-uni-unguarded") },
    watcher: d["5318007-watcher"]?.watcher,
  }
}

export const ABI = {
  erc20: parseAbi([
    "function mint(address account, uint256 value) returns (bool)",
    "function transfer(address to, uint256 value) returns (bool)",
    "function approve(address spender, uint256 value) returns (bool)",
    "function balanceOf(address) view returns (uint256)",
    "event Transfer(address indexed from, address indexed to, uint256 value)",
  ]),
  weth: parseAbi(["function deposit() payable", "function approve(address spender, uint256 value) returns (bool)", "function balanceOf(address) view returns (uint256)"]),
  pool: parseAbi([
    "function supply(address asset, uint256 amount, address onBehalfOf, uint16 referralCode)",
    "function borrow(address asset, uint256 amount, uint256 interestRateMode, uint16 referralCode, address onBehalfOf)",
    "function repay(address asset, uint256 amount, uint256 interestRateMode, address onBehalfOf) returns (uint256)",
    "function getConfiguration(address asset) view returns (uint256)",
  ]),
  gate: parseAbi([
    "function lift(address[] assets)",
    "function isFrozen(address asset) view returns (bool)",
    "function guardian() view returns (address)",
    "event Cordoned(uint256 indexed incidentId, uint256 indexed originChainId, address indexed originToken, uint256 originTxHash, uint256 originBlock, address[] frozen, uint256 timestamp)",
  ]),
  watcher: parseAbi([
    "function setWindow(uint256 seconds_)",
    "function window() view returns (uint256)",
    "function incidents() view returns (uint256)",
    "event DrainDetected(uint256 indexed incidentId, uint256 indexed chainId, address indexed hotWallet, address token, address receiver, uint256 amount, uint256 windowSum, uint256 originTxHash, uint256 originBlock)",
  ]),
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const LINE = BigInt(process.env.LINE ?? 5_000_000n * 10n ** 6n)

/** Largest eth_getLogs block range each public RPC accepts (Base Sepolia's is 200). */
export const LOG_RANGE = { 5318007: 10_000n, 84532: 200n, 1301: 1_000n }

/** getLogs from `fromBlock` to the head in RPC-sized chunks. */
export async function logsSince(chainId, args, fromBlock) {
  const c = pub(chainId)
  const head = await c.getBlockNumber()
  const step = LOG_RANGE[chainId] ?? 1_000n
  const out = []
  for (let f = BigInt(fromBlock); f <= head; f += step) {
    const t = f + step - 1n > head ? head : f + step - 1n
    out.push(...(await c.getLogs({ ...args, fromBlock: f, toBlock: t })))
  }
  return out
}
