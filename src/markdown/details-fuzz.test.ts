import { assert, test } from 'orca/testing'
import { allSegments, noteLinks, noteSegments, renumberRun, taskOnLine } from './segments'
import type { Inline, Segment } from './types'

/** A small seeded generator (mulberry32): the same notes on every run. */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** What a note's segments draw, a line each: Markdown with its escapes taken out, runs as they are, a fold's title then what it holds. */
function drawn(segments: readonly Segment[]): string {
  const runs = (list: readonly Inline[]): string => list.map((run) => (run.kind === 'ref' ? run.label : run.text)).join('')
  const markdown = (text: string): string => text.replace(/```latex/g, '```').replace(/\\([!-/:-@[-`{-~])/g, '$1')
  return segments
    .map((segment): string => {
      if (segment.kind === 'fold') return `${segment.title}\n${drawn(segment.segments)}`
      if (segment.kind === 'markdown') return markdown(segment.text)
      if (segment.kind === 'heading') return segment.runs ? runs(segment.runs) : segment.text
      if (segment.kind === 'rich') return runs(segment.runs)
      if (segment.kind === 'list') return segment.items.map((item) => runs(item.runs)).join('\n')
      if (segment.kind === 'tasks') return segment.items.map((item) => item.text).join('\n')
      if (segment.kind === 'callout') return `${segment.title}\n${markdown(segment.text)}`
      return ''
    })
    .join('\n')
}

/** A text's letters and digits but those of its tags: what must be drawn, in order. */
function letters(text: string): string {
  return text.replace(/<[^>]*>/g, '').replace(/[^\p{L}\p{N}]/gu, '')
}

/**
 * Lines with details tags the pairing does not count, or counts and pairs on their own line: in a fence, display
 * math, an HTML table, a code span, escaped, in a link's text, or opened and closed on a heading, a list item, a
 * quote, a table row or a setext heading's line. An indented line after a blank one is code (`INDENTED`).
 */
const INDENTED = (n: number): string => `        code ${n} <details> and </details> here`
const UNCOUNTED = [
  (n: number) => `\`\`\`\nfence ${n} <details> </details>\n\`\`\``,
  (n: number) => `$$\nmath ${n} <details> b\n$$`,
  (n: number) => `<table><tr><td>cell ${n} <details> </details> b</td></tr></table>`,
  (n: number) => `Use \`<details>\` and \`</details>\` here ${n}`,
  (n: number) => `Use \\<details> and \\</details> here ${n}`,
  (n: number) => `See [the </details> tag ${n}](https://x.y) and [<details>](https://x.y)`,
  (n: number) => `- item ${n} <details><summary>I</summary>x</details> on`,
  (n: number) => `> quoted ${n} <details>x</details> on`,
  (n: number) => `## Head ${n} <details>x</details> on`,
  (n: number) => `| a ${n} | <details>x</details> |\n|---|---|`,
  (n: number) => `Title ${n} <details>x</details> on\n---`,
  (n: number) => `Plain text ${n}.`
]
/** How a block's closing tag may end it: on its own line, or in the middle of a line of each kind. */
const CLOSERS = [
  () => '</details>',
  (n: number) => `end ${n} </details> after ${n}`,
  (n: number) => `- two ${n} </details> after ${n}`,
  (n: number) => `> q ${n} </details> after ${n}`,
  (n: number) => `## H ${n} </details> after ${n}`,
  (n: number) => `| c ${n} </details> after ${n}`,
  (n: number) => `s ${n} </details> after ${n}\n---`
]

/** A note of units apart by blank lines: tags that count nowhere or pair on their line, tasks, blocks that close, and (outside the blocks) tags that never close. */
function note(next: () => number): { text: string; blocks: number } {
  let count = 0
  let blocks = 0
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
  const units = (depth: number, top: boolean): string[] => {
    const out: string[] = []
    const length = 1 + Math.floor(next() * 4)
    for (let at = 0; at < length; at++) {
      const n = ++count
      const roll = next()
      if (roll < 0.25 && depth < 3) {
        blocks++
        const opener = next() < 0.5 ? `<details><summary>S ${n}</summary>` : `Para ${n} <details><summary>S ${n}</summary>`
        out.push([opener, ...units(depth + 1, false), pick(CLOSERS)(n)].join('\n\n'))
      } else if (roll < 0.4) out.push(top ? `- [ ] Top ${n}` : `- [ ] In ${n}`)
      else if (roll < 0.5 && top) out.push(`Use a <details> tag ${n}.`)
      else if (roll < 0.55) out.push(INDENTED(n))
      else out.push(pick(UNCOUNTED)(n))
    }
    return out
  }
  return { text: units(0, true).join('\n\n'), blocks }
}

test('details tags anywhere: the split and the block reader pair the same tags, no text is lost, and no task loses its line', () => {
  const next = random(20261212)
  for (let round = 0; round < 400; round++) {
    const { text, blocks } = note(next)
    const segments = noteSegments(text, 'Note.md')
    const all = allSegments(segments)
    assert.equal(letters(drawn(segments)), letters(text), text)
    // Every block closes, so each is a fold: a block closed early or never would not be.
    assert.equal(all.filter((segment) => segment.kind === 'fold').length, blocks, text)
    const written = text.split('\n')
    for (const task of all.flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))) {
      // A task on a line of its own, outside a block or inside one, keeps its line.
      if (/^(?:Top|In) /.test(task.text)) assert.ok(task.line !== undefined, `${task.text}: ${text}`)
      if (task.line !== undefined) assert.equal(task.raw, written[task.line - 1], text)
    }
  }
})

