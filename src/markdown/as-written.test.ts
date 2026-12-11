import { assert, test } from 'orca/testing'
import { stripComments } from './code'
import { replaceWikilinks } from './links'
import { joinWrappedLines, noteSegments } from './segments'
import type { Segment } from './types'

/** What a note reads as, and what its CRLF twin reads as: the same, which every test below asserts too. */
function read(text: string, notePath: string = 'Note.md'): Segment[] {
  const lf = noteSegments(text, notePath)
  assert.deepEqual(noteSegments(text.replace(/\n/g, '\r\n'), notePath), lf)
  return lf
}

/** The text of the one Markdown segment a note reads as. */
function only(text: string): string {
  const segments = read(text)
  assert.equal(segments.length, 1)
  assert.equal(segments[0].kind, 'markdown')
  return (segments[0] as Extract<Segment, { kind: 'markdown' }>).text
}

test('keeps the lines of an indented code block as written, not joined into one', () => {
  const block = 'A paragraph before it.\n\n    code line one\n    code line two\n\nAfter it.'
  assert.equal(only(block), block)
  const tabbed = 'Before.\n\n\tcode one\n\tcode two\n\nAfter.'
  assert.equal(only(tabbed), tabbed)
  assert.equal(only('    first\n    second'), '    first\n    second')
  assert.deepEqual(joinWrappedLines(['Text', '', '    a', '    b']), ['Text', '', '    a', '    b'])
})

test('still joins the lines a paragraph or a list item wraps over, indented or not', () => {
  assert.equal(only('One\n    two\n\nThree\n\tfour'), 'One two\n\nThree four')
  // A paragraph of a list item, indented under it, is prose, not code.
  assert.equal(only('- item\n\n\tsecond\n\twrapped\n\n- next\n\n    third\n    wrapped'), '- item\n\n\tsecond wrapped\n\n- next\n\n    third wrapped')
})

test('keeps a setext heading underline on a line of its own', () => {
  assert.equal(only('A heading\n---------\n\nAnother\n=======\n\nText'), 'A heading\n---------\n\nAnother\n=======\n\nText')
  assert.equal(only('Short\n--\n'), 'Short\n--\n')
})

test('keeps each link reference definition on a line of its own', () => {
  const text = 'See [a] and [b].\n\n[a]: https://example.com/a "Title"\n[b]: https://example.com/b\n[c]: <https://example.com/c>\n'
  assert.equal(only(text), text)
  // A footnote definition keeps its wrapped lines joined, as before.
  assert.equal(only('Text.[^1]\n\n[^1]: A footnote\n    on two lines.\n'), 'Text.[^1]\n\n[^1]: A footnote on two lines.\n')
})

test('keeps the lines of a definition list as written', () => {
  const text = 'Term one\n: The first definition.\n\nTerm two\n: One,\n: and two.'
  assert.equal(only(text), text)
})

test('joins a wrapped line that starts with inline HTML or an autolink, not one that starts a block', () => {
  assert.equal(only('Press <kbd>Ctrl</kbd> and\n<mark>marked</mark> and\n<https://example.com/a> end'), 'Press <kbd>Ctrl</kbd> and <mark>marked</mark> and <https://example.com/a> end')
  assert.equal(only('Text\n<br>\nmore'), 'Text\n<br>\nmore')
  // A picture on a line of its own stays its own segment.
  assert.deepEqual(read('Text\n<img src="a.png">\nmore').map((segment) => segment.kind), ['markdown', 'image', 'markdown'])
})

test('hides a comment of Obsidian inside a line (it already did: this holds it)', () => {
  assert.equal(only('Before %%hidden%% after'), 'Before  after')
  assert.equal(only('- item %%hidden%% text\n- other'), '- item  text\n- other')
  const callout = read('> [!note] A %%hidden%% title\n> A body %%hidden%% text')[0]
  assert.deepEqual(callout, { kind: 'callout', tone: 'accent', title: 'A  title', text: 'A body  text' })
})

