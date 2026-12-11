/*
 * The door of `host.ts`, held: what the state, the actions, the rules and the views may import, and
 * what a module a view may import can hand it.
 *
 * Each file is read as the language reads it, by a tokenizer of this test's own: strings in the
 * three quotes with their escapes worked out, templates with `${}` inside them, comments, regular
 * expressions and, in a `.tsx` file, elements. Imports, re-exports, `import()` and `require()` are
 * then read from the tokens, however they are spaced or spelled. Where the tokenizer cannot be sure
 * of a file (a `/` right after a `}`, a `<T>(` in a `.tsx` file, a string that does not end), the
 * file fails instead of being read wrong. Beside the reading, the modules a view may import are
 * loaded and their exports compared, by identity, with what sets an atom or reaches the worker.
 *
 * TypeScript 7's own parser runs in its native binary, behind an API it calls unstable, so the test
 * does not use it.
 */
import * as orca from 'orca'
import { assert, test } from 'orca/testing'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import './components-host'
import * as host from './host'
import { plugin } from './plugin'

const PANEL = fileURLToPath(new URL('.', import.meta.url))
const SRC = resolve(PANEL, '..')

/** A module by its path from `src/`, without `.ts` or `.tsx`; any other ending is kept. */
const keyOf = (path: string): string => relative(SRC, path).replaceAll('\\', '/').replace(/\.tsx?$/, '')
/** What a loader may run: TypeScript and JavaScript, in every ending they have. */
const CODE = /\.[cm]?[jt]sx?$/
/** The panel's invented vault, which holds no module: the one folder the test does not read. */
const VAULT_FIXTURES = resolve(PANEL, 'fixtures')

/** Every module under `dir`, of any ending a loader runs, tests and checks left out. */
function sources(dir: string, into: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name)
    if (entry.isDirectory()) {
      if (path !== VAULT_FIXTURES) sources(path, into)
    } else if (CODE.test(entry.name) && !/\.(test|check)\.[cm]?[jt]sx?$/.test(entry.name)) into.push(path)
  }
  return into
}
const byKey = (paths: string[]): Map<string, string> => new Map(paths.map((path) => [keyOf(path), path]))
const PANEL_DIR = resolve(SRC, 'panel')
/** Every module the test reads, as found on disk. */
const FOUND = [...sources(PANEL_DIR), ...sources(resolve(SRC, 'markdown')), resolve(SRC, 'protocol.ts')]
/** The panel's modules. */
const FILES = byKey(FOUND.filter((path) => path.startsWith(PANEL_DIR)))
/** The readers and the protocol, which a view may import too. */
const SHARED = byKey(FOUND.filter((path) => !path.startsWith(PANEL_DIR)))
/** Every file the test reads. A relative import of a module it checks leads to one of them, or fails. */
const READ = new Set(FOUND)

