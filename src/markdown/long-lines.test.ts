import { assert, test } from 'orca/testing'
import { noteTags } from './front-matter'
import { fileLinks, noteLinks, noteSegments } from './segments'

/** About this many characters of a note: seconds when a pass is linear, minutes when one is quadratic or worse. */
const SIZE = 20_000
/** Loose: a few times what a machine needs for the linear passes, so a slow runner does not fail it. */
const LIMIT_MS = 4000

/** What the reader and the worker run over a note: its segments, its links to notes and files, and its tags. */
function readAll(text: string): void {
  noteSegments(text, 'Docs/Note.md')
  noteLinks(text, 'Docs/Note.md')
  fileLinks(text, 'Docs/Note.md')
  noteTags(text)
}

/** `unit` repeated up to `SIZE` characters. */
const repeated = (unit: string): string => unit.repeat(Math.ceil(SIZE / unit.length))

/** The time `readAll` takes, failing the test past the limit. */
function inTime(name: string, text: string): void {
  const started = performance.now()
  readAll(text)
  const took = performance.now() - started
  assert.ok(took < LIMIT_MS, `${name}: ${Math.round(took)} ms for ${text.length} characters`)
}

test('a long line of an opening mark that never closes is read in time that grows with its length', () => {
  for (const mark of ['[a ', '![a ', '^[a ', '<a ', '`a ', '$a ', '==a ', '*a ', '_a ', '%%a ', '<!--a ', '[[a ', '![[a ', '[[a|', '[[a#', '[^a ', '[a][', '](<a ', 'a<b ', '<img ', '<mark>', '**a ', '~~a ', '[a ![b [[c ^[d <e ', '![a](', '[![a](', '![a](data:', '](data:aaaa', '[![a](b', '^[[x](a)', '[x](a)[', '](<a ', '[![a](b c', '[![a](b c "', '[[N]] ==a ', '[[N]] ==**a ', '[[N]] **a ', '[[N]] __a ', '[[N]] x__a ', '[[N]] ](a(', '[[N]] [x](a(b(', '[[N]] [x](a(b)(', '[[N]] [x](a(b(c)', '[[N]] [a [b [c [d ', '[[N]] [a [[b ](', '[[N]] \\![a ', '[[N]] <a:b ', '[[N]] <a@b ', '[[N]] www.a_b ', '## [[N]] a # ', '# [[N]] www.a_b ', 'a <details ', 'a <details>', 'a </details> b ', 'a <details><summary>b</summary> ', 'a <details></details> [^a', '\\<b [[c]] ', '\\\\<b [[c]] ']) {
    inTime(`line of ${JSON.stringify(mark)}`, repeated(mark))
  }
  inTime('a destination of parentheses that pair', `[[N]] [x](${'a(b)'.repeat(SIZE / 4)})`)
  inTime('a destination of unpaired parentheses', `[[N]] [x](${'a('.repeat(SIZE / 2)}`)
  inTime('a link text of brackets that pair', `[[N]] [${'[a]'.repeat(SIZE / 3)}](b)`)
  inTime('a heading of spaces and hashes', `## [[N]] a${' #'.repeat(SIZE / 2)} b`)
  inTime('a heading of spaces', `## [[N]] a${' '.repeat(SIZE)}b`)
  inTime('line of one-line definitions', repeated('[a]: b '))
  inTime('a long piece after a cut', `a <details></details> [^${'a'.repeat(SIZE)}`)
  inTime('a label of spaces', `[${' '.repeat(SIZE)}`)
  inTime('a label of one long word', `[${'a'.repeat(SIZE)}`)
  inTime('a list marker and its spaces', `> > -${'   '.repeat(SIZE / 3)}x\n${'1'.repeat(SIZE)}x\n> 1)${' '.repeat(SIZE)}`)
})

test('the same marks on the lines of a paragraph, a list, a task list, a table, a quote and a callout, in time too', () => {
  const lines = '[a ![b [[c ^[d <e $f ==g\n'
  inTime('paragraph', repeated(lines))
  inTime('list', repeated(`- ${lines}`))
  inTime('wrapped list', repeated('- item [a\n  ![b [[c\n'))
  inTime('tasks', repeated(`- [ ] ${lines}`))
  inTime('numbered tasks', repeated(`1. [ ] ${lines}`))
  inTime('table', repeated('| [a | ![b | [[c |\n'))
  inTime('quote', repeated(`> ${lines}`))
  inTime('callout', `> [!note] Title\n${repeated(`> ${lines}`)}`)
  inTime('headings', repeated(`## ${lines}`))
  inTime('one long task', `- [ ] ${repeated('[a ![b [[c ^[d <e ')}`)
  inTime('one long table row', `| ${repeated('[a ![b [[c ')}`)
  inTime('one long callout line', `> [!note] t\n> ${repeated('[a ![b [[c ^[d <e ')}`)
  inTime('details tags a list item keeps', repeated('- a <details>\n'))
  inTime('details tags a quote closes', `<details>\n${repeated('> a </details> b\n')}`)
  inTime('details blocks a paragraph cuts out', repeated('a <details>x</details> > b\n'))
  inTime('details tags the block reader leaves uncounted', `<details>\n${repeated('a `</details>` [b </details>](c) \\</details> <details>\n')}`)
  inTime('details tags that never close, a line each, a task after each', repeated('Use a <details> tag.\n- [ ] Task\n'))
  inTime('details tags that never close, then one pair at the end', `${repeated('a <details> ')}\n\nA <details>x</details> b`)
  inTime('setext headings cut after a closing tag', repeated('a <details>x</details> b\n---\n'))
  inTime('details tags in indented code inside a block', `x <details>\n\n${repeated('    a </details> <details>\n')}\n</details> b`)
  inTime('details tags in an HTML table inside a block', `x <details>\n\n<table>\n${repeated('<tr><td></details><details></td></tr>\n')}</table>\n\n</details> b`)
  inTime('one long line of uncounted tags in a block', `<details>\n${repeated('`</details>` [</details>] ')}`)
})

test('a paragraph of thousands of wrapped lines is joined in time that grows with its length', () => {
  inTime('plain lines', 'wrapped text of one line here\n'.repeat(12_000))
  inTime('lines with marks', '[a] ==b== $c$ `d` <e> [[f]]\n'.repeat(8_000))
  inTime('display math openers', '$$ a\n'.repeat(20_000))
  inTime('html comment openers', 'x <!-- a\n'.repeat(20_000))
  inTime('tags that never close', '<img\n<tr><td>\n<details><summary>\n'.repeat(5_000))
})

test('references, nested lists, many images and chunks of a very long line are read in time too', () => {
  inTime('references', `${repeated('[a][b] [c] [d] ')}\n\n[c]: https://c.com\n[b]: https://b.com`)
  inTime('labels in brackets', repeated('[a] '))
  inTime('nested list', Array.from({ length: 400 }, (_unused, level) => `${' '.repeat(level * 2)}- item\n`).join(''))
  inTime('html table', `<table>\n${repeated('<tr><td>a</td><td>')}\n</table>`)
  inTime('chunks of one long line', 'a'.repeat(SIZE * 2))
})
