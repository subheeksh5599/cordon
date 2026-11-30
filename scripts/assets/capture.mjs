// Capture a page once its live data has loaded. Headless Chrome's --screenshot fires on a virtual clock that
// doesn't wait for network reads, so the dashboard came out mid-load. This drives Chrome over DevTools instead:
// set the exact viewport, wait until no loading text is left, then capture.
// Usage: node scripts/assets/capture.mjs <url> <width> <height> <scale> <out.png>
import { spawn } from "node:child_process"
import { writeFileSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

const [url, w, h, scale, out] = process.argv.slice(2)
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
const PORT = 9300 + Math.floor(Math.random() * 500)
const LOADING = /Reading|Loading|Looking for/
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(path.join(tmpdir(), "cap-"))}`, "about:blank"], { stdio: "ignore" })
try {
  let target
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200)
    try {
      target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page")
    } catch {}
  }
  if (!target) throw new Error("chrome did not start")
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  let id = 0
  const waiting = new Map()
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data)
    if (d.id && waiting.has(d.id)) waiting.get(d.id)(d), waiting.delete(d.id)
  }
  const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; waiting.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })

  await cdp("Emulation.setDeviceMetricsOverride", { width: +w, height: +h, deviceScaleFactor: +scale, mobile: +w < 640 })
  await cdp("Page.navigate", { url })
  const until = Date.now() + 90_000
  let text = ""
  while (Date.now() < until) {
    await sleep(1000)
    const r = await cdp("Runtime.evaluate", { expression: "document.body ? document.body.innerText : ''", returnByValue: true })
    text = r.result?.result?.value ?? ""
    if (text.length > 200 && !LOADING.test(text)) break
  }
  await sleep(1500) // let the last values settle
  const shot = await cdp("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: +w, height: +h, scale: 1 }, captureBeyondViewport: false })
  writeFileSync(out, Buffer.from(shot.result.data, "base64"))
  if (LOADING.test(text)) console.error(`warning: still loading after 90 s: ${url}`)
  ws.close()
} finally {
  chrome.kill()
}
