import { assert, test } from 'orca/testing'
import { allSegments, noteSegments } from './segments'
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
 * quote, a table row or a setext heading's line. Indented code is code only outside a block (`INDENTED`): inside
 * one a line is the block's, and its tags count.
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
      else if (roll < 0.55 && top) out.push(INDENTED(n))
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
      if (task.text.startsWith('Top')) assert.ok(task.line !== undefined, `${task.text}: ${text}`)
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
  (_tag: string, n: number) => `In ${n} plain`
]
/** Where a block's closing tag may stand: at the margin, indented four columns or on a quote line so indented, all the block's (CommonMark: no indented code or quote interrupts an HTML block). */
const MARGINS = ['', '    ', '>     ']

/**
 * A note of aligned blocks (`In` words), nested in each other and holding details blocks and tasks, with `Out` words and
 * tasks after them, and blocks written as READMEs have them (`README`): their HTML indented, on lines one after another.
 */
function blockNote(next: () => number): { text: string; details: number } {
  let count = 0
  let details = 0
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
  const readme = (depth: number, n: number): string => {
    const margin = pick(MARGINS)
    const roll = next()
    if (roll < 0.25) return ['<table>', `    <tr><td>Cell ${n}</td></tr>`, '', `    <tr><td>Cell ${n} b</td></tr>`, `${margin}</table>`].join('\n')
    if (roll < 0.5) {
      details++
      return ['<details>', `<summary>S ${n}</summary>`, '', `    ${depth ? 'In' : 'Body'} ${n} text`, `${margin}</details>`].join('\n')
    }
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
      } else if (roll < 0.35) out.push(readme(depth, n))
      else if (roll < 0.45 && depth > 0) {
        details++
        out.push([`<details><summary>S ${n}</summary>`, pick(HIDDEN)(pick(tags), n), '</details>'].join('\n\n'))
      } else if (roll < 0.6) out.push(depth === 0 ? `- [ ] Top ${n}` : `- [ ] In ${n}`)
      else out.push(depth === 0 ? `Out ${n} text` : pick(HIDDEN)(pick(tags), n))
    }
    return out
  }
  return { text: units(0, []).join('\n\n'), details }
}

test('HTML blocks of every kind close at the closing tag that counts: no text is lost, what they hold is aligned and what follows is not', () => {
  const next = random(20261213)
  for (let round = 0; round < 400; round++) {
    const { text, details } = blockNote(next)
    const segments = noteSegments(text, 'Note.md')
    assert.equal(letters(drawn(segments)), letters(text), text)
    // Every details block closes, an indented closing tag too, so each is a fold.
    assert.equal(allSegments(segments).filter((segment) => segment.kind === 'fold').length, details, text)
    for (const segment of segments) {
      if (segment.kind !== 'markdown') continue
      if (/\bOut \d/.test(segment.text)) assert.equal(segment.align, undefined, `${segment.text}: ${text}`)
      if (/\bIn \d/.test(segment.text)) assert.equal(segment.align, 'center', `${segment.text}: ${text}`)
    }
    const written = text.split('\n')
    for (const task of allSegments(segments).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))) {
      if (task.text.startsWith('Top')) assert.ok(task.line !== undefined, `${task.text}: ${text}`)
      if (task.line !== undefined) assert.equal(task.raw, written[task.line - 1], text)
    }
  }
})