test('hides a comment of HTML, inline or over several lines, but not in code', () => {
  assert.equal(stripComments('Before <!-- hidden --> after'), 'Before  after')
  assert.equal(stripComments('A\n<!--\nall\nof it\n-->\nB'), 'A\nB')
  assert.equal(stripComments('A <!-- one\ntwo --> B'), 'A \n B')
  assert.equal(stripComments('Keep `<!-- code -->` and\n```\n<!-- fenced -->\n```'), 'Keep `<!-- code -->` and\n```\n<!-- fenced -->\n```')
  assert.equal(stripComments('A <!-- %% --> B %% c %% D'), 'A  B  D')
  assert.equal(stripComments('A %% <!-- %% B <!-- c -->'), 'A  B ')
  assert.equal(only('Before <!-- a comment --> after.\n\n<!--\nA block\ncomment\n-->\n\nEnd.'), 'Before  after.\n\n\nEnd.')
  const origins: number[] = []
  const text = 'A\n<!--\nx\n-->\nB <!-- y --> C\n\nD'
  assert.equal(stripComments(text, origins), 'A\nB  C\n\nD')
  assert.deepEqual(origins, [0, 4, 5, 6])
})

test('a task keeps its line number and its line as written when a comment of HTML is in it', () => {
  const [tasks] = read('<!-- top -->\n- [ ] Pay <!-- later --> the bill 📅 2026-02-05\n')
  assert.equal(tasks.kind, 'tasks')
  const [task] = (tasks as Extract<Segment, { kind: 'tasks' }>).items
  assert.equal(task.text, 'Pay  the bill')
  assert.equal(task.line, 2)
  assert.equal(task.raw, '- [ ] Pay <!-- later --> the bill 📅 2026-02-05')
})

test('reads a details block like the rest of a README HTML block: its summary becomes bold text, no tag is left', () => {
  const block = '<details>\n<summary>A details block</summary>\n\nThe hidden text.\n\n</details>\n\nAfter.'
  const segments = read(block)
  const text = segments.map((segment) => (segment.kind === 'markdown' ? segment.text : '')).join('')
  assert.ok(!/<\/?(?:details|summary)/i.test(text), text)
  assert.ok(text.includes('**A details block**'), text)
  assert.ok(text.includes('The hidden text.'), text)
  assert.ok(text.includes('After.'), text)
  const open = read('<details open><summary>Title <b>one</b></summary>Body line.</details>')
  assert.ok(!JSON.stringify(open).includes('<summary'), JSON.stringify(open))
  assert.ok(!JSON.stringify(open).includes('<details'), JSON.stringify(open))
  assert.ok(JSON.stringify(open).includes('Body line.'))
})

test('reads a simple HTML table as a Markdown table, lined up as the table says', () => {
  const table = '<table>\n  <tr><th>Head</th><th>Other</th></tr>\n  <tr><td>cell</td><td>a <b>bold</b> | bar</td></tr>\n  <tr><td>last</td></tr>\n</table>'
  assert.deepEqual(read(table), [{ kind: 'markdown', text: '| Head | Other |\n| --- | --- |\n| cell | a <b>bold</b> \\| bar |\n| last |  |' }])
  const centered = '<table align="center">\n<thead><tr><th>A</th></tr></thead>\n<tbody>\n<tr><td>1</td></tr>\n</tbody>\n</table>'
  assert.deepEqual(read(centered), [{ kind: 'markdown', text: '| A |\n| --- |\n| 1 |', align: 'center' }])
})

test('hands on a table it cannot read as Markdown whole, its tags kept', () => {
  const noHead = '<table>\n  <tr><td>a</td><td>b</td></tr>\n</table>'
  assert.deepEqual(read(noHead), [{ kind: 'markdown', text: noHead }])
  const spans = '<table>\n  <tr><th colspan="2">Wide</th></tr>\n  <tr><td>a</td><td>b</td></tr>\n</table>'
  assert.deepEqual(read(spans), [{ kind: 'markdown', text: spans }])
  const cellImage = '<table>\n  <tr><th>Pic</th></tr>\n  <tr><td><img src="a.png"></td></tr>\n</table>'
  assert.deepEqual(read(cellImage), [{ kind: 'markdown', text: cellImage, images: [{ src: 'a.png', alt: '', target: 'a.png' }] }])
})

