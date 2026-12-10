/** Spike S7 tests: the .ts panel and the reader load through tooling/serve.mjs, mount, press; and what cannot be stripped fails loudly. @module */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findBrowser } from '../tooling/browser.mjs'
import { serve } from '../tooling/serve.mjs'
import { run } from '../tooling/check.mjs'

console.log(`S7 platform: ${process.platform} ${process.arch}  node ${process.version}  CHROME_BIN=${process.env.CHROME_BIN}`)
console.log(`S7 browser found: ${findBrowser()}`)

test('a browser is found', () => assert.ok(findBrowser(), 'no browser'))

test('the .ts panel with the reader and the panel actions loads, mounts and presses, in light and dark', { timeout: 120000 }, async () => {
  const { failed, lines, served } = await run({ shots: false })
  console.log(lines.join('\n'))
  console.log(`S7 served ${served.length} requests, ${new Set(served.map((l) => l.split(' ')[1])).size} distinct paths; first ten:\n` + served.slice(0, 10).join('\n'))
  assert.equal(failed, 0)
  assert.ok(served.some((l) => l.includes('/segments -> ') && l.includes('segments.ts')), 'the reader was served from a .ts file for an extensionless address')
})

test('what cannot be stripped answers 500 with the reason', async () => {
  const dir = mkdtempSync(join(tmpdir(), 's7-'))
  writeFileSync(join(dir, 'enum.ts'), 'export enum E { A }\n')
  writeFileSync(join(dir, 'jsx.tsx'), 'export const x = <div>a</div>\n')
  writeFileSync(join(dir, 'ok.ts'), 'export const x: number = 1\n')
  const site = await serve(dir)
  try {
    for (const [path, status] of [['/ok.ts', 200], ['/ok', 200], ['/enum.ts', 500], ['/jsx.tsx', 500]]) {
      const res = await fetch(site.url + path)
      console.log(`S7 ${path} -> ${res.status} ${status === 500 ? (await res.text()).split('\n')[0] : ''}`)
      assert.equal(res.status, status, path)
    }
  } finally { await site.close(); rmSync(dir, { recursive: true, force: true }) }
})