/** The HTML blocks but details and table, and closing tags of each that count nowhere: in code, escaped or in a fence. */
const BLOCKS = ['div', 'p', 'center', 'section']
const HIDDEN = [
  (tag: string, n: number) => `In ${n} \`</${tag}>\` code`,
  (tag: string, n: number) => `In ${n} \\</${tag}> escaped`,
  (tag: string, n: number) => `\`\`\`\nIn ${n} </${tag}> fence\n\`\`\``,
  (_tag: string, n: number) => `In ${n} plain [[In${n}]]`
]
/** Where a block's closing tag may stand: at the margin, or indented four columns or on a quote line so indented, which is code after a blank line. */
const MARGINS = ['', '    ', '>     ']

/** The note links a note's segments draw as buttons, by their target. */
function drawnLinks(segments: readonly Segment[]): string[] {
  const runs = (list: readonly Inline[] | undefined): string[] => (list ?? []).flatMap((run) => (run.kind === 'note' ? [run.target] : []))
  return allSegments(segments).flatMap((segment) => {
    if (segment.kind === 'rich') return runs(segment.runs)
    if (segment.kind === 'heading') return runs(segment.runs)
    if (segment.kind === 'list') return segment.items.flatMap((item) => runs(item.runs))
    if (segment.kind === 'tasks') return segment.items.flatMap((item) => runs(item.runs))
    return []
  })
}

/**
 * A note of aligned blocks (`In` words), nested in each other and holding details blocks and tasks, with `Out` words,
 * links and tasks after them; blocks written as READMEs have them (their HTML indented, the closing tag too), which only
 * the looser readings close; blocks only a tag in code closes; and the code examples of pull request 97, whose tags
 * count for nothing.
 */
function blockNote(next: () => number): { text: string; details: number } {
  let count = 0
  let details = 0
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
  const readme = (depth: number, n: number): string => {
    const margin = pick(MARGINS)
    const roll = next()
    if (roll < 0.2) return ['<table>', `    <tr><td>Cell ${n}</td></tr>`, '', `    <tr><td>Cell ${n} b</td></tr>`, `${margin}</table>`].join('\n')
    if (roll < 0.4) {
      details++
      return ['<details>', `<summary>S ${n}</summary>`, '', `    ${depth ? 'In' : 'Body'} ${n} text`, `${margin}</details>`].join('\n')
    }
    if (roll < 0.55) {
      // Pull request 97's code examples: the indented tags are code, and the block closes at its own closing tag.
      details++
      const lead = next() < 0.5 ? `Para ${n} <details><summary>S ${n}</summary>` : `<details>\n<summary>S ${n}</summary>`
      const example = next() < 0.5 ? `    <details> example ${n}` : `    code </details> here ${n}`
      return [lead, '', example, '', '</details>'].join('\n')
    }
    if (roll < 0.7 && !depth) {
      // Only a tag in a code span closes it, at the top: what follows that tag is after the block. (Inside a block of its
      // own name, the outer one, sought first, would close at that tag too.)
      const tag = pick(['div', 'center', 'section'])
      return [`<${tag} align="center">`, '', `In ${n} text`, '', `Use \`</${tag}>\` Out ${n}`].join('\n')
    }
    if (roll < 0.75 && !depth) return ['<table> W', '', `Use \`</table>\` x ${n}`].join('\n')
    const tag = pick(BLOCKS)
    return [`<${tag} align="center">`, `    <h1>In ${n}</h1>`, '', `    <b>In ${n} sub</b>`, `    <${tag}>In ${n} own</${tag}>`, `${margin}</${tag}>`].join('\n')
  }
  const units = (depth: number, tags: readonly string[]): string[] => {
    const out: string[] = []
    const length = 1 + Math.floor(next() * 4)
    for (let at = 0; at < length; at++) {
      const n = ++count
      const roll = next()
      if (roll < 0.25 && depth < 3) {
        const tag = pick(BLOCKS)
        const closer = `${pick(MARGINS)}</${tag}>${next() < 0.5 ? '' : ` ${depth === 0 ? 'Out' : 'In'} ${n}`}`
        out.push([`<${tag} align="center">`, ...units(depth + 1, [...tags, tag]), closer].join('\n\n'))
      } else if (roll < 0.4) out.push(readme(depth, n))
      else if (roll < 0.45 && depth > 0) {
        details++
        out.push([`<details><summary>S ${n}</summary>`, pick(HIDDEN)(pick(tags), n), '</details>'].join('\n\n'))
      } else if (roll < 0.6) out.push(depth === 0 ? `- [ ] Top ${n}` : `- [ ] In ${n}`)
      else out.push(depth === 0 ? `Out ${n} text [[Out${n}]]` : pick(HIDDEN)(pick(tags), n))
    }
    return out
  }
  return { text: units(0, []).join('\n\n'), details }
}