/** The endings a loader may add to an address, or put in place of a `.js` one. */
const ENDINGS = ['.ts', '.tsx', '.mts', '.cts', '.d.ts', '.js', '.jsx', '.mjs', '.cjs', '.json']
/** Every file a relative address may lead to from the module `file` (by its key), as a loader or TypeScript could find it. */
function filesAt(from: string, file: string): string[] {
  const base = resolve(SRC, dirname(file), from.replace(/[?#].*$/s, ''))
  const stem = base.replace(/\.[cm]?jsx?$/, '')
  const candidates = new Set([base, ...ENDINGS.flatMap((ending) => [base + ending, stem + ending, join(base, `index${ending}`)])])
  return [...candidates].filter((path) => {
    try {
      return statSync(path).isFile()
    } catch {
      return false
    }
  })
}

// ---------------------------------------------------------------------------------------------
// The tokenizer

type Token = {
  kind: 'name' | 'string' | 'template' | 'number' | 'regex' | 'punct' | 'jsx' | 'reference'
  /** A name with its escapes worked out, a string's value, a punctuator, the path of a `/// <reference>`; empty for the rest. */
  value: string
  at: number
  /** A name after `.` or `?.`: a property, whatever it is called. */
  property?: boolean
  /** A `)` that closes `if (…)`, `while (…)`, `for (…)` or `with (…)`; a `++`, `--` or `!` after what it applies to; an `of` inside `for (…)`. */
  flag?: boolean | null
}

/** A file the tokenizer cannot be sure of. */
class Unreadable extends Error {}

const LINE_BREAK = /[\n\r\u2028\u2029]/
const NAME = /(?:[$_#\p{ID_Start}]|\\u[\da-fA-F]{4}|\\u\{[\da-fA-F]+\})(?:[$\u200C\u200D\p{ID_Continue}]|\\u[\da-fA-F]{4}|\\u\{[\da-fA-F]+\})*/uy
const JSX_NAME = /[$_\p{ID_Start}][$\-:.\p{ID_Continue}]*/uy
const NUMBER = /(?:0[xXoObB][\da-fA-F_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?)n?/y
const PUNCTUATORS = ['>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??=', '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '%=', '&=', '|=', '^=', '**', '<<', '>>', ...'{}()[];,<>+-*%&|^!~?:=.@']
/** The words after which an expression starts, so that a `/` begins a regular expression and a `<` an element. `of` is one only inside `for (…)`. */
const BEFORE_EXPRESSION = new Set(['return', 'typeof', 'instanceof', 'in', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await', 'extends', 'default'])
const CONTROL = new Set(['if', 'while', 'for', 'with'])
const SIMPLE_ESCAPES = new Map([['n', '\n'], ['t', '\t'], ['r', '\r'], ['b', '\b'], ['f', '\f'], ['v', '\v']])

const lineAt = (text: string, at: number): number => text.slice(0, at).split('\n').length

/** The tokens of a module, comments left out; a `.tsx` file is read with its elements. */
function tokenize(text: string, jsx: boolean): Token[] {
  const tokens: Token[] = []
  let i = 0
  const fail = (why: string): never => {
    throw new Unreadable(`${why}, line ${lineAt(text, i)}`)
  }

  /** Skips spaces and comments, and says whether a line ended on the way. A `/// <reference>` is kept as a token. */
  function trivia(): boolean {
    let broke = false
    while (i < text.length) {
      const c = text[i]
      if (/\s/u.test(c)) {
        if (LINE_BREAK.test(c)) broke = true
        i++
      } else if (text.startsWith('//', i)) {
        let end = i
        while (end < text.length && !LINE_BREAK.test(text[end])) end++
        const reference = /^\/\/\/\s*<reference\s+(?:path|types)\s*=\s*(["'])(.*?)\1/.exec(text.slice(i, end))
        if (reference) tokens.push({ kind: 'reference', value: reference[2], at: i })
        i = end
      } else if (text.startsWith('/*', i)) {
        const end = text.indexOf('*/', i + 2)
        if (end < 0) fail('a comment that does not end')
        if (LINE_BREAK.test(text.slice(i, end))) broke = true
        i = end + 2
      } else break
    }
    return broke
  }

  /** What the escape at `i` stands for, or null when a string may not hold it. */
  function escape(): string | null {
    const c = text[i + 1]
    if (c === undefined) return fail('a backslash at the end')
    if (c === '\r' && text[i + 2] === '\n') {
      i += 3
      return ''
    }
    if (LINE_BREAK.test(c)) {
      i += 2
      return ''
    }
    const simple = SIMPLE_ESCAPES.get(c)
    if (simple !== undefined) {
      i += 2
      return simple
    }
    if (c === '0' && !/\d/.test(text[i + 2] ?? '')) {
      i += 2
      return '\0'
    }
    if (/\d/.test(c)) {
      i += 2
      return null
    }
    if (c === 'x' || c === 'u') {
      const hex = (c === 'x' ? /^[\da-fA-F]{2}/ : /^(?:\{([\da-fA-F]+)\}|[\da-fA-F]{4})/).exec(text.slice(i + 2, i + 12))
      if (!hex) {
        i += 2
        return null
      }
      i += 2 + hex[0].length
      const point = parseInt(hex[1] ?? hex[0], 16)
      return point > 0x10ffff ? null : String.fromCodePoint(point)
    }
    i += 2
    return c
  }

  function string(quote: string): void {
    const at = i++
    let value = ''
    for (;;) {
      const c = text[i]
      if (c === undefined || c === '\n' || c === '\r') fail('a string that does not end')
      if (c === quote) break
      if (c === '\\') {
        const escaped = escape()
        if (escaped === null) fail('an escape a string may not hold')
        value += escaped
      } else {
        value += c
        i++
      }
    }
    i++
    tokens.push({ kind: 'string', value, at })
  }

  /** A template: a string when it has no `${}`, else a template whose parts follow it as tokens. */
  function template(): Token {
    const token: Token = { kind: 'template', value: '', at: i++ }
    tokens.push(token)
    let cooked: string | null = ''
    let parts = false
    for (;;) {
      const c = text[i]
      if (c === undefined) fail('a template that does not end')
      if (c === '`') break
      if (c === '$' && text[i + 1] === '{') {
        i += 2
        parts = true
        code(true)
      } else if (c === '\\') {
        const escaped = escape()
        cooked = escaped === null || cooked === null ? null : cooked + escaped
      } else {
        if (c === '\r' && text[i + 1] === '\n') i++
        if (cooked !== null) cooked += c === '\r' ? '\n' : c
        i++
      }
    }
    i++
    if (!parts && cooked !== null) {
      token.kind = 'string'
      token.value = cooked
    }
    return token
  }

  function regex(): Token {
    const at = i++
    let inClass = false
    for (;;) {
      const c = text[i]
      if (c === undefined || LINE_BREAK.test(c)) fail('a regular expression that does not end')
      if (c === '\\') {
        if (LINE_BREAK.test(text[i + 1] ?? '\n')) fail('a regular expression that does not end')
        i += 2
        continue
      }
      i++
      // Where a literal ends does not depend on its flags: a class ends at its first `]`, `v` or not.
      if (c === '[') inClass = true
      else if (c === ']') inClass = false
      else if (c === '/' && !inClass) break
    }
    while (/[$\p{ID_Continue}]/u.test(text[i] ?? '')) i++
    const token: Token = { kind: 'regex', value: '', at }
    tokens.push(token)
    return token
  }

  function jsxName(): void {
    JSX_NAME.lastIndex = i
    if (!JSX_NAME.exec(text)) fail('an element the test cannot read')
    i = JSX_NAME.lastIndex
  }

  /** An element, from just after its `<`. */
  function element(): void {
    trivia()
    if (text[i] === '>') {
      i++
      children()
      return
    }
    jsxName()
    for (;;) {
      trivia()
      if (text.startsWith('/>', i)) {
        i += 2
        return
      }
      if (text[i] === '>') {
        i++
        // `<T>(x: T) => T` is a generic function type, which a `.tsx` file may hold where a type goes.
        if (/^\s*\(/.test(text.slice(i, i + 80))) fail('a `<…>(` the test cannot tell from a generic function type')
        children()
        return
      }
      if (text[i] === '{') {
        i++
        code(true)
        continue
      }
      jsxName()
      trivia()
      if (text[i] !== '=') continue
      i++
      trivia()
      const c = text[i]
      if (c === '"' || c === "'") {
        const end = text.indexOf(c, i + 1)
        if (end < 0) fail('an attribute that does not end')
        i = end + 1
      } else if (c === '{') {
        i++
        code(true)
      } else if (c === '<') {
        i++
        element()
      } else fail('an attribute the test cannot read')
    }
  }

  /** What an element holds, up to and with its closing tag. */
  function children(): void {
    for (;;) {
      const c = text[i]
      if (c === undefined) fail('an element that does not end')
      if (c === '{') {
        i++
        code(true)
      } else if (c === '<') {
        i++
        trivia()
        if (text[i] === '/') {
          i++
          trivia()
          if (text[i] !== '>') jsxName()
          trivia()
          if (text[i] !== '>') fail('a closing tag the test cannot read')
          i++
          return
        }
        element()
      } else i++
    }
  }

  /** Code, to the end of the file or, `nested`, to the `}` that closes it (a template's `${`, an element's `{`). */
  function code(nested: boolean): void {
    const open: { char: string; control: boolean; loop: boolean }[] = []
    let prev: Token | null = null
    let beforePrev: Token | null = null
    const push = (token: Token): void => {
      tokens.push(token)
      beforePrev = prev
      prev = token
    }
    /** Whether `token` ends an expression, so that a `/` after it divides and a `<` compares; null when that cannot be told. */
    const ends = (token: Token | null): boolean | null => {
      if (!token) return false
      if (token.kind === 'name') return token.property || (token.value === 'of' ? !token.flag : !BEFORE_EXPRESSION.has(token.value))
      if (token.kind !== 'punct') return true
      if (token.value === ')') return !token.flag
      if (token.value === ']') return true
      if (token.value === '}') return null
      if (token.value === '++' || token.value === '--' || token.value === '!') return token.flag ?? null
      return false
    }
    const ended = (): boolean => ends(prev) ?? fail('a `/` or `<` after `}` or after an operator the test cannot place, which may start a regular expression or an element: add parentheses')

    for (;;) {
      const broke = trivia()
      const at = i
      const c = text[i]
      if (c === undefined) {
        if (nested || open.length) fail('the file ends inside a bracket, a template or an element')
        return
      }
      if (c === '"' || c === "'") {
        string(c)
        push(tokens.pop()!)
        continue
      }
      if (c === '`') {
        const token = template()
        beforePrev = prev
        prev = token
        continue
      }
      if (/\d/.test(c) || (c === '.' && /\d/.test(text[i + 1] ?? ''))) {
        NUMBER.lastIndex = i
        NUMBER.exec(text)
        i = NUMBER.lastIndex
        if (/[$\p{ID_Continue}]/u.test(text[i] ?? '')) fail('a number the test cannot read')
        push({ kind: 'number', value: '', at })
        continue
      }
      NAME.lastIndex = i
      const name = NAME.exec(text)
      if (name) {
        i = NAME.lastIndex
        const value = name[0].replace(/\\u\{([\da-fA-F]+)\}|\\u([\da-fA-F]{4})/g, (_all, braced?: string, four?: string) => String.fromCodePoint(parseInt(braced ?? four ?? '', 16)))
        const property = prev?.kind === 'punct' && (prev.value === '.' || prev.value === '?.')
        push({ kind: 'name', value, at, property, flag: value === 'of' && open.at(-1)?.loop === true })
        continue
      }
      if (c === '/') {
        if (ended()) {
          const value = text[i + 1] === '=' ? '/=' : '/'
          i += value.length
          push({ kind: 'punct', value, at })
        } else {
          const token = regex()
          beforePrev = prev
          prev = token
        }
        continue
      }
      if (c === '<' && jsx && !ended()) {
        // An element, unless it is the `<T,>` or `<T extends …>` of a generic arrow function.
        i++
        trivia()
        JSX_NAME.lastIndex = i
        const tag = text[i] === '>' ? '' : JSX_NAME.exec(text)?.[0]
        if (tag !== undefined) {
          if (tag) {
            i = JSX_NAME.lastIndex
            trivia()
          }
          const parameters = tag !== '' && (text[i] === ',' || /^extends(?![$\p{ID_Continue}])/u.test(text.slice(i, i + 8)))
          i = at + 1
          if (!parameters) {
            push({ kind: 'jsx', value: '', at })
            element()
            continue
          }
        }
        i = at
      }
      const value = PUNCTUATORS.find((p) => text.startsWith(p, i) && !(p === '?.' && /\d/.test(text[i + 2] ?? '')))
      if (!value) return fail(`a character the test cannot read (${JSON.stringify(c)})`)
      i += value.length
      const token: Token = { kind: 'punct', value, at }
      if (value === '(') {
        const keyword = prev?.kind === 'name' && !prev.property ? prev.value : ''
        const loop = keyword === 'for' || (keyword === 'await' && beforePrev?.kind === 'name' && beforePrev.value === 'for')
        open.push({ char: '(', control: CONTROL.has(keyword) || loop, loop })
      } else if (value === '[' || value === '{') {
        open.push({ char: value, control: false, loop: false })
      } else if (value === ')' || value === ']' || value === '}') {
        const top = open.pop()
        if (!top) {
          if (value === '}' && nested) return
          fail(`a ${value} that closes nothing`)
        }
        if (top?.char !== ({ ')': '(', ']': '[', '}': '{' } as Record<string, string>)[value]) fail('brackets that do not match')
        if (value === ')') token.flag = top?.control
      } else if (value === '++' || value === '--' || value === '!') {
        // After what it applies to, on the same line: `a++`, `a!`. Otherwise it applies to what follows.
        const after = ends(prev)
        token.flag = broke ? false : after
      }
      push(token)
    }
  }

  if (text.startsWith('#!')) while (i < text.length && !LINE_BREAK.test(text[i])) i++
  code(false)
  return tokens
}

// ---------------------------------------------------------------------------------------------
// What a module imports and re-exports, read from its tokens

type Binding = { name: string; local: string; type: boolean }
/** How a module reaches another: a declaration, a bare `import 'x'`, `import()`, `require()`, a `/// <reference>`, or a `declare module 'x'`. */
type How = 'static' | 'bare' | 'dynamic' | 'require' | 'reference' | 'declare'
type Import = {
  from: string
  /** The module from `src/`, with no extension, for a relative address; the address itself otherwise. */
  target: string
  how: How
  /** `import type …`: nothing of it is there when the code runs. */
  type: boolean
  names: Binding[]
  /** What holds the whole module: a namespace (`* as x`), or `*` for `import()` and `require()`. */
  whole: string | null
  line: number
  /** The tokens of the declaration, first and last. */
  span: [number, number]
}
type Reexport = { from: string; target: string; type: boolean; star: boolean; names: Binding[]; line: number }
type Reading = { tokens: Token[]; imports: Import[]; reexports: Reexport[]; problems: string[]; line: (token: number) => number }

/** A module as the language reads it: what it imports and re-exports, and what could not be read. */
function read(text: string, file: string, jsx: boolean): Reading {
  const imports: Import[] = []
  const reexports: Reexport[] = []
  const problems: string[] = []
  let tokens: Token[] = []
  try {
    tokens = tokenize(text, jsx)
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error
    problems.push(`cannot be read: ${error.message}`)
  }
  const line = (k: number): number => lineAt(text, tokens[k]?.at ?? text.length)
  /** The module a relative address leads to, by its key; a problem when that is not exactly one file the test reads. */
  const target = (from: string, k: number): string => {
    if (!from.startsWith('.')) return from
    const found = filesAt(from, file)
    const where = `imports ${from} (line ${line(k)})`
    if (!found.length) problems.push(`${where}, which leads to no file`)
    else if (found.length > 1) problems.push(`${where}, which could lead to ${found.length} files`)
    else if (!READ.has(found[0])) problems.push(`${where}, which leads to ${keyOf(found[0])}, a file the test does not read`)
    return found.length === 1 ? keyOf(found[0]) : relative(SRC, resolve(SRC, dirname(file), from)).replaceAll('\\', '/')
  }
  const punct = (k: number, value: string): boolean => tokens[k]?.kind === 'punct' && tokens[k].value === value
  const word = (k: number, value?: string): boolean => tokens[k]?.kind === 'name' && !tokens[k].property && (value === undefined || tokens[k].value === value)
  const text_ = (k: number): boolean => tokens[k]?.kind === 'string'
  class Broken extends Error {}
  const expect = (ok: boolean): void => {
    if (!ok) throw new Broken()
  }

  /** `{ a, b as c, type d, "e" as f }` from its `{`; the index after its `}`. */
  function specifiers(j: number, into: Binding[]): number {
    j++
    while (!punct(j, '}')) {
      let type = false
      if (word(j, 'type') && (text_(j + 1) || tokens[j + 1]?.kind === 'name')) {
        // `type as` alone or `type as as x` import `as` as a type; `type as x` imports `type` as x.
        type = tokens[j + 1].value !== 'as' || word(j + 2, 'as') || punct(j + 2, ',') || punct(j + 2, '}')
        if (type) j++
      }
      expect(tokens[j]?.kind === 'name' || text_(j))
      const name = tokens[j].value
      let local = name
      j++
      if (word(j, 'as')) {
        expect(tokens[j + 1]?.kind === 'name' || text_(j + 1))
        local = tokens[j + 1].value
        j += 2
      }
      into.push({ name, local, type })
      if (punct(j, ',')) j++
      else expect(punct(j, '}'))
    }
    return j + 1
  }

  function importAt(k: number): void {
    let j = k + 1
    let type = false
    if (word(j, 'type') && (punct(j + 1, '{') || punct(j + 1, '*') || (tokens[j + 1]?.kind === 'name' && !(tokens[j + 1].value === 'from' && text_(j + 2))))) {
      type = true
      j++
    }
    if (word(j, 'defer') && punct(j + 1, '*')) j++
    const record = (from: string, how: How, names: Binding[], whole: string | null, end: number): void => {
      imports.push({ from, target: target(from, k), how, type, names, whole, line: line(k), span: [k, end] })
    }
    if (text_(j)) return record(tokens[j].value, 'bare', [], null, j)
    if (tokens[j]?.kind === 'name' && punct(j + 1, '=')) {
      // `import x = require('m')`; `import x = A.B` names no module.
      if (word(j + 2, 'require') && punct(j + 3, '(') && text_(j + 4) && punct(j + 5, ')')) record(tokens[j + 4].value, 'require', [], tokens[j].value, j + 5)
      return
    }
    const names: Binding[] = []
    let whole: string | null = null
    if (tokens[j]?.kind === 'name' && (punct(j + 1, ',') || (word(j + 1, 'from') && text_(j + 2)))) {
      names.push({ name: 'default', local: tokens[j].value, type })
      j++
      if (punct(j, ',')) j++
    }
    if (punct(j, '*')) {
      expect(word(j + 1, 'as') && tokens[j + 2]?.kind === 'name')
      whole = tokens[j + 2].value
      j += 3
    } else if (punct(j, '{')) {
      j = specifiers(j, names)
    }
    expect(word(j, 'from') && text_(j + 1))
    record(tokens[j + 1].value, 'static', names.map((n) => ({ ...n, type: n.type || type })), whole, j + 1)
  }

  function exportAt(k: number): void {
    let j = k + 1
    let type = false
    if (word(j, 'type') && (punct(j + 1, '{') || punct(j + 1, '*'))) {
      type = true
      j++
    }
    if (punct(j, '=')) {
      problems.push(`export = (line ${line(k)})`)
      return
    }
    const names: Binding[] = []
    let star = false
    if (punct(j, '*')) {
      star = true
      j++
      if (word(j, 'as')) {
        expect(tokens[j + 1]?.kind === 'name' || text_(j + 1))
        names.push({ name: '*', local: tokens[j + 1].value, type })
        j += 2
      }
      expect(word(j, 'from') && text_(j + 1))
    } else if (punct(j, '{')) {
      j = specifiers(j, names)
      // Without `from` it exports names of its own, which `passOnViolations` reads where they are used.
      if (!(word(j, 'from') && text_(j + 1))) return
    } else return
    const from = tokens[j + 1].value
    reexports.push({ from, target: target(from, k), type, star, names: names.map((n) => ({ ...n, type: n.type || type })), line: line(k) })
  }

  for (let k = 0; k < tokens.length; k++) {
    const token = tokens[k]
    if (token.kind === 'reference') {
      imports.push({ from: token.value, target: target(token.value, k), how: 'reference', type: true, names: [], whole: null, line: line(k), span: [k, k] })
      continue
    }
    if (token.kind !== 'name' || token.property) continue
    // A key of an object: `{ import: … }`.
    if (punct(k + 1, ':') && (punct(k - 1, '{') || punct(k - 1, ','))) continue
    try {
      if ((token.value === 'import' || token.value === 'require') && punct(k + 1, '(')) {
        if (text_(k + 2) && (punct(k + 3, ')') || punct(k + 3, ','))) {
          const from = tokens[k + 2].value
          imports.push({ from, target: target(from, k), how: token.value === 'import' ? 'dynamic' : 'require', type: false, names: [], whole: '*', line: line(k), span: [k, k + 3] })
        } else problems.push(`${token.value}() of something that is not a string (line ${line(k)})`)
      } else if (token.value === 'import' && !punct(k + 1, '.')) {
        importAt(k)
      } else if (token.value === 'export') {
        exportAt(k)
      } else if (token.value === 'module' && word(k - 1, 'declare') && text_(k + 1)) {
        const from = tokens[k + 1].value
        imports.push({ from, target: target(from, k), how: 'declare', type: true, names: [], whole: null, line: line(k), span: [k, k + 1] })
      }
    } catch (error) {
      if (!(error instanceof Broken)) throw error
      problems.push(`an ${token.value} the test cannot read (line ${line(k)})`)
    }
  }
  return { tokens, imports, reexports, problems, line }
}

/** Whether the tokens from `k` call what comes before them: `(`, `?.(`, or `<…>(`. */
function calls(tokens: Token[], k: number): boolean {
  const is = (j: number, value: string): boolean => tokens[j]?.kind === 'punct' && tokens[j].value === value
  if (is(k, '<')) {
    // The type arguments, to the `>` that closes them; a type literal inside may hold `;`.
    let depth = 0
    let inner = 0
    for (let j = k; j < tokens.length && j < k + 200; j++) {
      const value = tokens[j].kind === 'punct' ? tokens[j].value : ''
      if (value === '{' || value === '(' || value === '[') inner++
      else if (value === '}' || value === ')' || value === ']') inner--
      else if (inner === 0 && value === ';') return false
      else if (inner === 0) depth += value === '<' ? 1 : value === '>' ? -1 : value === '>>' ? -2 : value === '>>>' ? -3 : 0
      if (inner < 0) return false
      if (depth <= 0 && inner === 0) return calls(tokens, j + 1)
    }
    return false
  }
  return is(k, '(') || (is(k, '?.') && is(k + 1, '('))
}

/** The global objects, among them the `orca` a page is given, which reach the runtime with no import. */
const GLOBALS = new Set(['orca', 'globalThis', 'window', 'self'])
/** What may stand before a `function` or `class` that declares a name, back to the start of its statement. */
const DECLARATION_WORDS = new Set(['async', 'export', 'default'])

/**
 * Where a local of one of `names` hides the global of that name: from the bracket that holds a
 * `const`, `let`, `var`, `function` or `class` statement declaring it to the bracket's end, or
 * the whole file for one at the top or an import. Narrower than the language's scope when in
 * doubt (a `var` is taken to end with its block, a parameter or a destructured name declares
 * nothing here, nor does a `declare`), so a global is never taken for a local.
 */
function hidden(reading: Reading, names: Set<string>): Map<string, [number, number][]> {
  const { tokens } = reading
  const ranges = new Map<string, [number, number][]>()
  const add = (name: string, range: [number, number]): void => {
    ranges.set(name, [...(ranges.get(name) ?? []), range])
  }
  for (const { names: bindings, whole } of reading.imports) {
    for (const local of [...bindings.map((b) => b.local), whole ?? '']) if (names.has(local)) add(local, [-1, tokens.length])
  }
  // The innermost bracket around each token, and where each bracket closes.
  const around: number[] = []
  const closes = new Map<number, number>()
  const open: number[] = []
  tokens.forEach((token, k) => {
    around[k] = open.at(-1) ?? -1
    if (token.kind !== 'punct') return
    if (token.value === '(' || token.value === '[' || token.value === '{') open.push(k)
    else if (token.value === ')' || token.value === ']' || token.value === '}') closes.set(open.pop() ?? -1, k)
  })
  const word = (k: number, value?: string): boolean => tokens[k]?.kind === 'name' && !tokens[k].property && (value === undefined || tokens[k].value === value)
  tokens.forEach((token, k) => {
    if (!word(k) || !names.has(token.value)) return
    let declares = (word(k - 1, 'const') || word(k - 1, 'let') || word(k - 1, 'var')) && !word(k - 2, 'declare')
    if (word(k - 1, 'function') || word(k - 1, 'class')) {
      let j = k - 2
      while (word(j) && DECLARATION_WORDS.has(tokens[j].value)) j--
      declares = j < 0 || (tokens[j].kind === 'punct' && (tokens[j].value === ';' || tokens[j].value === '{' || tokens[j].value === '}'))
    }
    if (!declares) return
    const start = around[k]
    add(token.value, start < 0 ? [-1, tokens.length] : [start, closes.get(start) ?? tokens.length])
  })
  return ranges
}

/**
 * What goes around the imports: `eval` and the `Function` constructor, which run code no reader
 * sees, a property named `constructor` (`read.constructor` is the `Function` constructor), and the
 * global objects, but where a local of that name hides them, or after `typeof`.
 */
function bypasses(reading: Reading): string[] {
  const { tokens } = reading
  const found: string[] = []
  const locals = hidden(reading, GLOBALS)
  tokens.forEach((token, k) => {
    if ((token.kind === 'string' && token.value === 'constructor') || (token.kind === 'name' && token.property && token.value === 'constructor')) {
      found.push(`reaches a constructor (line ${reading.line(k)})`)
      return
    }
    if (token.kind !== 'name' || token.property) return
    if (tokens[k + 1]?.kind === 'punct' && tokens[k + 1].value === ':' && tokens[k - 1]?.kind === 'punct' && (tokens[k - 1].value === '{' || tokens[k - 1].value === ',')) return
    const called = calls(tokens, k + 1) || (tokens[k - 1]?.kind === 'name' && tokens[k - 1].value === 'new')
    const afterTypeof = tokens[k - 1]?.kind === 'name' && tokens[k - 1].value === 'typeof'
    const global = GLOBALS.has(token.value) && !afterTypeof && !(locals.get(token.value) ?? []).some(([from, to]) => k > from && k < to)
    if (token.value === 'eval' || (token.value === 'Function' && called) || global) found.push(`uses ${token.value} (line ${reading.line(k)})`)
  })
  return found
}

// ---------------------------------------------------------------------------------------------
// The rules

const isOrca = (from: string): boolean => from === 'orca' || from.startsWith('orca/')
const isRelative = (from: string): boolean => from.startsWith('./') || from.startsWith('../')
/** What draws: the shell, the views, the segments and the blocks they share. A kind of panel has its own. */
const isView = (file: string): boolean => /^panel\/(panel|ui|views\/.+|segments\/.+)$/.test(file)
/** What a view may import, but for `components-host`, which it may import only for its effect. */
const viewMayImport = (target: string): boolean =>
  target === 'panel/state' || target === 'protocol' || /^panel\/(actions|rules)\//.test(target) || /^markdown\//.test(target) || isView(target)

/** What a view may take from Orca: the components it draws with, `read` and `env` (the language and theme), and three types. Nothing that sets an atom, makes one or reaches the worker. */
const DRAWS = new Set([
  'Badge', 'Box', 'Button', 'Callout', 'Code', 'EmptyState', 'Heading', 'IconButton', 'Image', 'Input', 'KeyValue', 'Link', 'List', 'ListItem', 'Markdown', 'Row', 'Select', 'Separator', 'Skeleton', 'Spinner', 'Stack', 'Switch', 'Text', 'Toolbar', 'Tree',
  'read', 'env', 'OrcaNode', 'PanelContext', 'TreeItem'
])

/** What sets an atom, makes one or reaches the worker, by the module it comes from: a module a view may import calls it and hands it on in no way. */
const POWERS: Record<string, Set<string>> = {
  'panel/host': new Set(['set', 'update', 'atom', 'derived', 'request', 'on', 'fillHost', 'bindPanelEnd']),
  'panel/plugin': new Set(['plugin']),
  orca: new Set(['set', 'update', 'atom', 'derived', 'plugin'])
}
/** What may be called on the plugin. */
const PLUGIN_CALLS = new Set(['request', 'on'])
const powersOf = (target: string): Set<string> | undefined => POWERS[target] ?? (isOrca(target) ? POWERS.orca : undefined)

const describe = (how: How, whole: string | null): string =>
  how === 'dynamic' || how === 'require' ? `with ${how === 'dynamic' ? 'import()' : 'require()'}` : how === 'static' && whole ? 'as a namespace' : how === 'static' ? 'as a default' : `by ${how}`

/** What is wrong with the imports of a module of the state, the actions or the rules: Orca, a type included, a view, or anything outside the panel's own modules, the readers and the protocol. */
export function stateViolations(text: string, file: string, jsx = false): string[] {
  const reading = read(text, file, jsx)
  const problems = [...reading.problems, ...bypasses(reading)]
  for (const { from, target, line } of [...reading.imports, ...reading.reexports]) {
    if (isOrca(from) || !isRelative(from)) problems.push(`imports ${from} (line ${line})`)
    else if (isView(target) || target === 'panel/components-host') problems.push(`imports the view ${from} (line ${line})`)
    else if (!/^panel\//.test(target) && !/^markdown\//.test(target) && target !== 'protocol') problems.push(`imports ${from}, outside the panel (line ${line})`)
  }
  return problems
}

/** What is wrong with a view: what it imports, and any way it could change an atom. */
export function viewViolations(text: string, file: string, jsx = true): string[] {
  const reading = read(text, file, jsx)
  const problems = [...reading.problems, ...bypasses(reading)]
  for (const { from, target, how, names, whole, line } of reading.imports) {
    if (isOrca(from)) {
      // Only `import { … } from 'orca'` by the names the allow-list has: no namespace, no default, no import().
      if (from !== 'orca' || how !== 'static' || whole || names.some((n) => n.name === 'default')) problems.push(`takes ${from} ${how === 'static' && !whole && !names.length ? 'as a default' : describe(how, whole)} (line ${line})`)
      else for (const { name } of names) if (!DRAWS.has(name)) problems.push(`imports ${name} from orca (line ${line})`)
    } else if (target === 'panel/components-host') {
      if (how !== 'bare') problems.push(`takes more of ${from} than its effect (line ${line})`)
    } else if (!viewMayImport(target) || !isRelative(from)) problems.push(`imports ${from} (line ${line})`)
  }
  for (const { from, target, line } of reading.reexports) {
    if (isOrca(from) || !viewMayImport(target) || !isRelative(from)) problems.push(`re-exports ${from} (line ${line})`)
  }
  const { tokens } = reading
  tokens.forEach((token, k) => {
    if (token.kind === 'name' && !token.property && (token.value === 'set' || token.value === 'update') && calls(tokens, k + 1)) problems.push(`calls ${token.value} (line ${reading.line(k)})`)
  })
  return problems
}

/**
 * What is wrong with a module a view may import, or one such a module may re-export: it hands on
 * what sets an atom or reaches the worker. It may call the host's `set`, `atom`, `request`… and the
 * plugin's `request` and `on`, where it imported them; it may not re-export them in any form, take
 * their module whole, or use them any other way (`export { set }`, `export const s = set`,
 * `{ set }`, `f(set)`, `plugin.request.bind(plugin)`). A function of its own that calls them is
 * what an action is, and is not looked into.
 */
export function passOnViolations(text: string, file: string, jsx = false): string[] {
  const reading = read(text, file, jsx)
  const problems = [...reading.problems]
  const held = new Map<string, 'function' | 'plugin'>()
  const inImports = new Set<number>()
  for (const { from, target, how, type, names, whole, line, span } of reading.imports) {
    for (let k = span[0]; k <= span[1]; k++) inImports.add(k)
    const powers = powersOf(target)
    if (!powers || type) continue
    if (whole || how === 'dynamic' || how === 'require') problems.push(`takes ${from} whole (line ${line})`)
    for (const { name, local, type: typeOnly } of names) {
      if (typeOnly) continue
      if (name === 'default') problems.push(`takes the default of ${from} (line ${line})`)
      else if (powers.has(name)) held.set(local, name === 'plugin' ? 'plugin' : 'function')
    }
  }
  for (const { from, target, type, star, names, line } of reading.reexports) {
    const powers = powersOf(target)
    if (!powers) continue
    if (star && !type && !names.length) problems.push(`re-exports all of ${from} (line ${line})`)
    for (const { name, type: typeOnly } of names) if (!typeOnly && (name === '*' || name === 'default' || powers.has(name))) problems.push(`re-exports ${name} of ${from} (line ${line})`)
  }
  const { tokens } = reading
  const punct = (k: number, value: string): boolean => tokens[k]?.kind === 'punct' && tokens[k].value === value
  tokens.forEach((token, k) => {
    const kind = token.kind === 'name' && !token.property && !inImports.has(k) ? held.get(token.value) : undefined
    if (!kind) return
    if (tokens[k - 1]?.kind === 'name' && tokens[k - 1].value === 'typeof') return
    if (punct(k + 1, ':') && (punct(k - 1, '{') || punct(k - 1, ','))) return
    const used = kind === 'function' ? calls(tokens, k + 1) : punct(k + 1, '.') && tokens[k + 2]?.kind === 'name' && PLUGIN_CALLS.has(tokens[k + 2].value) && calls(tokens, k + 3)
    if (!used) problems.push(`hands on ${token.value} (line ${reading.line(k)})`)
  })
  return problems
}

/** The exports of a loaded module that are, or hold one level down, what sets an atom or reaches the worker. */
function leaks(exports: Record<string, unknown>, powers: Map<unknown, string>): string[] {
  const found: string[] = []
  for (const [name, value] of Object.entries(exports)) {
    if (powers.has(value)) found.push(`${name} is ${powers.get(value)}`)
    else if (value !== null && (typeof value === 'object' || typeof value === 'function')) {
      for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
        if ('value' in descriptor && powers.has(descriptor.value)) found.push(`${name}.${key} is ${powers.get(descriptor.value)}`)
      }
    }
  }
  return found
}

/** Everything that sets an atom, makes one or reaches the worker, as the components runtime gives it. */
function powers(): Map<unknown, string> {
  const map = new Map<unknown, string>()
  const add = (from: Record<string, unknown>, names: Iterable<string>, label: string): void => {
    for (const name of names) if (typeof from[name] === 'function' || (typeof from[name] === 'object' && from[name])) map.set(from[name], `${label}'s ${name}`)
  }
  add(host as unknown as Record<string, unknown>, POWERS['panel/host'], 'the host')
  add({ plugin }, ['plugin'], 'plugin.ts')
  add(plugin as unknown as Record<string, unknown>, PLUGIN_CALLS, 'the plugin')
  const runtime = orca as unknown as Record<string, unknown>
  add(runtime, POWERS.orca, 'Orca')
  if (runtime.plugin) add(runtime.plugin as Record<string, unknown>, PLUGIN_CALLS, "Orca's plugin")
  return map
}

// ---------------------------------------------------------------------------------------------
// The modules as they are

const isTsx = (path: string): boolean => path.endsWith('.tsx')
/** The modules a view may import, but for `components-host`, and those any of them may re-export. */
const reachable = (): [string, string][] => [...[...FILES].filter(([file]) => file !== 'panel/host' && file !== 'panel/plugin' && file !== 'panel/components-host'), ...SHARED]

test('finds the modules it checks', () => {
  const all = [...FILES.keys()]
  assert.ok(all.includes('panel/state') && all.includes('panel/actions/note') && all.includes('panel/rules/tree'), all.join(' '))
  assert.ok(all.filter(isView).length >= 15, all.filter(isView).join(' '))
  assert.ok(SHARED.has('protocol') && SHARED.has('markdown/segments'), [...SHARED.keys()].join(' '))
})

test('the panel and the readers hold only .ts and .tsx modules, no two of one name', () => {
  assert.deepEqual(FOUND.filter((path) => !/\.tsx?$/.test(path)).map(keyOf), [])
  assert.equal(FILES.size + SHARED.size, FOUND.length, 'two modules of one name')
})

test('reads every module it checks', () => {
  for (const [file, path] of [...FILES, ...SHARED]) assert.deepEqual(read(readFileSync(path, 'utf8'), file, isTsx(path)).problems, [], file)
})

test('the state, the actions and the rules import nothing of Orca, a type included, no view and nothing outside the panel', () => {
  for (const [file, path] of FILES) {
    if (isView(file) || file === 'panel/components-host') continue
    assert.deepEqual(stateViolations(readFileSync(path, 'utf8'), file, isTsx(path)), [], file)
  }
})

test('the host imports nothing', () => {
  const reading = read(readFileSync(FILES.get('panel/host') ?? '', 'utf8'), 'panel/host', false)
  assert.deepEqual([reading.imports, reading.reexports, reading.problems], [[], [], []])
})

test('a view imports only the state, the actions, the rules, the readers, the protocol and what draws, and sets no atom', () => {
  for (const [file, path] of FILES) {
    if (isView(file)) assert.deepEqual(viewViolations(readFileSync(path, 'utf8'), file, isTsx(path)), [], file)
  }
})

test('no module a view may import hands on what sets an atom or reaches the worker', () => {
  for (const [file, path] of reachable()) assert.deepEqual(passOnViolations(readFileSync(path, 'utf8'), file, isTsx(path)), [], file)
})

test('loaded, no module a view may import exports what sets an atom or reaches the worker, and components-host exports nothing', async () => {
  const map = powers()
  assert.ok(map.has(host.set) && map.has(plugin) && map.has(plugin.request) && map.has(orca.set), 'the powers are known')
  // The module the test imported is the one the views' imports load.
  const loaded = (path: string): Promise<Record<string, unknown>> => import(pathToFileURL(path).href)
  assert.equal((await loaded(FILES.get('panel/host') ?? '')).set, host.set)
  for (const [file, path] of [...FILES, ...SHARED]) {
    if (file === 'panel/host' || file === 'panel/plugin') continue
    if (!(isView(file) || viewMayImport(file) || file === 'panel/components-host')) continue
    const exports = await loaded(path)
    if (file === 'panel/components-host') assert.deepEqual(Object.keys(exports), [], file)
    else assert.deepEqual(leaks(exports, map), [], file)
  }
})

// ---------------------------------------------------------------------------------------------
// The forms

const wrap = (code: string): string => `/** x */\n${code}\n`
const view = (code: string): string[] => viewViolations(wrap(code), 'panel/views/notes')
const state = (code: string): string[] => stateViolations(wrap(code), 'panel/state')
const action = (code: string): string[] => stateViolations(wrap(code), 'panel/actions/note')
const passOn = (code: string, file = 'panel/actions/note'): string[] => passOnViolations(wrap(code), file)
const fails = (problems: string[], form: string): void => assert.ok(problems.length > 0, `not seen: ${form}`)

test('the checks see what the first review found missed, and what it found caught', () => {
  fails(action(`import { read as r } from 'orca'`), 'A: Orca in an action')
  fails(state(`import type { TreeItem as T } from 'orca'`), 'B: a type of Orca')
  fails(state(`import type { TreeItem as T } from "orca"`), 'C: double quotes')
  fails(state(`import { NotesView } from './views/notes'`), 'D: a view in the state')
  fails(action(`import { TasksView } from '../segments/tasks'`), 'D2: a segment in an action')
  fails(view(`import { tickTask } from '../../worker/tick'`), 'E: the worker in a view')
  fails(view(`import { read } from '../host'`), 'E2: the host in a view')
  fails(view(`import { plugin } from '../plugin'`), 'E3: the plugin in a view')
  fails(view(`import { set } from 'orca'\nset(a, 1)`), 'F: set')
  fails(view(`import { set as put } from 'orca'\nput(a, 1)`), 'G: set under another name')
  fails(view(`import * as O from 'orca'\nO.update(a, (x) => x)`), 'H: update through a namespace')
  fails(view(`import { atom } from 'orca'`), 'I: atom')
  fails(action(`const m = import('orca')`), 'J: import()')
  fails(action(`const m = import("orca")`), 'K: import() in double quotes')
  fails(view(`import { plugin } from 'orca'\nplugin.request('vaults.list')`), "M: Orca's plugin")
  fails(view(`import { update } from 'orca'`), 'N: update')
})

test('the checks see what the second review found missed, and what it found caught', () => {
  fails(view(`import{set as put}from'orca'\nput(null as never, 1)`), 'P1: no spaces')
  fails(state(`import type{TreeItem as T}from'orca'`), 'P2: a type with no spaces')
  fails(passOn(`export { set as assign } from '../host'`), "P3: the host's set re-exported by an action")
  fails(passOn(`export { plugin as worker } from '../plugin'`, 'panel/rules/views'), 'P4: the plugin re-exported by the rules')
  fails(view(`const g = '/*'\nimport { set as put } from 'orca'\nconst h = '*/'\nput(a, 1)`), 'P5b: an import between strings that hold a comment')
  fails(view(`const m = 'orca'\nconst o = await import(m)\no.set(a, 1)`), 'P6: import() of a name')
  fails(view(`const m = 'orca'\n;(await import(m))['up' + 'date'](a, (x) => x)`), 'P6b: import() of a name, called by a built name')
  fails(passOn(`import { set as hostSet } from '../host'\nexport const assign = hostSet`), "P9: the host's set kept in a constant")
  fails(view(`const o = require ('orca')`), 'P10: require with a space')
})

test('the checks read a string, a name and an import however they are written', () => {
  fails(view('const o = await import(`orca`)'), 'a template with no ${}')
  fails(view('const o = await import(`or${"ca"}`)'), 'a template with ${}')
  fails(view(`import { set } from 'or\\u0063a'`), 'a \\u escape')
  fails(view(`import { set } from 'or\\u{63}a'`), 'a \\u{} escape')
  fails(view(`import { set } from "\\x6frca"`), 'a \\x escape')
  fails(view(`import { set } from 'or\\\nca'`), 'a line continued')
  fails(view(`import { \\u0073et as put } from 'orca'\nput(a, 1)`), 'an escape in a name')
  fails(view(`import { "set" as put } from 'orca'\nput(a, 1)`), 'a name written as a string')
  fails(view(`import O, { Box } from 'orca'`), 'a default beside names')
  fails(view(`import type O from 'orca'`), 'a type-only default')
  fails(view(`import { Box,\n  // a comment\n  set as\n  put } from\n  'orca'`), 'a list over lines with a comment')
  fails(view(`import O = require('orca')`), 'import = require()')
  fails(view(`export { set } from 'orca'`), 'a re-export of Orca')
  fails(view(`export * from '../plugin'`), 'a re-export of the plugin')
  fails(view(`import '../components-host'\nimport { fillHost } from '../components-host'`), 'more of components-host than its effect')
  fails(view(`import { readFileSync } from 'node:fs'`), 'a Node module')
  fails(state(`let a: import('orca').Atom<number>`), "an import type of Orca")
  fails(state(`/// <reference types="orca" />`), 'a reference to Orca')
  fails(state(`declare module 'orca' {}`), 'Orca declared')
  fails(state(`export * as o from 'orca'`), 'a namespace re-export of Orca')
  fails(state(`import 'orca'`), 'a bare import')
  fails(state(`import { createRequire } from 'node:module'\nconst o = createRequire(import.meta.url)('orca')`), 'createRequire')
  fails(state(`import { tickTask } from '../worker/tick'`), 'the worker in the state')
  fails(state(`import { x } from '/C:/panel/host.ts'`), 'an absolute address')
  fails(view(`import { read } from '../HOST.ts?again'`), 'the host with another case, an extension and a query')
  fails(view(`import { assign } from '../actions/fixtures/give'`), 'a file in a folder named fixtures that is not there')
  fails(view(`import { assign } from '../actions/give.mts'`), 'a .mts file that is not there')
  fails(view(`import { x } from '../panel.check'`), 'a check file, which the test does not read')
  fails(view(`import { x } from '../imports.test'`), 'a test file, which the test does not read')
  fails(view(`import { x } from '../fixtures/vault'`), 'the invented vault, a folder')
  fails(state(`import data from './fixtures/vault/Projects'`), 'the invented vault, from the state')
  fails(passOn(`export { set as assign } from './nowhere'`), 'a re-export of nothing')
  fails(state(`const f = new Function('return import("orca")')`), 'the Function constructor')
  fails(state(`eval('import("orca")')`), 'eval')
  fails(view(`orca.plugin.request('vaults.list')`), "the frame's global orca")
  fails(view(`function f() { const self = 1 }\nself.orca.plugin.request('vaults.list')`), 'the global self beside a local in another block')
  fails(view(`declare const window: { orca: never }\nwindow.orca`), 'a declared window')
  fails(view(`const f = function self() {}\nself.orca`), 'self after a function expression of that name')
  fails(view(`for (const self of []) {}\nself.orca`), 'self after a loop that declares it')
  fails(view(`const w = (self: unknown) => self`), 'self as a parameter, which the test does not take for a local')
  fails(view(`import { read } from 'orca'\nread.constructor('return import("orca")')()`), 'the Function constructor as a property')
  fails(view(`[].constructor.constructor('x')()`), 'the Function constructor through an array')
  fails(view(`const c = read['constructor']`), 'a constructor by a string')
  fails(state(`const o = globalThis['or' + 'ca']`), 'globalThis')
  fails(view(`set?.(a, 1)`), 'an optional call of set')
  fails(view(`update<number>(a, (x) => x)`), 'a call of update with a type argument')
})

test('no string, comment, template, regular expression or element hides an import', () => {
  fails(view('const t = `/*`\nimport { set as put } from \'orca\'\nconst u = `*/`'), 'between templates that hold a comment')
  fails(view('const t = `${`${await import(\'orca\')}`}`'), 'inside nested templates')
  fails(view(`const r = /'/\nimport { set as put } from 'orca'\nconst s = /'/`), 'between regular expressions that hold a quote')
  fails(view(`const r = /[/']/\nimport { set as put } from 'orca'\nconst s = '/'`), 'after a / and a quote in a class')
  fails(view(`const r = /[[\\]'"]/\nimport { set as put } from 'orca'\nconst s = '"'`), 'after a class that holds [ and quotes')
  fails(view(`if (a) /'/.test(b); import { set as put } from 'orca'; const z = '/'`), 'after a regular expression that follows if (…)')
  fails(view(`for (const x of /'/.exec(b) ?? []) {}\nimport { set as put } from 'orca'\nconst z = '/'`), 'after a regular expression that follows of')
  fails(view(`let n = 0\n++/'/.lastIndex; import { set as put } from 'orca'; const q = '/'`), 'after a regular expression that follows a prefix ++')
  fails(view(`const d = n! / 2; import { set as put } from 'orca' // /`), 'after a division that follows a non-null !')
  fails(view(`const d = a.default / 2; import { set as put } from 'orca' // /`), 'after a division that follows a property named as a keyword')
  fails(view(`const A = () => <Text>it's</Text>\nimport { set as put } from 'orca'\nconst B = () => <Text>'</Text>`), "between elements whose text holds a quote")
  fails(view(`const A = <Text title="it's /*">x</Text>\nimport { set as put } from 'orca'\nconst B = <Text title="*/'" />`), 'between attributes that hold a quote and a comment')
  fails(view(`const A = <Box>{cond ? <Text>a</Text> : <Text>b</Text>}{/* c */}</Box>\nimport { set as put } from 'orca'`), 'after nested elements and an empty expression')
  fails(view(`const f = <T,>(x: T) => x\nimport { set as put } from 'orca'`), 'after a generic arrow function')
})

test('what the checks cannot be sure of fails instead of being read wrong', () => {
  fails(view(`function f() {}\n/'/.test(x)`), 'a / after }')
  fails(view(`function f() {}\n<Text>it's</Text>`), 'a < after }')
  fails(view(`const f: <T>(x: T) => T = (x) => x`), 'a generic function type in a .tsx file')
  fails(view(`const s = 'no end`), 'a string that does not end')
  fails(view(`const s = 'a\\08'`), 'an octal escape')
  fails(view(`/* no end`), 'a comment that does not end')
  fails(view('const t = `no end'), 'a template that does not end')
  fails(view(`const a = (1`), 'a bracket that does not close')
  fails(view(`const a = 1 ¤ 2`), 'a character outside the language')
  fails(view(`import { set as } from 'orca'`), 'an import that does not parse')
  fails(view(`class A { import() {} }`), 'import() of nothing')
})

test('what a module a view may import hands on', () => {
  fails(passOn(`export * from '../host'`), 'all of the host')
  fails(passOn(`export * as h from '../plugin'`), 'the plugin as a namespace')
  fails(passOn(`export { request } from '../host'`), "the host's request")
  fails(passOn(`export { default } from '../plugin'`), 'a default')
  fails(passOn(`import { set } from '../host'\nexport { set as assign }`), 'an imported name exported again')
  fails(passOn(`import { set } from '../host'\nexport default set`), 'a default export')
  fails(passOn(`import { set } from '../host'\nexport const api = { set }`), 'set in an object')
  fails(passOn(`import { set } from '../host'\nexport const all = [set]`), 'set in an array')
  fails(passOn(`import { set } from '../host'\nconst keep = (f: unknown) => f\nexport const s = keep(set)`), 'set given to a function')
  fails(passOn(`import { set } from '../host'\nexport const s = set.bind(null)`), 'set bound')
  fails(passOn(`import { plugin } from '../plugin'\nexport const ask = plugin.request`), 'plugin.request')
  fails(passOn(`import { plugin } from '../plugin'\nexport const ask = plugin.request.bind(plugin)`), 'plugin.request bound')
  fails(passOn(`import { plugin as p } from '../plugin'\nexport const worker = p`), 'the plugin under another name')
  fails(passOn(`import * as H from '../host'`), 'the host as a namespace')
  fails(passOn(`const h = await import('../host')`), 'the host by import()')
  fails(passOn(`import P from '../plugin'`), 'a default of the plugin')
  fails(passOn(`import { set } from '../host'\nexport const s = (set)`, 'panel/rules/views'), 'set in parentheses, in the rules')
  fails(passOn(`import { set } from './host'\nexport { s }\nconst s = set`, 'panel/state'), 'set exported before it is kept, in the state')
})

test('the checks pass what is allowed', () => {
  assert.deepEqual(view(`import { Box, read, type OrcaNode, env as e } from 'orca'\nimport { guarded } from '../state'\nimport { tickTask } from '../actions/note'`), [])
  assert.deepEqual(view(`import '../components-host'\nimport { noteSegments } from '../../markdown/segments'\nimport type { TreeItem } from '../../protocol'`), [])
  assert.deepEqual(view(`// import { set } from 'orca'\n/* import * as O from "orca" */`), [])
  assert.deepEqual(view(`const s = "import { set } from 'orca'"\nconst t = \`import('orca') \${a} set(a, 1)\`\nconst r = /import\\('orca'\\)/`), [])
  assert.deepEqual(view(`const x = { import: 1, set: 2 }\nconst y = x.import / 2\nconst z = a.require`), [])
  assert.deepEqual(view(`const A = <Text title="it's">{n > 1 ? 'a' : "b"} don't</Text>\nconst f = <T,>(x: T) => x\nconst B = <><Box /></>`), [])
  assert.deepEqual(state(`import { read } from './host'\nimport type { TreeItem } from '../protocol'\nimport { noteSegments } from '../markdown/segments'`), [])
  assert.deepEqual(view(`const m = new Map<string, number>()\nm.set('a', 1)\nnew URLSearchParams().set('a', 'b')\nconst x = { update: () => 1 }\nx.update?.()`), [])
  assert.deepEqual(view(`function f(): number {\n  const window = 2\n  const self = window + 1\n  return self\n}\nconst kind = typeof window\nclass A { constructor() {} }`), [])
  assert.deepEqual(view(`import { Box as self } from 'orca'\nconst b = self`), [])
  const ok = `import { set, atom } from '../host'\nimport { plugin } from '../plugin'\nconst a = atom<number>(0)\nexport function go(): void {\n  set<number>(a, 1)\n  void plugin.request('vaults.list')\n  plugin.on('notes.changed', () => {})\n}\nexport type Setter = typeof set`
  assert.deepEqual(action(ok), [])
  assert.deepEqual(passOn(ok), [])
})

test('the loaded check sees an export that is, or holds, what sets an atom or reaches the worker', () => {
  const map = powers()
  assert.ok(leaks({ assign: host.set }, map).length > 0)
  assert.ok(leaks({ worker: plugin }, map).length > 0)
  assert.ok(leaks({ api: { ask: plugin.request } }, map).length > 0)
  assert.ok(leaks({ all: [orca.set] }, map).length > 0)
  assert.deepEqual(leaks({ go: () => host.set, text: 'set' }, map), [])
})
