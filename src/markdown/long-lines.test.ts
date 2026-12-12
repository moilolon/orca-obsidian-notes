import { assert, test } from 'orca/testing'
import { cpuUsage } from 'node:process'
import { AUTOLINK_LITERAL, mapOutsideCode, mathBlocksAsCode, stripComments } from './code'
import { noteTags } from './front-matter'
import { inlineRuns } from './inline'
import { headingText, plainSnippet } from './plain'
import { codeLines, fileLinks, noteLinks, noteSegments } from './segments'

/** About this many characters of a note: seconds when a pass is linear, minutes when one is quadratic or worse. */
const SIZE = 20_000
/** Loose: a few times what a machine needs for the linear passes, so a slow runner does not fail it. */
const LIMIT_MS = 4000
/** How many times a read or a case that fails is measured before the test fails: a burst of load slows one measure, a square every one. */
const ATTEMPTS = 3

/**
 * The processor time the test's process spends while `read` reads `text`, in milliseconds: every thread of it, garbage
 * collection included, but not the time it waits while other work has the processor, which a loaded machine adds to the
 * clock's. It counts in steps of up to 16 ms (Windows), which a limit of seconds does not feel.
 */
function processorTimeOf(read: (text: string) => unknown, text: string): number {
  const before = cpuUsage()
  read(text)
  const spent = cpuUsage(before)
  return (spent.user + spent.system) / 1000
}

/** What the reader and the worker run over a note: its segments, its links to notes and files, and its tags. */
function readAll(text: string): void {
  noteSegments(text, 'Docs/Note.md')
  noteLinks(text, 'Docs/Note.md')
  fileLinks(text, 'Docs/Note.md')
  noteTags(text)
}

/** `unit` repeated up to `SIZE` characters. */
const repeated = (unit: string): string => unit.repeat(Math.ceil(SIZE / unit.length))

/** The processor time `readAll` takes, failing the test when each of `ATTEMPTS` reads takes the limit. */
function inTime(name: string, text: string): void {
  let took = Infinity
  for (let attempt = 0; attempt < ATTEMPTS && took >= LIMIT_MS; attempt++) took = Math.min(took, processorTimeOf(readAll, text))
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

/** The time the smaller read of `grows` is brought to, at least and at most: below it what every read costs once hides how the read grows, above it the test is slow. */
const SETTLE_MS = 2
const SETTLED_MS = 8
/** The smaller sizes `grows` may halve or double `SIZE` to: past the bounds of `code.ts` several times over, so no read is cut short by the text's end. */
const MIN_SIZE = SIZE / 4
const MAX_SIZE = SIZE * 2
/** The most the larger text of `grows` holds: past about a million characters V8 reads some patterns another way, a step in time that is no power. */
const LARGEST = 1_000_000
/** How many times larger the larger text of `grows` is: a linear read takes about as many times as long, one that grows with the square that many times squared. */
const FACTOR = 16
/** A few milliseconds for the noise of a read still quick at `MAX_SIZE`, where a square would take seconds. */
const NOISE_MS = 5

/** The best time of `read` over `text` in `rounds` reads: load on the machine only ever adds to a read's time. */
function timeOf(read: (text: string) => unknown, text: string, rounds: number = 3): number {
  let best = Infinity
  for (let round = 0; round < rounds; round++) {
    const started = performance.now()
    read(text)
    best = Math.min(best, performance.now() - started)
  }
  return best
}

/**
 * The time of one read of `text` when it is read `times` in a row, by the clock: as long a measure as one read of a text
 * `times` as large, so a loaded machine, which stretches every read longer than the slice of time it gives a process,
 * stretches the two alike, and one quick read that falls inside a slice does not make the smaller text look quicker.
 */
function inARow(read: (text: string) => unknown, text: string, times: number): number {
  const started = performance.now()
  for (let time = 0; time < times; time++) read(text)
  return (performance.now() - started) / times
}

/**
 * `read` over `make(size)` at two sizes, the larger `factor` times the smaller: a linear read takes about `factor` times as
 * long, one that grows with the size to the power `power` that many times to that power. The smaller size is `SIZE`,
 * halved or doubled until the read takes from `SETTLE_MS` to `SETTLED_MS` (within `MIN_SIZE` and `MAX_SIZE`), so a quick
 * read is timed where a square would show and a slow one does not slow the test; the two are then read in turn, the best
 * of three each, the smaller `factor` times in a row (`inARow`), so a burst of load falls on both and a loaded machine
 * stretches both alike. Fails past half way, by ratio, between linear and `power` (64 times for a square at `FACTOR`),
 * measured `ATTEMPTS` times, each one failing; and at once on a read that
 * takes `LIMIT_MS` of the processor's time, which no load adds to (the larger size is then reached by doubling, so a square
 * stops early). Says how it failed, or nothing.
 */
function grows(name: string, make: (size: number) => string, read: (text: string) => unknown, factor: number = FACTOR, power: number = 2): string | undefined {
  const largest = Math.min(MAX_SIZE, LARGEST / factor)
  let size = Math.min(SIZE, largest)
  let smallText = make(size)
  // The first read of a pattern compiles it: it is not timed.
  read(smallText)
  let small = timeOf(read, smallText)
  for (let step = small < SETTLE_MS ? 2 : small > SETTLED_MS ? 0.5 : 1; step !== 1; ) {
    const next = size * step
    if (next < MIN_SIZE || next > largest) break
    size = next
    smallText = make(size)
    small = timeOf(read, smallText)
    if ((step > 1 && small >= SETTLE_MS) || (step < 1 && small <= SETTLED_MS)) break
  }
  const limit = factor ** ((1 + power) / 2)
  const said = (large: number, of: number = factor): string => `${name}: ${Math.round(small)} ms for ${smallText.length} characters, ${Math.round(large)} ms for ${of} times as many`
  // A read that could take seconds at the larger size gets there by doubling, and stops at the first that takes `LIMIT_MS`.
  for (let of = 2; of < factor && small * limit >= LIMIT_MS; of *= 2) {
    const took = processorTimeOf(read, make(size * of))
    if (took >= LIMIT_MS) return said(took, of)
  }
  const largeText = make(size * factor)
  let failed = ''
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    let large = Infinity
    small = Infinity
    for (let round = 0; round < 3; round++) {
      small = Math.min(small, inARow(read, smallText, factor))
      const before = cpuUsage()
      large = Math.min(large, timeOf(read, largeText, 1))
      const spent = cpuUsage(before)
      // The process's processor time, which waiting for the processor does not add to, says whether the read took the limit.
      if ((spent.user + spent.system) / 1000 >= LIMIT_MS) return said(large)
    }
    if (large < limit * small + NOISE_MS) return undefined
    failed = said(large)
  }
  return failed
}