test('HTML blocks of every kind close by the strictest reading that closes them: no text is lost, no task outside a block loses its line, and every link drawn is counted', () => {
  const next = random(20261213)
  for (let round = 0; round < 400; round++) {
    const { text, details } = blockNote(next)
    const segments = noteSegments(text, 'Note.md')
    assert.equal(letters(drawn(segments)), letters(text), text)
    // Every details block closes, by a looser reading where no strict tag closes it, so each is a fold.
    assert.equal(allSegments(segments).filter((segment) => segment.kind === 'fold').length, details, text)
    for (const segment of segments) {
      if (segment.kind !== 'markdown') continue
      if (/\bOut \d/.test(segment.text)) assert.equal(segment.align, undefined, `${segment.text}: ${text}`)
      if (/\bIn \d/.test(segment.text)) assert.equal(segment.align, 'center', `${segment.text}: ${text}`)
    }
    const written = text.split('\n')
    for (const task of allSegments(segments).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))) {
      // A task on a line of its own, outside a block or inside one, keeps its line.
      if (/^(?:Top|In) /.test(task.text)) assert.ok(task.line !== undefined, `${task.text}: ${text}`)
      if (task.line !== undefined) assert.equal(task.raw, written[task.line - 1], text)
    }
    const counted = new Set(noteLinks(text, 'Note.md').map((link) => link.target))
    for (const target of drawnLinks(segments)) assert.ok(counted.has(target), `${target}: ${text}`)
    for (const out of text.match(/\[\[Out\d+\]\]/g) ?? []) assert.ok(counted.has(out.slice(2, -2)), `${out}: ${text}`)
  }
})

/**
 * What a note holds around its tasks: `W` names a task on a whole line of the file, `C` one on a line cut out of a longer one
 * (after an opening tag, before a closing one, after a summary, after a block closed on its line); the others are no task
 * the panel draws (quoted, in a comment, in code, in a table's cell) or no task at all.
 */
