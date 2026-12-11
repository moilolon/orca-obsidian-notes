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
function strip(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

/** One import of a module: how it was written (`clause`, as between the keyword and `from`) and where it leads. */
type Import = { from: string; target: string; clause: string }

/**
 * Every way a module reaches another, in either quote: `import … from`, a bare `import`,
 * `export … from` (a re-export, `export * as` included), `import()` and `require()`. `file` is the
 * module's path from `src/`, which a relative address is worked out from.
 */
function importsOf(text: string, file: string): Import[] {
  const code = strip(text)
  const found: { from: string; clause: string }[] = [
    ...[...code.matchAll(/\b(?:import|export)\s+([\w*{}\s,$]+?)\s*\bfrom\s*(['"])([^'"]+)\2/g)].map((m) => ({ from: m[3], clause: m[1] })),
    ...[...code.matchAll(/\bimport\s*(['"])([^'"]+)\1/g)].map((m) => ({ from: m[2], clause: '' })),
    ...[...code.matchAll(/\b(?:import|require)\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g)].map((m) => ({ from: m[2], clause: '(dynamic)' }))
  ]
  return found.map(({ from, clause }) => ({ from, clause, target: from.startsWith('.') ? relative(SRC, resolve(SRC, dirname(file), from)).replaceAll('\\', '/') : from }))
}

const isOrca = (from: string): boolean => from === 'orca' || from.startsWith('orca/')
/** What draws: the shell, the views, the segments and the blocks they share. A kind of panel has its own. */
const isView = (file: string): boolean => /^panel\/(panel|ui|views\/.+|segments\/.+)$/.test(file)

/** What a view may take from Orca: the components it draws with, `read` and `env` (the language and theme), and three types. Nothing that sets an atom, makes one or reaches the worker. */
const DRAWS = new Set([
  'Badge', 'Box', 'Button', 'Callout', 'Code', 'EmptyState', 'Heading', 'IconButton', 'Image', 'Input', 'KeyValue', 'Link', 'List', 'ListItem', 'Markdown', 'Row', 'Select', 'Separator', 'Skeleton', 'Spinner', 'Stack', 'Switch', 'Text', 'Toolbar', 'Tree',
  'read', 'env', 'OrcaNode', 'PanelContext', 'TreeItem'
])

/** What is wrong with the imports of a module of the state, the actions or the rules. */
export function stateViolations(text: string, file: string): string[] {
  const problems: string[] = []
  for (const { from, target } of importsOf(text, file)) {
    if (isOrca(from)) problems.push(`imports ${from}`)
    if (isView(target) || target === 'panel/components-host') problems.push(`imports the view ${from}`)
  }
  return problems
}

/** What is wrong with a view: what it imports, and any way it could change an atom. */
export function viewViolations(text: string, file: string): string[] {
  const problems: string[] = []
  for (const { from, target, clause } of importsOf(text, file)) {
    if (isOrca(from)) {
      // Only `import { … } from 'orca'` by the names the allow-list has: no namespace, no default, no re-export, no import().
      const named = /^(?:type\s+)?\{([^}]*)\}$/.exec(clause)
      const kind = clause === '(dynamic)' ? 'dynamically' : ''
      if (from !== 'orca' || !named) problems.push(`takes ${from} ${kind || `as "${clause}"`}`.trim())
      else
        for (const part of named[1].split(',')) {
          // `a as b` is a, whatever it is called here.
          const name = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]
          if (name && !DRAWS.has(name)) problems.push(`imports ${name} from orca`)
        }
      continue
    }
    const allowed = target === 'panel/state' || target === 'panel/components-host' || target === 'protocol' || /^panel\/(actions|rules)\//.test(target) || /^markdown\//.test(target) || isView(target)
    if (!allowed) problems.push(`imports ${from}`)
  }
  if (/\b(?:set|update)\s*\(/.test(strip(text))) problems.push('calls set or update')
  return problems
}

test('finds the modules it checks', () => {
  const all = [...FILES.keys()]
  assert.ok(all.includes('panel/state') && all.includes('panel/actions/note') && all.includes('panel/rules/tree'), all.join(' '))
  assert.ok(all.filter(isView).length >= 15, all.filter(isView).join(' '))
})

test('the state, the actions and the rules import nothing of Orca, a type included, and no view', () => {
  for (const [file, path] of FILES) {
    if (isView(file) || file === 'panel/components-host') continue
    assert.deepEqual(stateViolations(readFileSync(path, 'utf8'), file), [], file)
  }
})

test('the host imports nothing', () => {
  assert.deepEqual(importsOf(readFileSync(FILES.get('panel/host') ?? '', 'utf8'), 'panel/host'), [])
})

test('a view imports only the state, the actions, the rules, the readers, the protocol and what draws, and sets no atom', () => {
  for (const [file, path] of FILES) {
    if (isView(file)) assert.deepEqual(viewViolations(readFileSync(path, 'utf8'), file), [], file)
  }
})

test('the checks see an import in every form', () => {
  const view = (line: string) => viewViolations(`/** x */\n${line}\n`, 'panel/views/notes')
  const state = (line: string) => stateViolations(`/** x */\n${line}\n`, 'panel/state')
  // Double quotes, static and dynamic.
  assert.ok(state(`import type { TreeItem as T } from "orca"`).length > 0)
  assert.ok(state(`const m = import("orca")`).length > 0)
  assert.ok(state(`const m = require("orca")`).length > 0)
  assert.ok(view(`import { set } from "orca"`).length > 0)
  assert.ok(view(`const m = await import("orca")`).length > 0)
  // Re-exports, a bare import, a multi-line list.
  assert.ok(state(`export { atom } from 'orca'`).length > 0)
  assert.ok(state(`export * as o from 'orca'`).length > 0)
  assert.ok(state(`import 'orca'`).length > 0)
  assert.ok(state(`import {\n  read,\n  set\n} from 'orca'`).length > 0)
  // `set` under another name, `update` through a namespace, a default import, the worker through Orca.
  assert.ok(view(`import { set as put } from 'orca'\nput(a, 1)`).length > 0)
  assert.ok(view(`import * as O from 'orca'\nO.update(a, (x) => x)`).length > 0)
  assert.ok(view(`import O from 'orca'`).length > 0)
  assert.ok(view(`import { plugin } from 'orca'`).length > 0)
  assert.ok(view(`import { atom } from 'orca'`).length > 0)
  assert.ok(view(`export { set } from 'orca'`).length > 0)
  // A view that reaches the host, the plugin or the worker.
  assert.ok(view(`import { read } from '../host'`).length > 0)
  assert.ok(view(`import { plugin } from '../plugin'`).length > 0)
  assert.ok(view(`import { tickTask } from "../../worker/tick"`).length > 0)
  // What is allowed, and a word in a comment is no import.
  assert.deepEqual(view(`import { Box, read, type OrcaNode, env as e } from 'orca'\nimport { guarded } from '../state'\nimport { tickTask } from '../actions/note'`), [])
  assert.deepEqual(view(`// import { set } from 'orca'\n/* import * as O from "orca" */`), [])
  assert.deepEqual(state(`import { read } from './host'\nimport type { TreeItem } from '../protocol'`), [])
})