test('reads a table inside a div, and the text after a table, as before', () => {
  const text = '<div align="center">\n\n<table>\n<tr><th>A</th></tr>\n<tr><td>1</td></tr>\n</table>\n\nAfter.\n\n</div>'
  assert.deepEqual(read(text), [
    { kind: 'markdown', text: '| A |\n| --- |\n| 1 |', align: 'center' },
    { kind: 'markdown', text: '\nAfter.\n\n', align: 'center' }
  ])
})

test('an embed with a size is the note or the file, not its size', () => {
  assert.equal(replaceWikilinks('![[Garden target|200]] ![[pic.png|120x80]] ![[Note|the alias]] ![[Note]] [[Note|200]]'), '*(Garden target)* *(pic.png)* *(the alias)* *(Note)* **200**')
  assert.equal(only('A sized embed: ![[Garden target|200]] and an image ![[Pictures/swatch.png|120]]'), 'A sized embed: *(Garden target)* and an image *(Pictures/swatch.png)*')
  const [rich] = read('![[Garden target#Tools|200]] and [[Other]]')
  assert.deepEqual(rich, {
    kind: 'rich',
    runs: [
      { kind: 'text', text: '(Garden target#Tools) and ' },
      { kind: 'note', text: 'Other', target: 'Other' }
    ]
  })
})

test('a linked image in a line is one link, not a link to its picture', () => {
  const plain = read('A linked image: [![A swatch](Pictures/swatch.png)](https://example.com/x)', 'Doc.md')
  assert.equal(plain.length, 1)
  assert.equal(plain[0].kind, 'markdown')
  const [rich] = read('A linked image: [![A swatch](Pictures/swatch.png)](https://example.com/x) and [[Other]]', 'Doc.md')
  assert.deepEqual(rich, {
    kind: 'rich',
    runs: [
      { kind: 'text', text: 'A linked image: ' },
      { kind: 'link', text: 'A swatch', href: 'https://example.com/x' },
      { kind: 'text', text: ' and ' },
      { kind: 'note', text: 'Other', target: 'Other' }
    ]
  })
})

test('keeps the lines of display math as written, not joined into one', () => {
  const math = 'Before.\n\n$$\n\\begin{aligned}\na &= 1 \\\\\nb &= 2\n\\end{aligned}\n$$\n\nAfter it,\nwrapped.'
  assert.equal(only(math), math.replace('After it,\nwrapped.', 'After it, wrapped.'))
  assert.equal(only('$$ x = 1 $$\nand on\n'), '$$ x = 1 $$ and on\n')
  assert.equal(only('Math $$\nx\ny\n$$'), 'Math $$\nx\ny\n$$')
})

test('a details block has no empty lines where its summary was', () => {
  const segments = read('<details>\n<summary>Title</summary>\n\nBody.\n\n</details>')
  assert.deepEqual(segments, [{ kind: 'markdown', text: '\n**Title**\n\nBody.\n\n' }])
})

test('hides the id of a block, which Obsidian shows nowhere, and nothing else that has a caret', () => {
  assert.equal(only('A paragraph that can be linked to. ^sample-block\n\nAnother.'), 'A paragraph that can be linked to.\n\nAnother.')
  assert.equal(only('- An item ^item-1\n- Next'), '- An item\n- Next')
  assert.equal(only('| a |\n| - |\n\n^table-id\n\nEnd'), '| a |\n| - |\n\n\n\nEnd')
  const callout = read('> [!note] Title\n> Body ^call-id')[0]
  assert.deepEqual(callout, { kind: 'callout', tone: 'accent', title: 'Title', text: 'Body' })
  // Not at the end of the line, not after text with no space, not in code, not an inline footnote.
  const kept = 'x^2 and ^not-last here\n\nA footnote.^[text] and `code ^id`\n\n```\nfenced ^id\n```\n\n    indented ^id'
  assert.equal(only(kept), kept)
  const [tasks] = read('- [ ] A task ^task-id\n')
  assert.deepEqual(tasks.kind === 'tasks' && [tasks.items[0].text, tasks.items[0].raw], ['A task', '- [ ] A task ^task-id'])
})