const LEAVES = [
  (n: number) => `- [ ] W${n}`,
  (n: number) => `- [x] W${n} ✅ 2026-03-01\n  - [ ] W${n}b 📅 2026-03-04`,
  (n: number) => `* [ ] W${n} %%note ${n}%%`,
  (n: number) => `1. [ ] W${n} 🔁 every week\n2. [ ] W${n}b\n3. plain ${n}`,
  (n: number) => `1) [x] W${n} 🔁 every day ✅ 2026-03-01`,
  (n: number) => `> - [ ] Q${n} quoted\n> more ${n}`,
  (n: number) => `> [!note] Callout ${n}\n> - [ ] Q${n} in a callout`,
  (n: number) => `%% hidden ${n}\n- [ ] H${n}\n%%`,
  (n: number) => `<!-- ${n} --> text ${n}`,
  (n: number) => `Text ${n} with \`<div>\` and \`</details>\` in code`,
  (n: number) => `<table><tr><td>- [ ] T${n}</td></tr></table>`,
  (n: number) => `        code ${n}\n    - [ ] K${n}`,
  (n: number) => `<div>- [ ] C${n}</div>`,
  (n: number) => `<p>a ${n}</p><div>- [ ] C${n}</div>`,
  (n: number) => `<center>\n\n- [ ] C${n}</center>`,
  (n: number) => `<details><summary>S ${n}</summary>- [ ] C${n}\n\n</details>`,
  (n: number) => `<details><summary>S ${n}</summary>\n  - [ ] C${n}\n</details>`,
  // A list a block's closing tag cuts into, or ends with no blank line: not renumbered.
  (n: number) => `<div>\n\n1. [ ] W${n} 🔁 every week\n2. [ ] C${n}</div>`,
  (n: number) => `<details><summary>S ${n}</summary>\n\n1. [ ] W${n} 🔁 every week\n</details>`
]
/** How a block opens: its tag alone, with attributes, or (a details block) with its summary on its line, after it or in the middle of a paragraph's line. */
const OPENERS: Record<string, readonly ((n: number) => string)[]> = {
  div: [() => '<div>', () => '<div align="center">'],
  section: [() => '<section>'],
  center: [() => '<center>'],
  p: [() => '<p align="right">'],
  details: [() => '<details>', (n) => `<details>\n<summary>S ${n}</summary>`, (n) => `<details open><summary>S ${n}</summary>`, (n) => `Para ${n} <details><summary>S ${n}</summary>`]
}

/** A note of leaves in blocks of every kind, nested, closed alone on a line or in the middle of one, or never; with front matter and CRLF ends at times. */
function placesNote(next: () => number): { text: string; whole: Set<string> } {
  let count = 0
  const whole = new Set<string>()
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
  const units = (depth: number): string[] => {
    const out: string[] = []
    const length = 1 + Math.floor(next() * 4)
    for (let at = 0; at < length; at++) {
      const n = ++count
      if (next() < 0.3 && depth < 3) {
        const name = pick(Object.keys(OPENERS))
        const roll = next()
        const closer = roll < 0.5 ? `</${name}>` : roll < 0.8 ? `end ${n} </${name}>` : roll < 0.9 || depth > 0 ? `end ${n} </${name}> after ${n}` : null
        out.push([pick(OPENERS[name])(n), ...units(depth + 1), ...(closer === null ? [] : [closer])].join('\n\n'))
        if (closer === null) break
        continue
      }
      const leaf = pick(LEAVES)(n)
      for (const name of leaf.match(/W\d+b?/g) ?? []) whole.add(name)
      out.push(leaf)
    }
    return out
  }
  const front = next() < 0.5 ? '---\ntags: [t]\n---\n' : ''
  const body = front + units(0).join('\n\n')
  return { text: next() < 0.5 ? body.replace(/\n/g, '\r\n') : body, whole }
}

test('every task with a line, at any depth, has the line of the file as the file has it; each on a whole line keeps it and each on a cut one has none', () => {
  const next = random(20261214)
  for (let round = 0; round < 600; round++) {
    const { text, whole } = placesNote(next)
    const file = text.split('\n')
    const tasks = allSegments(noteSegments(text, 'Note.md')).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : [])).filter((task) => !task.plain)
    const found = new Set<string>()
    for (const task of tasks) {
      const name = /^[A-Z]\d+b?/.exec(task.text)?.[0] ?? ''
      if (name.startsWith('W')) {
        found.add(name)
        assert.ok(task.line !== undefined, `${name}: ${JSON.stringify(text)}`)
      }
      if (name.startsWith('C')) assert.equal(task.line, undefined, `${name}: ${JSON.stringify(text)}`)
      if (task.line === undefined) {
        assert.equal(task.raw, undefined)
        continue
      }
      const line = file[task.line - 1]
      assert.equal(task.raw, task.line < file.length ? line.replace(/\r$/, '') : line, `${name}: ${JSON.stringify(text)}`)
      // The line is that task's own: its status, level and marker read back from it.
      const read = taskOnLine(task.raw!)
      assert.ok(read !== null && task.raw!.includes(name), `${name}: ${JSON.stringify(text)}`)
      assert.deepEqual([read!.status, read!.level, read!.marker], [task.status, task.level, task.marker], `${name}: ${JSON.stringify(text)}`)
      // A list the panel says can be renumbered is one the worker renumbers, reading the file.
      if (task.renumber) assert.ok(renumberRun(file, task.line - 1) !== null, `${name}: ${JSON.stringify(text)}`)
    }
    // No task on a whole line is lost or left without its line, inside a block or not.
    assert.deepEqual([...found].sort(), [...whole].sort(), JSON.stringify(text))
  }
})
