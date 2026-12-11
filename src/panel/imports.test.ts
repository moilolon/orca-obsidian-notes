import { assert, test } from 'orca/testing'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PANEL = fileURLToPath(new URL('.', import.meta.url))
const SRC = resolve(PANEL, '..')

/** Where each source file under the panel is, tests and fixtures left out, by its path from `src/` with no extension. */
const FILES = new Map<string, string>()

function collect(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'fixtures') collect(path)
    } else if (/\.tsx?$/.test(entry.name) && !/\.(test|check)\.tsx?$/.test(entry.name)) {
      FILES.set(relative(SRC, path).replaceAll('\\', '/').replace(/\.tsx?$/, ''), path)
    }
  }
}
collect(PANEL)

/** The code of a module with its comments taken out, so a word in a comment is no import. */
function code(file: string): string {
  return readFileSync(FILES.get(file) ?? file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

/** What a module imports, type imports and re-exports included: the addresses as written, and where a relative one leads from `src/`. */
function imports(file: string): { from: string; target: string }[] {
  const text = code(file)
  const written = [
    ...[...text.matchAll(/\b(?:import|export)\s+[\w*{}\s,$]+?\s*from\s*'([^']+)'/g)].map((match) => match[1]),
    ...[...text.matchAll(/\bimport\s*'([^']+)'/g)].map((match) => match[1]),
    ...[...text.matchAll(/\bimport\(\s*'([^']+)'\s*\)/g)].map((match) => match[1])
  ]
  return written.map((from) => ({ from, target: from.startsWith('.') ? relative(SRC, resolve(SRC, dirname(file), from)).replaceAll('\\', '/') : from }))
}

const ALL = [...FILES.keys()]
/** What draws: the shell, the views, the segments and the blocks they share. A kind of panel has its own. */
const isView = (file: string): boolean => /^panel\/(panel|ui|views\/.+|segments\/.+)$/.test(file)
const isOrca = (from: string): boolean => from === 'orca' || from.startsWith('orca/')

test('finds the modules it checks', () => {
  assert.ok(ALL.includes('panel/state') && ALL.includes('panel/actions/note') && ALL.includes('panel/rules/tree'), ALL.join(' '))
  assert.ok(ALL.filter(isView).length >= 15, ALL.filter(isView).join(' '))
})

test('the state, the actions and the rules import nothing of Orca, a type included, and no view', () => {
  for (const file of ALL.filter((one) => !isView(one) && one !== 'panel/components-host')) {
    for (const { from, target } of imports(file)) {
      assert.ok(!isOrca(from), `${file} imports ${from}`)
      assert.ok(!isView(target) && target !== 'panel/components-host', `${file} imports the view ${from}`)
    }
  }
})

test('the host imports nothing', () => {
  assert.deepEqual(imports('panel/host'), [])
})

test('a view imports only the state, the actions, the rules, the readers, the protocol and what draws', () => {
  for (const file of ALL.filter(isView)) {
    for (const { from, target } of imports(file)) {
      const allowed =
        isOrca(from) ||
        target === 'panel/state' ||
        target === 'panel/components-host' ||
        target === 'protocol' ||
        target === 'panel/i18n' ||
        /^panel\/(actions|rules)\//.test(target) ||
        /^markdown\//.test(target) ||
        isView(target)
      assert.ok(allowed, `${file} imports ${from}`)
    }
  }
})

test('a view sets no atom: what it does from a handler is an action', () => {
  for (const file of ALL.filter(isView)) {
    const text = code(file)
    assert.ok(!/\bset\s*\(/.test(text), `${file} calls set`)
    for (const match of text.matchAll(/\bimport\s+(?:type\s+)?\{([^}]*)\}\s*from\s*'orca'/g)) {
      assert.ok(!/(^|,)\s*(?:set|update)\s*(,|$)/.test(match[1]), `${file} imports set or update from orca`)
    }
  }
})