/** `before`, then `unit` repeated up to `size` characters, then `after`. */
const line = (before: string, unit: string, after: string = '') => (size: number) => before + unit.repeat(Math.ceil(size / unit.length)) + after
const runsAndLinks = (text: string): void => {
  inlineRuns(text, 'Docs/Note.md')
  noteLinks(text, 'Docs/Note.md')
}
const segments = (text: string): unknown => noteSegments(text, 'Docs/Note.md')
/** A list nested as deep as its lines are long, about `size` characters: each level as far in as the text of the item before it. */
const nested = (marker: string) => (size: number) => {
  const step = marker.length + 1
  return Array.from({ length: Math.round(Math.sqrt((2 * size) / step)) }, (_unused, level) => `${' '.repeat(level * step)}${marker} item\n`).join('')
}

test('images inside a link text that never closes are read once each, not two ways each', () => {
  inTime('a few images', `Some text [${'![a](b)'.repeat(28)}] more`)
  inTime('a few images of data', `Some text [${'![a](data:x)'.repeat(28)}] more`)
})

test('each pattern of a link, an address, a mark and a heading reads its worst line in time that grows with its length, not its square', () => {
  const cases: [string, (size: number) => string, (text: string) => unknown][] = [
    // A link's text (`LINK_TEXT`, in the runs and in `MARKDOWN_LINK`) and the images it holds (`TEXT_IMAGE`, `INNER_DESTINATION`).
    ['images in a link text that never closes', line('Some text [', '![a](b)', '] more'), runsAndLinks],
    ['images in a link text past its bound', line('[[N]] [', '![a](b) ', '](https://u)'), runsAndLinks],
    ['images of data in a link text', line('[', '![a](data:x) '), runsAndLinks],
    ['images with spaces in a link text', line('[', '![a](b c)'), runsAndLinks],
    ['images in brackets', line('[[N]] [', '[![a](b)]'), runsAndLinks],
    ['nested brackets', line('[[N]] [', '[[a]'), runsAndLinks],
    ['brackets that pair', line('[[N]] [', '[a]'), runsAndLinks],
    ['links in a link text', line('[[N]] [', '[a](b)'), runsAndLinks],
    ['brackets and bangs', line('[[N]] ', '[!'), runsAndLinks],
    ['bangs', line('[[N]] [', '!'), runsAndLinks],
    ['escapes in a link text', line('[[N]] [', '\\[a'), runsAndLinks],
    ['labels with code, math, strong text and wikilinks', line('[[N]] ', '[`a` $b$ **c** [[d]]](https://u) '), runsAndLinks],
    // A destination (`bareAddress`, `INNER_DESTINATION`): parentheses that pair, and ones that never do.
    ['parentheses that pair', line('[[N]] [x](', '(a)'), runsAndLinks],
    ['open parentheses', line('[[N]] [x](', '('), runsAndLinks],
    ['destinations that never close', line('[[N]] ', '](a('), runsAndLinks],
    ['images that never close', line('[[N]] ', '![a]('), segments],
    ['image addresses of parentheses', line('![a](', 'b(c)'), segments],
    // A highlight (`HIGHLIGHT`) and what it may not cross, strong text (`STRONG`, `UNDERSCORE_STRONG`).
    ['a highlight over math, tags and wikilinks', line('[[N]] == ', '$a$ <b> [[c]] '), runsAndLinks],
    ['a highlight over math and code', line('[[N]] ==x ', '$a$ `b` '), runsAndLinks],
    ['equals signs', line('[[N]] ', '='), runsAndLinks],
    ['highlights that never close', line('[[N]] ', '==a '), runsAndLinks],
    ['strong marks that never close', line('[[N]] ', '**a ==b '), runsAndLinks],
    ['underscores inside words', line('[[N]] ', 'x__a '), runsAndLinks],
    // An autolink (`AUTOLINK_TEXT`, `AUTOLINK`, and `HTML_TAG`, which leaves it), and GFM's autolink literal (`AUTOLINK_LITERAL`).
    ['autolinks that never close', line('[[N]] ', '<a@b <ftp://'), runsAndLinks],
    ['autolinks in a heading', line('## ', '<a:b '), segments],
    ['underscores before words', line('', '_a'), (text) => [...text.matchAll(AUTOLINK_LITERAL)]],
    ['underscores before www', line('', '_www.a'), (text) => [...text.matchAll(AUTOLINK_LITERAL)]],
    ['www and underscores', line('', 'www.a_'), (text) => [...text.matchAll(AUTOLINK_LITERAL)]],
    // A heading (`headingOf`) and its plain text (`INLINE_MARKS` of `plain.ts`).
    ['a heading of spaces and hashes', line('## [[N]] a', ' #', ' b'), segments],
    ['destinations in a plain heading', line('## ', '](a '), headingText],
    ['parentheses in a plain heading', line('## ', ']((a)'), headingText],
    // Inline code (`codeSpans`): a long run of backticks, after text so it is no fence, and runs of fewer and fewer.
    ['a run of backticks', line('a ', '`'), readAll],
    ['a run of backticks in the runs', line('[[N]] ', '`'), runsAndLinks],
    ['a run of backticks in a plain heading', line('## ', '`'), headingText],
    // A search hit as plain text (`plainSnippet`): links and wikilinks that never close.
    ['brackets in a search hit', line('', '[a '), plainSnippet],
    ['wikilinks in a search hit', line('', '[[a '), plainSnippet],
    ['images in a search hit', line('', '![a '), plainSnippet],
    // Guards, linear on `main` too: alternatives that read the same characters, a `data:` address and a bare one, strong text and emphasis.
    ['a guard: data addresses a bracket ends', line('[[N]] ', '](data:a]'), runsAndLinks],
    ['a guard: strong marks and emphasis', line('[[N]] ', '**a *b '), runsAndLinks],
    // Display math (`mathBlocksAsCode`): each `$$` line closes the one before it.
    ['lines of display math marks', (size) => '$$\n'.repeat(Math.ceil(size / 3)), (text) => mathBlocksAsCode(text.split('\n'))],
    // An HTML comment's opening in a line of tags (`stripComments`, which asks whether it is inside one).
    ['comment openings among tags', line('a ', '<b> <!--'), (text) => stripComments(text)]
  ]
  const failed = cases.map(([name, make, read]) => grows(name, make, read)).filter(Boolean)
  assert.deepEqual(failed, [])
})

