/**
 * Drives a headless Chromium (Edge or Chrome already on the machine) with the DevTools protocol over a
 * pipe: no port opened, no package, nothing downloaded. @module
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const CANDIDATES = {
  win32: [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
  ],
  darwin: [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
  ],
  linux: ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable']
}

/** `CHROME_BIN` first, then the usual places and names on PATH. Returns null when there is none. */
export function findBrowser() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN
  for (const c of CANDIDATES[process.platform] || CANDIDATES.linux) {
    if (c.includes('/') && existsSync(c)) return c
    if (!c.includes('/'))
      for (const dir of (process.env.PATH || '').split(delimiter)) if (dir && existsSync(join(dir, c))) return join(dir, c)
  }
  return null
}

/** The stand-in for the colors Orca gives a frame: the NAMES are Orca's, the VALUES are invented. */
export const THEMES = {
  light: { background: '#ffffff', foreground: '#171717', card: '#ffffff', muted: '#f4f4f5', 'muted-foreground': '#71717a', accent: '#f4f4f5', 'accent-foreground': '#18181b', border: '#e4e4e7', destructive: '#dc2626', radius: '6px' },
  dark: { background: '#1c1c1f', foreground: '#fafafa', card: '#1c1c1f', muted: '#2b2b30', 'muted-foreground': '#a1a1aa', accent: '#2b2b30', 'accent-foreground': '#fafafa', border: '#3a3a40', destructive: '#f87171', radius: '6px' }
}

const themeCss = (name) => `:root{${Object.entries(THEMES[name]).map(([k, v]) => `--orca-${k}:${v}`).join(';')};--orca-font-sans:system-ui,"Segoe UI",sans-serif;--orca-font-mono:ui-monospace,Consolas,monospace}`

// Runs before the page's scripts: the theme, tripwires for what S1 found blocked (no eval, no fetch), then `window.orca`.
const bootstrap = (theme, locale) => `(() => {
  const dress = () => {
    const style = document.createElement('style'); style.textContent = ${JSON.stringify(themeCss(theme))}; document.documentElement.appendChild(style);
    document.documentElement.classList.add(${JSON.stringify(theme)});
  };
  if (document.documentElement) dress(); else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); dress() } }).observe(document, { childList: true });
  // Tripwires for what S1 found Orca blocks (eval, new Function, fetch): the page throws, as it would in Orca.
  const blocked = (what) => function () { throw new EvalError(what + ' is blocked in an Orca panel') };
  window.eval = blocked('eval'); window.Function = blocked('new Function'); window.fetch = blocked('fetch');
  window.XMLHttpRequest = blocked('XMLHttpRequest'); window.WebSocket = blocked('WebSocket');
  let n = 0; const waiting = new Map(); window.__pending = 0;
  const call = (kind, a, b) => new Promise((res, rej) => { const id = ++n; waiting.set(id, { res, rej }); window.__pending++; window.__orcaCall(JSON.stringify({ id, kind, a, b })) });
  window.__orcaDone = (id, ok, value, code) => { const w = waiting.get(id); waiting.delete(id); window.__pending--; ok ? w.res(value) : w.rej(Object.assign(new Error(value), { code })) };
  window.orca = { api: 1, locale: ${JSON.stringify(locale)},
    plugin: { request: (m, p) => call('request', m, p) },
    storage: { get: (k) => call('get', k), set: (k, v) => call('set', k, v) },
    on: () => ({ dispose() {} }) };
})()`

