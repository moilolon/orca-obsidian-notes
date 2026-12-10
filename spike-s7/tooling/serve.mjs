/**
 * Answers a browser's requests for the files of a folder: a `.ts` file comes back as JavaScript, with its types
 * stripped by Node's own `module.stripTypeScriptTypes`, and an extensionless URL finds `x.ts`, `x.js` or `x/index.ts`,
 * as Orca's guide says of a `.ts` panel. Loopback only, no package. @module
 */
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { stripTypeScriptTypes } from 'node:module'

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' }
const TS = new Set(['.ts', '.mts', '.tsx'])
const isFile = (p) => existsSync(p) && statSync(p).isFile()

function resolveFile(root, urlPath) {
  const p = normalize(join(root, decodeURIComponent(urlPath)))
  if (p !== root && !p.startsWith(root + sep)) return null // never leave the folder
  if (isFile(p)) return p
  for (const ext of ['.ts', '.mts', '.tsx', '.js', '.mjs']) if (isFile(p + ext)) return p + ext
  for (const index of ['index.ts', 'index.js']) if (isFile(join(p, index))) return join(p, index)
  return null
}

/** `serve(root)` -> { url, close, log }: `log` holds one line per request, and each failure to strip. */
export async function serve(root, { pages = {} } = {}) {
  root = normalize(root).replace(/[\\/]+$/, '')
  const log = []
  const server = createServer((req, res) => {
    const urlPath = new URL(req.url, 'http://x').pathname
    if (pages[urlPath]) { log.push(`200 ${urlPath} (generated)`); res.writeHead(200, { 'content-type': MIME['.html'] }); return res.end(pages[urlPath]) }
    const file = resolveFile(root, urlPath)
    if (!file) { log.push(`404 ${urlPath}`); res.writeHead(404); return res.end('not found') }
    try {
      const ext = extname(file)
      let body = readFileSync(file)
      let type = MIME[ext] || 'application/octet-stream'
      if (TS.has(ext)) { body = stripTypeScriptTypes(body.toString('utf8'), { mode: 'strip' }); type = 'text/javascript' }
      log.push(`200 ${urlPath}${file.endsWith(urlPath.replaceAll('/', sep)) ? '' : ' -> ' + file.slice(root.length + 1).replaceAll('\\', '/')}`)
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' })
      res.end(body)
    } catch (e) { log.push(`500 ${urlPath}: ${e.code || ''} ${String(e.message).split('\n')[0]}`); res.writeHead(500); res.end(String(e.message)) }
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${server.address().port}`, log, close: () => new Promise((r) => server.close(r)) }
}