test('a deep list and runs of backticks, each shorter, are read in time that grows with their size, not with their depth or count too', () => {
  // A size that grows with the square of the depth or of the count, so a cost per line or per run that grows with it makes
  // the size to the power 1.5, which a larger factor tells from linear: 256 times for the lists, where a cost per line that
  // grows with the depth gives 4,096 times against a limit of 1,024 (64 for inline code, past whose million characters V8
  // reads its patterns another way). Each case times the one function that reads it, so
  // the rest of the reading, linear, does not hide it: the items a line is inside (`codeLines`) and inline code (`mapOutsideCode`).
  const lines = (text: string): unknown => codeLines(text.split('\n'))
  const shorter = (size: number): string => `a ${Array.from({ length: Math.round(Math.sqrt(size * 2)) }, (_unused, at) => '`'.repeat(at + 1)).reverse().join(' ')}`
  const failed = [
    grows('a deep list', nested('-'), lines, 256, 1.5),
    grows('a deep numbered list', nested('1.'), lines, 256, 1.5),
    grows('runs of backticks, each shorter', shorter, (text) => mapOutsideCode(text, (prose) => prose), 64, 1.5)
  ].filter(Boolean)
  assert.deepEqual(failed, [])
})

test("each pattern of a link in a link's text, an address, a tag's name, an HTML block, a quote and an escape reads its worst line in linear time", () => {
  const cases: [string, (size: number) => string, (text: string) => unknown][] = [
    // A link's text refuses only the brackets a destination follows (`linkDestination` in `LINK_TEXT`).
    ['brackets that no destination follows', line('[[N]] [', '[a](b y'), runsAndLinks],
    ['brackets before a destination that never closes', line('[[N]] [', '[a]('), runsAndLinks],
    ['brackets before parentheses', line('[[N]] [', '[a](b(c)'), runsAndLinks],
    ['images that no destination follows', line('[[N]] [', '![a](b y'), runsAndLinks],
    ['images that never close in a link text', line('[', '![a](b'), runsAndLinks],
    // The bracket pairs inside it, one level down (`BRACKETED_TEXT`): links, images and destinations there too.
    ['links in brackets in a link text', line('[[N]] [x [', '[a](b) '), runsAndLinks],
    ['images in brackets in a link text', line('[[N]] [x [', '![a](b) '), runsAndLinks],
    ['brackets in brackets that no destination follows', line('[[N]] [', '[[a](b y) '), runsAndLinks],
    ['brackets in brackets before a destination that never closes', line('[[N]] [', '[[a]('), runsAndLinks],
    ['images that never close in brackets', line('[[N]] [x [', '![a](b'), runsAndLinks],
    // A code span in a link's text, read whole at every level (`CODE_IN_TEXT`), and runs of backticks that never close.
    ['backticks that never close in a link text', line('[[N]] [', 'a `'), runsAndLinks],
    ['runs of backticks that never close in a link text', line('[[N]] [', '`a ``b ```c ````d '), runsAndLinks],
    ['backticks that never close in brackets in a link text', line('[[N]] [x [', 'a ``'), runsAndLinks],
    ['backticks that never close two levels down', line('[[N]] [x [y [', '```a '), runsAndLinks],
    ['code spans holding brackets in a link text', line('[[N]] [', '`](b.md)` [x](b y) '), runsAndLinks],
    ['code spans that close past a link text', line('[[N]] ', '[a `b](c.md) '), runsAndLinks],
    ['code spans in a link text in a callout', line('> [!note] T\n> ', '[a [x](b y) `](b.md)` '), readAll],
    // The brackets a note link leaves open, each escaped once (`replaceNoteLinks`), and schemes in capitals.
    ['links inside links in a callout', line('> [!note] T\n> ', '[a [b](c.md) '), readAll],
    ['open brackets before a link in a task', line('- [ ] ', '[ ', '[b](c.md)'), readAll],
    ['schemes in capitals', line('> [!note] T\n> ', '[x](HTTPS://E.COM) '), readAll],
    ['open brackets after addresses', line('> [!note] T\n> ', 'https://e.com/a[ [b](c.md) '), readAll],
    ['open brackets in one long address', line('> [!note] T\n> https://e.com/', 'a[', ' [b](c.md)'), readAll],
    ['open brackets in tags and autolinks', line('> [!note] T\n> ', '<span title="["> <https://e.com/[x> [b](c.md) '), readAll],
    ['titles of links inside links', line('## ', '[a [b](c.md) d](e.md) '), readAll],
    ['callout titles of links inside links', line('> [!note] ', '[a [b](c.md) d](e.md) '), readAll],
    // A bare address (`WEB_ADDRESS_PATH`), in the runs and in what stays whole.
    ['an address of open parentheses', line('[[N]] https://', 'a('), runsAndLinks],
    ['an address of open brackets', line('[[N]] https://', 'a['), runsAndLinks],
    ['an address of parentheses and brackets', line('[[N]] https://', '(a[b]('), runsAndLinks],
    ['an address of bangs before brackets', line('[[N]] https://e.com/', '!['), runsAndLinks],
    ['an address of carets before brackets', line('[[N]] https://e.com/', '^[a'), runsAndLinks],
    ['an address of nested parentheses', line('[[N]] https://', '((a)'), runsAndLinks],
    ['an address of pairs', line('[[N]] https://', '(a)[b]'), runsAndLinks],
    ['addresses of open parentheses', line('[[N]] ', 'https://a( '), runsAndLinks],
    ['an address in Markdown', line('https://', '(a[b]('), segments],
    // A tag's name (`TAG_NAME`).
    ['names with a colon', line('[[N]] ', '<a:'), runsAndLinks],
    ['names with a colon in a heading', line('## ', '<a:'), segments],
    // Strong text and a highlight, never across what stays whole.
    ['strong marks across code', line('[[N]] ', '**a `b** c` '), runsAndLinks],
    ['strong text past marks in tags', line('[[N]] **a ', '<b title="**"> '), runsAndLinks],
    ['strong text past marks in code', line('[[N]] **a ', '`b**` '), runsAndLinks],
    ['strong marks before marks in code', line('[[N]] ', '**a `b**` '), runsAndLinks],
    ['strong marks that open beside code', line('[[N]] ', '**`**` '), runsAndLinks],
    ['underscore marks that open beside code', line('[[N]] ', '__`__` '), runsAndLinks],
    ['underscores before marks in code', line('[[N]] ', '__a `b__` '), runsAndLinks],
    ['highlights across code', line('[[N]] ', '==a `b== `c '), runsAndLinks],
    ['highlights holding tags', line('', '==a <b>c</b> '), segments],
    // The tags of an HTML block (`blockTags`), and the text after its closing tag.
    ['closing tags in code inside a block', line('<div>\n', 'a `</div>` \\</div> '), segments],
    ['closing tags in indented code inside a block', line('<div>\n\n', '    </div>\n'), segments],
    ['blocks on one line', line('', '<div></div>'), readAll],
    ['blocks and text on one line', line('', '<p>a</p> '), readAll],
    ['closing tags after a block', line('<div>\na\n</div>', '</div>'), readAll],
    ['tables and text on one line', line('', '<table><tr><td>a</td></tr></table> [[N]] '), readAll],
    // Blocks only a looser reading closes (`READINGS`, `blockCloser`): each one sought once, never by a reading per line.
    ['blocks closed by an indented tag', line('', '<div>\n\n    </div> [a](b.md)\n\n'), readAll],
    ['blocks closed by a tag in code', line('', '<p>\nUse `</p>` x\n\n'), readAll],
    ['tables closed by an indented tag', line('', '<table>\n\n    </table>\n\n'), readAll],
    ['tables closed by a tag in code', line('', '<table> W\n\nUse `</table>` x\n\n'), readAll],
    ['details closed by an indented tag', line('', '<details>\n<summary>S</summary>\n\n    </details>\n\n'), readAll],
    ['details closed by a tag in code', line('', '<details>\nUse `</details>` x\n\n'), readAll],
    ['details in a line closed nowhere strictly', line('', 'Text <details><summary>S</summary>\n\n    </details>\n\n'), readAll],
    // Quote marks and the tabs after them (`unquoted`).
    ['quote marks and tabs', line('', '>\t'), readAll],
    ['quote marks, spaces and tabs', line('', '> \t'), readAll],
    // A heading's escapes (`headingText`).
    ['escapes in a plain heading', line('## ', '\\#'), headingText]
  ]
  for (const [name, make, read] of cases) grows(name, make, read)
})
