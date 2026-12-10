/** Spike S7: every .ts/.tsx of src/markdown and src/panel goes through Node's stripTypeScriptTypes; the list of what cannot be stripped is printed. @module */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripTypeScriptTypes } from 'node:module'

const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const SRC = [here('../repo/src'), here('../../src')].find((p) => existsSync(p))
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
const scan = (dir) => {
  const bad = []
  let ok = 0
  for (const f of walk(join(SRC, dir)).filter((f) => /\.tsx?$/.test(f))) {
    try { stripTypeScriptTypes(readFileSync(f, 'utf8'), { mode: 'strip' }); ok++ } catch (e) { bad.push(`${relative(SRC, f).replaceAll('\\', '/')}: ${e.code} ${String(e.message).split('\n')[0]}`) }
  }
  return { ok, bad }
}

test('src/markdown: every file strips', () => {
  const { ok, bad } = scan('markdown')
  console.log(`S7 node ${process.version}: src/markdown stripped ${ok}, cannot strip ${bad.length}${bad.map((b) => '\n  ' + b).join('')}`)
  assert.deepEqual(bad, [])
})
test('src/panel: only the .tsx files (JSX) cannot be stripped', () => {
  const { ok, bad } = scan('panel')
  console.log(`S7 node ${process.version}: src/panel stripped ${ok}, cannot strip ${bad.length}${bad.map((b) => '\n  ' + b).join('')}`)
  assert.ok(bad.every((b) => b.split(':')[0].endsWith('.tsx')), 'a non-JSX file cannot be stripped')
})
test('src/worker: every non-JSX file strips', () => {
  const { ok, bad } = scan('worker')
  console.log(`S7 node ${process.version}: src/worker stripped ${ok}, cannot strip ${bad.length}${bad.map((b) => '\n  ' + b).join('')}`)
  assert.deepEqual(bad, [])
})
