/** `node tooling/check.mjs`: serves the folder, mounts the panel in a headless browser in light and dark, presses Tick, takes PNGs. Exit 1 on any problem. @module */
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import { launch, findBrowser } from './browser.mjs'
import { makeHost } from './standin.mjs'
import { serve } from './serve.mjs'

const ROOT = process.env.S7_ROOT || fileURLToPath(new URL('../..', import.meta.url))
const PAGE = process.env.S7_PAGE || '/spike-s7/panel/index.html'
const SHOTS = process.env.S7_SHOTS || fileURLToPath(new URL('../shots/', import.meta.url))
const NOTE = '---\ntags: [garden, winter]\n---\n# Garden shed\n\n## To do\n- [ ] Paint the door 📅 2026-02-04 🔼\n- [x] Order two hinges ✅ 2026-01-30\n\nSee [[Winter list]].\n'
const requests = {
  'notes.read': ({ path }) => ({ path, title: 'Shed', text: NOTE }),
  'notes.resolve': ({ targets }) => ({ paths: targets.map(() => null) }),
  'notes.resolveFiles': ({ targets }) => ({ paths: targets.map(() => null) }),
  'notes.backlinks': () => ({ results: [] }),
  'notes.tick': ({ done }) => ({ done })
}

export async function run({ shots = true } = {}) {
  const site = await serve(ROOT)
  const browser = await launch()
  const lines = [`browser: ${browser.executable}`, `node: ${process.version}  platform: ${process.platform}`]
  let failed = 0
  try {
    if (shots) mkdirSync(SHOTS, { recursive: true })
    for (const theme of ['light', 'dark']) {
      const host = makeHost({ requests })
      const view = await browser.page(`${site.url}${PAGE}`, { host, theme })
      const before = await view.text()
      const problems = [...view.issues]
      if (!before.includes('Paint the door')) problems.push(`the note did not draw: "${before}"`)
      await view.press('Tick')
      const after = await view.text()
      const tick = host.calls.find((c) => c.method === 'notes.tick')
      if (!tick || tick.params.line !== 7) problems.push('notes.tick not asked for line 7: ' + JSON.stringify(tick))
      if (!after.includes('☑ Tick Paint the door')) problems.push(`the box did not change: "${after}"`)
      if (shots) await view.screenshot(`${SHOTS}panel-${theme}.png`)
      lines.push(`${problems.length ? 'FAIL' : 'ok  '} ${theme}  before="${before.slice(0, 80)}"  after="${after.slice(0, 80)}"  calls=${host.calls.map((c) => c.method).join(',')}${problems.map((p) => '\n       ' + p.split('\n')[0]).join('')}`)
      failed += problems.length ? 1 : 0
      await view.close()
    }
  } finally { await browser.close(); await site.close() }
  lines.push(`requests served (${site.log.length}): ${site.log.filter((l) => !l.startsWith('200')).join(' | ') || 'all 200'}`)
  return { failed, lines, served: site.log }
}

if (import.meta.url === `file:///${process.argv[1]?.replaceAll('\\', '/')}` || process.argv[1]?.endsWith('check.mjs')) {
  const { failed, lines, served } = await run()
  console.log(lines.join('\n'))
  if (process.argv.includes('--log')) console.log(served.join('\n'))
  process.exit(failed ? 1 : 0)
}