/** Starts a headless browser; `launch().page(...)` opens one isolated page. */
export async function launch({ executable = findBrowser() } = {}) {
  if (!executable) throw new Error('no Chromium browser found (set CHROME_BIN)')
  const dir = mkdtempSync(join(tmpdir(), 's4-browser-'))
  const flags = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-color-profile=srgb', '--force-device-scale-factor=2',
    '--allow-file-access-from-files', `--user-data-dir=${dir}`, '--remote-debugging-pipe', 'about:blank']
  if (process.platform === 'linux') flags.unshift('--no-sandbox')
  const child = spawn(executable, flags, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  const [toBrowser, fromBrowser] = [child.stdio[3], child.stdio[4]]
  let id = 0, buffer = ''
  const waiting = new Map(), handlers = new Set()
  fromBrowser.setEncoding('utf8')
  fromBrowser.on('data', (chunk) => {
    buffer += chunk
    let i
    while ((i = buffer.indexOf('\0')) >= 0) {
      const msg = JSON.parse(buffer.slice(0, i)); buffer = buffer.slice(i + 1)
      if (msg.id) { const w = waiting.get(msg.id); waiting.delete(msg.id); msg.error ? w.rej(new Error(`${w.method}: ${msg.error.message}`)) : w.res(msg.result) }
      else for (const h of handlers) h(msg)
    }
  })
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    waiting.set(++id, { res, rej, method })
    toBrowser.write(JSON.stringify({ id, method, params, sessionId }) + '\0')
  })
  const exited = new Promise((r) => child.on('exit', r))

  async function page(htmlPath, { host, theme = 'light', width = 380, height = 700 } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const issues = []
    const on = (msg) => {
      if (msg.sessionId !== sessionId) return
      const p = msg.params
      if (msg.method === 'Runtime.exceptionThrown') issues.push('exception: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text))
      else if (msg.method === 'Runtime.consoleAPICalled' && (p.type === 'error' || p.type === 'assert')) issues.push('console.error: ' + p.args.map((a) => a.value ?? a.description).join(' '))
      else if (msg.method === 'Log.entryAdded' && p.entry.level === 'error') issues.push('log: ' + p.entry.text + ' ' + (p.entry.url || ''))
      else if (msg.method === 'Runtime.bindingCalled' && p.name === '__orcaCall') bridge(JSON.parse(p.payload))
    }
    handlers.add(on)
    const s = (m, p) => send(m, p, sessionId)
    const evaluate = async (expression) => {
      const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
      return r.result.value
    }
    async function bridge({ id: callId, kind, a, b }) {
      let ok = true, value, code
      try { value = kind === 'request' ? await host.request(a, b) : kind === 'get' ? await host.get(a) : await host.set(a, b) }
      catch (e) { ok = false; value = e.message; code = e.code }
      await s('Runtime.evaluate', { expression: `__orcaDone(${callId}, ${ok}, ${JSON.stringify(value ?? null)}, ${JSON.stringify(code ?? null)})` })
    }
    await s('Emulation.setFocusEmulationEnabled', { enabled: true }) // a page nobody looks at gets throttled timers otherwise
    await Promise.all([s('Page.enable'), s('Runtime.enable'), s('Log.enable')])
    await s('Runtime.addBinding', { name: '__orcaCall' })
    await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
    await s('Page.addScriptToEvaluateOnNewDocument', { source: bootstrap(theme, host.locale) })
    await s('Page.navigate', { url: pathToFileURL(htmlPath).href })
    const view = {
      issues,
      evaluate,
      /** Waits until no request or storage call is open and the page has been still for a moment. */
      async settle() {
        const deadline = Date.now() + 5000
        for (let quiet = 0; quiet < 3;) {
          if (Date.now() > deadline) { issues.push('the page never settled: a request or storage call stays open'); return }
          await evaluate('new Promise((r) => setTimeout(r, 30))')
          quiet = (await evaluate('window.__pending || 0')) === 0 && (await evaluate('document.readyState')) === 'complete' ? quiet + 1 : 0
        }
      },
      text: () => evaluate('document.body.innerText.replace(/\\s+/g, " ").trim()'),
      html: () => evaluate('document.getElementById("root").innerHTML'),
      async press(text) {
        const ok = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.includes(${JSON.stringify(text)})); if (!b) return false; b.click(); return true })()`)
        if (!ok) throw new Error(`no button with text "${text}" in: ${await view.text()}`)
        await view.settle()
      },
      async screenshot(file) {
        const h = await evaluate('Math.ceil(document.documentElement.scrollHeight)')
        await s('Emulation.setDeviceMetricsOverride', { width, height: Math.max(h, 120), deviceScaleFactor: 2, mobile: false })
        const { data } = await s('Page.captureScreenshot', { format: 'png' })
        writeFileSync(file, Buffer.from(data, 'base64'))
        return file
      },
      async close() { handlers.delete(on); await send('Target.closeTarget', { targetId }) }
    }
    await view.settle()
    return view
  }
  async function close() {
    try { await send('Browser.close') } catch { /* already gone */ }
    await Promise.race([exited, new Promise((r) => setTimeout(r, 3000))])
    child.kill()
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* profile still locked: harmless */ }
  }
  const version = await send('Browser.getVersion')
  return { page, close, executable, version: version.product, userAgent: version.userAgent }
}
