import { assert, test } from 'orca/testing'
import { cpuUsage } from 'node:process'
import { stripComments } from './code'
import { isReferenceDefinition, replaceWikilinks } from './links'
import { inlineRuns } from './inline'
import { allSegments, fileLinks, joinWrappedLines, noteLinks, noteSegments } from './segments'
import type { Inline, Segment, Task } from './types'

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
  const lines = ['[a]: https://example.com/a "Title"', '[b]: https://example.com/b', '[c]: <https://example.com/c>', 'Text,', 'wrapped.']
  assert.deepEqual(joinWrappedLines(lines), ['[a]: https://example.com/a "Title"', '[b]: https://example.com/b', '[c]: <https://example.com/c>', 'Text, wrapped.'])
  // A footnote definition keeps its wrapped lines joined, as before.
  assert.equal(only('Text.[^1]\n\n[^1]: A footnote\n    on two lines.\n'), 'Text.[^1]\n\n[^1]: A footnote on two lines.\n')
})

test('keeps the lines of a definition list as written', () => {
  const text = 'Term one\n: The first definition.\n\nTerm two\n: One,\n: and two.'
  assert.equal(only(text), text)
})

test('joins a wrapped line that starts with inline HTML or an autolink, not one that starts a block', () => {
  assert.equal(only('Press <kbd>Ctrl</kbd> and\n<span>marked</span> and\n<https://example.com/a> end'), 'Press <kbd>Ctrl</kbd> and <span>marked</span> and <https://example.com/a> end')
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

test('reads a details block as a fold: its summary the title, its body read like the rest, no tag left', () => {
  const block = '<details>\n<summary>A details block</summary>\n\nThe hidden text.\n\n</details>\n\nAfter.'
  const segments = read(block)
  assert.equal(segments.length, 2)
  const fold = segments[0] as Extract<Segment, { kind: 'fold' }>
  assert.equal(fold.kind, 'fold')
  assert.equal(fold.title, 'A details block')
  assert.equal(fold.open, false)
  assert.ok(!/<\/?(?:details|summary)/i.test(JSON.stringify(segments)), JSON.stringify(segments))
  assert.ok(JSON.stringify(fold.segments).includes('The hidden text.'))
  assert.ok(JSON.stringify(segments[1]).includes('After.'))
  const open = read('<details open><summary>Title <b>one</b></summary>Body line.</details>')
  assert.deepEqual(open, [{ kind: 'fold', title: 'Title one', open: true, segments: [{ kind: 'markdown', text: 'Body line.' }] }])
})

test('a details block is open only with the open attribute, and says nothing of a summary it has none of', () => {
  const fold = (text: string) => read(text)[0] as Extract<Segment, { kind: 'fold' }>
  assert.equal(fold('<details OPEN>\n<summary>T</summary>\nx\n</details>').open, true)
  assert.equal(fold('<details open="">\n<summary>T</summary>\nx\n</details>').open, true)
  assert.equal(fold('<details title="open" data-x=\'open\'>\n<summary>T</summary>\nx\n</details>').open, false)
  assert.equal(fold('<details>\nJust a body.\n</details>').title, '')
  assert.equal(fold('<details><summary> <img src="p.png"> </summary>x</details>').title, '')
  assert.equal(fold('<details><summary>A **bold** [link](https://e.com)\n  title</summary>x</details>').title, 'A bold link title')
})

test('a details block inside a details block is a fold inside the fold, and a task inside it keeps its line in the file', () => {
  const [outer] = read('<details open>\n<summary>Outer</summary>\n\nOuter text.\n\n<details>\n<summary>Inner</summary>\n\n- [ ] A task\n\n</details>\n\n</details>') as Extract<Segment, { kind: 'fold' }>[]
  assert.equal(outer.title, 'Outer')
  assert.equal(outer.segments.length, 2)
  const inner = outer.segments[1] as Extract<Segment, { kind: 'fold' }>
  assert.equal(inner.kind, 'fold')
  assert.equal(inner.title, 'Inner')
  assert.equal(inner.open, false)
  assert.deepEqual(inner.segments, [{ kind: 'tasks', items: [{ level: 0, status: 'todo', text: 'A task', line: 9, raw: '- [ ] A task' }] }])
})

test('a details block inside a div is a fold, aligned like what it holds', () => {
  const [div] = read('<div align="center">\n<details>\n<summary>S</summary>\n\nText.\n\n</details>\n</div>') as Extract<Segment, { kind: 'fold' }>[]
  assert.equal(div.kind, 'fold')
  assert.deepEqual(div.segments, [{ kind: 'markdown', text: 'Text.\n\n', align: 'center' }])
})

test('allSegments reaches what a fold holds, in order', () => {
  const kinds = allSegments(read('Before.\n\n<details>\n<summary>S</summary>\n\n![](a.png)\n\n<details><summary>T</summary>\n\n## H\n\n</details>\n\n</details>')).map((segment) => segment.kind)
  assert.deepEqual(kinds, ['markdown', 'fold', 'image', 'fold', 'heading'])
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
  // Where the panel draws no button, an embed of a note is bold as a link is; an embed of a file stays in italics.
  assert.equal(replaceWikilinks('![[Garden target|200]] ![[pic.png|120x80]] ![[Note|the alias]] ![[Note]] [[Note|200]]'), '**Garden target** *(pic.png)* **the alias** **Note** **200**')
  assert.equal(only('A sized embed of an image: ![[Pictures/swatch.png|120]]'), 'A sized embed of an image: ![Pictures/swatch.png](<Pictures/swatch.png>)')
  const [rich] = read('![[Garden target#Tools|200]] and [[Other]]')
  assert.deepEqual(rich, {
    kind: 'rich',
    runs: [
      { kind: 'note', text: 'Garden target#Tools', target: 'Garden target', embed: true },
      { kind: 'text', text: ' and ' },
      { kind: 'note', text: 'Other', target: 'Other' }
    ]
  })
})

test('an image in a paragraph with an embed of a note is its alt text, as beside a link; on a line of its own it is still an image', () => {
  const alone = read('An image ![[pic.png]] beside [[Note]]', 'Doc.md')
  const embed = read('An image ![[pic.png]] beside ![[Note]]', 'Doc.md')
  assert.deepEqual(embed, [{ kind: 'rich', runs: [{ kind: 'text', text: 'An image (pic.png) beside ' }, { kind: 'note', text: 'Note', target: 'Note', embed: true }] }])
  assert.deepEqual(alone, [{ kind: 'rich', runs: [{ kind: 'text', text: 'An image (pic.png) beside ' }, { kind: 'note', text: 'Note', target: 'Note' }] }])
  assert.equal(read('![[pic.png]]', 'Doc.md')[0].kind, 'image')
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
  const math = ['Before.', '', '$$', '\\begin{aligned}', 'a &= 1 \\\\', 'b &= 2', '\\end{aligned}', '$$', '', 'After it,', 'wrapped.']
  assert.deepEqual(joinWrappedLines(math), [...math.slice(0, 9), 'After it, wrapped.'])
  assert.equal(only('$$ x = 1 $$\nand on\n'), '`x = 1` and on\n')
  // A $$ that does not start a line is prose (a price), not a block.
  assert.equal(only('Math $$\nx\ny\n$$'), 'Math $$ x y\n$$')
})

test('a details block has no empty lines where its summary was', () => {
  const segments = read('<details>\n<summary>Title</summary>\n\nBody.\n\n</details>')
  assert.deepEqual(segments, [{ kind: 'fold', title: 'Title', open: false, segments: [{ kind: 'markdown', text: 'Body.\n\n' }] }])
})

test('hides the id of a block, which Obsidian shows nowhere, and nothing else that has a caret', () => {
  assert.equal(only('A paragraph that can be linked to. ^sample-block\n\nAnother.'), 'A paragraph that can be linked to.\n\nAnother.')
  assert.equal(only('- An item ^item-1\n- Next'), '- An item\n- Next')
  assert.equal(only('| a |\n| - |\n\n^table-id\n\nEnd'), '| a |\n| - |\n\n\n\nEnd')
  const callout = read('> [!note] Title\n> Body ^call-id')[0]
  assert.deepEqual(callout, { kind: 'callout', tone: 'accent', title: 'Title', text: 'Body' })
  // Not at the end of the line, not after text with no space, not in code.
  const kept = 'x^2 and ^not-last here\n\nA caret ^ [text] and `code ^id`\n\n```\nfenced ^id\n```\n\n    indented ^id'
  assert.equal(only(kept), kept)
  const [tasks] = read('- [ ] A task ^task-id\n')
  assert.deepEqual(tasks.kind === 'tasks' && [tasks.items[0].text, tasks.items[0].raw], ['A task', '- [ ] A task ^task-id'])
})

test('an embedded image in a line of text is drawn as an image, by its name or its path', () => {
  const [segment] = read('An embed: ![[Pictures/swatch.png|120]] and ![[My pic.png|A caption]] and ![[plan.pdf]].')
  assert.deepEqual(segment, {
    kind: 'markdown',
    text: 'An embed: ![Pictures/swatch.png](<Pictures/swatch.png>) and ![A caption](<My pic.png>) and *(plan.pdf)*.',
    images: [
      { src: 'Pictures/swatch.png', alt: 'Pictures/swatch.png', target: 'Pictures/swatch.png' },
      { src: 'My pic.png', alt: 'A caption', target: 'My pic.png' }
    ]
  })
  // Code keeps it as written.
  assert.equal(only('Code `![[a.png]]` stays.'), 'Code `![[a.png]]` stays.')
})

test('a linked image is no link to a file, in the list of the files a note links to either', () => {
  assert.deepEqual(fileLinks('A linked image: [![A swatch](Pictures/swatch.png)](https://example.com/x)\n', 'Note.md'), [])
  assert.deepEqual(noteLinks('[![A swatch](Pictures/swatch.png)](Other.md)', 'Note.md'), [{ label: 'A swatch', target: 'Other.md' }])
})

test('lists a note once, whether it is linked by its name, with an alias or by its file', () => {
  const text = 'A [[Garden target]], an alias [[Garden target|the target]] and [the target](Garden%20target.md).'
  assert.deepEqual(noteLinks(text, 'Everything.md'), [{ label: 'Garden target', target: 'Garden target' }])
  assert.deepEqual(noteLinks('[a](Garden.md) then [[Garden]]', 'N.md'), [{ label: 'Garden', target: 'Garden' }])
})

test('resolves reference links and takes out their definitions, as Obsidian shows them', () => {
  const text = 'See [the ref][ref], [another][], [Shortcut] and ![a pic][pic], not [undefined] or [x] or `[ref]`.\n\n[ref]: https://example.com/r "A title"\n[another]: https://example.com/a\n[shortcut]: <https://example.com/s>\n[pic]: https://example.com/p.png\n[x]: https://example.com/x\n```\n[ref]: https://in-code.example\n```\n'
  const text2 = only(text)
  assert.ok(text2.startsWith('See [the ref](https://example.com/r "A title"), [another](https://example.com/a), [Shortcut](https://example.com/s) and ![a pic](https://example.com/p.png), not [undefined] or [x](https://example.com/x) or `[ref]`.'), text2)
  assert.ok(!text2.includes('[ref]: https://example.com'), text2)
  assert.ok(text2.includes('```\n[ref]: https://in-code.example\n```'), text2)
  // A task keeps its box whatever is defined.
  const [tasks] = read('- [x] Done\n\n[x]: https://example.com/x\n')
  assert.deepEqual(tasks.kind === 'tasks' && tasks.items[0].status, 'done')
  // A note without definitions is read as it was.
  assert.equal(only('A [link][nowhere] and [text].'), 'A [link][nowhere] and [text].')
})

test('shows math as it is written, in code, since it cannot be typeset', () => {
  assert.equal(only('Inline $e^{i\\pi} + 1 = 0$ here, and $x$.'), 'Inline `e^{i\\pi} + 1 = 0` here, and `x`.')
  assert.equal(only('It costs $5 and $6, or $5-$10, or $ 7 $.'), 'It costs $5 and $6, or $5-$10, or $ 7 $.')
  assert.equal(only('Code `$a$` stays.'), 'Code `$a$` stays.')
  assert.equal(only('Before.\n\n$$\n\\int_0^1 x^2 \\, dx\n$$\n\nAfter.'), 'Before.\n\n```latex\n\\int_0^1 x^2 \\, dx\n```\n\nAfter.')
  assert.equal(only('$$ x = \\frac{1}{2} $$'), '`x = \\frac{1}{2}`')
  const [rich] = read('Math $a*b*c$ and [[Other]].')
  assert.deepEqual(rich, {
    kind: 'rich',
    runs: [
      { kind: 'text', text: 'Math ' },
      { kind: 'text', text: 'a*b*c', code: true },
      { kind: 'text', text: ' and ' },
      { kind: 'note', text: 'Other', target: 'Other' },
      { kind: 'text', text: '.' }
    ]
  })
})

test('shows a highlight as bold text, and an autolink of a www address without its brackets', () => {
  assert.equal(only('A <mark>marked</mark> and ==highlighted== text, a == b == c, `==code==`.'), 'A **marked** and **highlighted** text, a == b == c, `==code==`.')
  assert.equal(only('An angle one <www.example.com> too, and <https://example.com/a>.'), 'An angle one www.example.com too, and <https://example.com/a>.')
})

test('an <img> alone on a line keeps the side it asks for', () => {
  assert.deepEqual(read('<img src="a.png" width="60" align="right" alt="Small">'), [{ kind: 'image', target: 'a.png', alt: 'Small', width: 60, align: 'right' }])
  assert.deepEqual(read('<img src="a.png" align="center">'), [{ kind: 'image', target: 'a.png', alt: 'a.png', align: 'center' }])
  assert.deepEqual(read('<img src="a.png" width="60">'), [{ kind: 'image', target: 'a.png', alt: 'a.png', width: 60 }])
})

test('draws a callout inside a callout as a callout inside it, the text around it kept in order', () => {
  const [segment] = read('> [!note] Outer\n> The outer body.\n>\n> > [!tip] Inner\n> > The inner body,\n> > wrapped.\n>\n> Outer again.\n\nAfter.')
  assert.deepEqual(segment, {
    kind: 'callout',
    tone: 'accent',
    title: 'Outer',
    text: 'The outer body.',
    nested: [{ callout: { kind: 'callout', tone: 'success', title: 'Inner', text: 'The inner body, wrapped.' }, text: 'Outer again.' }]
  })
  const [alone] = read('> [!note] A callout with a callout inside\n> The outer body.\n>\n> > [!tip] The inner callout\n> > The inner body.')
  assert.deepEqual(alone, {
    kind: 'callout',
    tone: 'accent',
    title: 'A callout with a callout inside',
    text: 'The outer body.',
    nested: [{ callout: { kind: 'callout', tone: 'success', title: 'The inner callout', text: 'The inner body.' }, text: '' }]
  })
  const deeper = read('> [!note] One\n> > [!tip] Two\n> > > [!bug] Three\n> > > Deep.')[0]
  assert.equal(deeper.kind === 'callout' && deeper.nested?.[0].callout.nested?.[0].callout.title, 'Three')
  // A quote that is no callout, inside one, stays Markdown.
  assert.deepEqual(read('> [!note] N\n> > a quote\n> > goes on')[0], { kind: 'callout', tone: 'accent', title: 'N', text: '> a quote\n> goes on' })
})

test('an inline footnote becomes a reference footnote, its text at the end of the piece, each with a name of its own', () => {
  assert.equal(only('A sentence.^[The text.] And more.^[A second one.] `^[code]`'), 'A sentence.[^inline1] And more.[^inline2] `^[code]`\n\n[^inline1]: The text.\n[^inline2]: A second one.')
  const segments = read('One.^[First.]\n\n# Head\n\nTwo.^[Second.]')
  assert.deepEqual(segments.map((segment) => (segment.kind === 'markdown' ? segment.text : segment.kind)), ['One.[^inline1]\n\n\n[^inline1]: First.', 'heading', '\nTwo.[^inline2]\n\n[^inline2]: Second.'])
  const fenced = '```\nx^[not a note]\n```'
  assert.equal(only(fenced), fenced)
})

test('a <!-- inside a line that never closes is text, and hides nothing after it', () => {
  assert.equal(stripComments('Write <!-- to open a comment in HTML.\n\n- [ ] a task after it\n\nMore text.'), 'Write <!-- to open a comment in HTML.\n\n- [ ] a task after it\n\nMore text.')
  assert.equal(stripComments('Use <!-- here\n- [ ] task'), 'Use <!-- here\n- [ ] task')
  // One that closes, in the line or in the paragraph, is hidden; one that starts a line runs on.
  assert.equal(stripComments('A <!-- c --> B'), 'A  B')
  assert.equal(stripComments('A <!-- one\ntwo --> B'), 'A \n B')
  assert.equal(stripComments('A\n<!-- never closes\n- [ ] gone'), 'A')
  const segments = read('Write <!-- to open.\n\n- [ ] a task after it\n\nTag #later and [[Note]]')
  assert.deepEqual(segments.map((segment) => segment.kind), ['markdown', 'tasks', 'rich'])
  assert.equal(noteLinks('Write <!-- here [[Kept]]', 'N.md')[0]?.target, 'Kept')
})

test('an embedded image is an image only in the Markdown Orca draws with the images mapped', () => {
  const callout = read('> [!note] T\n> ![[cover.png]]')[0]
  assert.deepEqual(callout, { kind: 'callout', tone: 'accent', title: 'T', text: '*(cover.png)*' })
  const [tasks] = read('- [ ] ![[icon.png]] do it\n')
  assert.equal(tasks.kind === 'tasks' && tasks.items[0].text, '*(icon.png)* do it')
  const numbered = read('1. [ ] a task\n2. ![[pic.png]] an item\n')[0]
  assert.equal(numbered.kind === 'tasks' && numbered.items[1].text, '*(pic.png)* an item')
  const [heading] = read('## Title ![[pic.png]]')
  assert.deepEqual(heading, { kind: 'heading', level: 2, text: 'Title (pic.png)', markdown: '## Title *(pic.png)*', runs: [{ kind: 'text', text: 'Title (pic.png)' }] })
  // In a list that Orca draws, it is an image.
  assert.equal(only('- ![[pic.png]] item'), '- ![pic.png](<pic.png>) item')
})

test('a highlight or math is never read inside an address', () => {
  assert.equal(only('Get https://e.com/a/abc==/def== now'), 'Get https://e.com/a/abc==/def== now')
  assert.equal(only('See https://e.com/?a==b==c here and ==this=='), 'See https://e.com/?a==b==c here and **this**')
  assert.equal(only('[q](https://e.com/?q=$x$&r=1) and $y$'), '[q](https://e.com/?q=$x$&r=1) and `y`')
  assert.equal(only('[q](<https://e.com/a b?==x==>) and www.e.com/?a==b==c'), '[q](<https://e.com/a b?==x==>) and www.e.com/?a==b==c')
})

test('an inline footnote that holds a link is read whole', () => {
  assert.equal(only('Text^[see [site](https://e.com) now] end'), 'Text[^inline1] end\n\n[^inline1]: see [site](https://e.com) now')
  assert.equal(only('Text^[see [bracket] now] end'), 'Text[^inline1] end\n\n[^inline1]: see [bracket] now')
})

test('math that became code is left alone by the passes after it', () => {
  assert.equal(only('$a==b==c$ and $[[x]]$'), '`a==b==c` and `[[x]]`')
})

test('a $$ that never closes does not stop the joining after it', () => {
  assert.equal(only('Price $$5 today\nand more\n\nnext para\nwraps'), 'Price $$5 today and more\n\nnext para wraps')
  assert.equal(only('$$ alone\nthen text\n\nnext\nwraps'), '$$ alone then text\n\nnext wraps')
  assert.deepEqual(joinWrappedLines(['$$', 'x', '$$', 'a', 'b']), ['$$', 'x', '$$', 'a b'])
})

test('a reference definition is one test: a line that continues text, or prose that looks like one, is none', () => {
  assert.ok(isReferenceDefinition('[ref]: https://e.com "T"'))
  assert.ok(!isReferenceDefinition('[Note]: this matters'))
  assert.ok(!isReferenceDefinition('[^1]: a footnote'))
  assert.equal(only('[Note]: this matters\nand it wraps here'), '[Note]: this matters and it wraps here')
  assert.equal(only('- item\n  [ref]: https://e.com\n- [ref]'), '- item [ref]: https://e.com\n- [ref]')
  assert.equal(only('Some text\n[ref]: https://e.com\nand [ref] here'), 'Some text [ref]: https://e.com and [ref] here')
  // Alone after a blank line or a heading, it is a definition.
  const [, after] = read('# H\n[ref]: https://e.com\n\nSee [ref].')
  assert.equal(after.kind === 'markdown' && after.text.includes('[ref]: https'), false)
})

test('math in an alt text leaves the image whole, so it is still found', () => {
  const [segment] = read('See ![a $x$ b](cover.png) here')
  assert.deepEqual(segment, { kind: 'markdown', text: 'See ![a $x$ b](cover.png) here', images: [{ src: 'cover.png', alt: 'a $x$ b', target: 'cover.png' }] })
  const web = read('![cost $5 or $x$](https://e.com/p.png) and ==x== and $y$')[0]
  assert.deepEqual(web, { kind: 'markdown', text: '![cost $5 or $x$](https://e.com/p.png) and **x** and `y`', images: [{ src: 'https://e.com/p.png', alt: 'cost $5 or $x$' }] })
})

test('prose with prices does not open display math: only a line that starts with $$ and a later one that ends with it do', () => {
  const text = 'It costs $$5 here\nand wraps.\n\n- a list item\n  that wraps\n\nLater it costs $$6\nand wraps\n\nlast\nwraps'
  assert.equal(only(text), 'It costs $$5 here and wraps.\n\n- a list item that wraps\n\nLater it costs $$6 and wraps\n\nlast wraps')
  assert.deepEqual(joinWrappedLines(['$$ a', 'b $$', 'c', 'd']), ['$$ a', 'b $$', 'c d'])
  assert.deepEqual(joinWrappedLines(['$$ a', 'b', 'c $$', 'd', 'e']), ['$$ a', 'b', 'c $$', 'd e'])
})

test('no pass rewrites inside an image, a link destination, an address, a code span or an HTML tag', () => {
  const pic = (alt: string, src: string = 'pic.png'): { src: string; alt: string; target: string } => ({ src, alt, target: src })
  // Each line as one Markdown segment: its text, and the images found in it, as on main but for what the reader now reads.
  const rows: [string, string, ReturnType<typeof pic>[]][] = [
    // An embed's caption is the image's alt: math and a highlight in it stay as written.
    ['See ![[pic.png|a $x$ b]] here', 'See ![a $x$ b](<pic.png>) here', [pic('a $x$ b')]],
    ['- see ![[pic.png|a $x$ ==b==]] and $m$\n- next', '- see ![a $x$ ==b==](<pic.png>) and `m`\n- next', [pic('a $x$ ==b==')]],
    // An HTML tag: its attributes keep their `$`, `==`, `[ref]` and `^[`.
    ['<img src="pic.png" alt="a $x$"> and $y$', '<img src="pic.png" alt="a $x$"> and `y`', [pic('a $x$')]],
    ['Text <img src="pic.png" alt="a ==b=="> end', 'Text <img src="pic.png" alt="a ==b=="> end', [pic('a ==b==')]],
    ['Text <img\nsrc="pic.png" alt="$x$"> end', 'Text <img src="pic.png" alt="$x$"> end', [pic('$x$')]],
    ['Text <a href="https://e.com" title="$x$">link</a> and $y$', 'Text <a href="https://e.com" title="$x$">link</a> and `y`', []],
    ['Text <span title="^[x]">y</span> end', 'Text <span title="^[x]">y</span> end', []],
    ['<img alt="[ref]" src="pic.png"> text\n\n[ref]: https://e.com', '<img alt="[ref]" src="pic.png"> text\n\n', [{ src: 'pic.png', alt: '[ref]', target: 'pic.png' }]],
    // A `<!--` inside a tag opens no comment.
    ['<img src="pic.png" alt="<!-- x"> and --> y', '<img src="pic.png" alt="<!-- x"> and --> y', [pic('<!-- x')]],
    // A Markdown image whole, a `]` pair in its alt included, and a footnote mark in its alt.
    ['See ![a [b] $x$](pic.png) here', 'See ![a [b] $x$](pic.png) here', []],
    ['See ![a ^[b]](pic.png) here', 'See ![a ^[b]](pic.png) here', []],
    // An address: no reference link and no footnote inside one.
    ['See https://e.com/[ref]/x here\n\n[ref]: https://e.com', 'See https://e.com/[ref]/x here\n\n', []],
    ['See https://e.com/^[a]b here', 'See https://e.com/^[a]b here', []],
    ['See <www.e.com/a==b==> and ==c==', 'See www.e.com/a==b== and **c**', []],
    ['Mail <a==b==@e.com> now', 'Mail <a==b==@e.com> now', []],
    // A wikilink: a reference link inside one is no link.
    ['See [[a|[ref] b]] here\n\n[ref]: https://e.com', 'See [[a|[ref] b]] here\n\n', []],
    // A backtick that opens no code span keeps the math after it as written.
    ['a `b $x$ c', 'a `b $x$ c', []],
    // A highlight may hold a tag, an image or code whole.
    ['A <mark>marked $x$</mark> word', 'A **marked `x`** word', []],
    ['<mark>see ![i](pic.png) now</mark> end', '**see ![i](pic.png) now** end', [pic('i')]]
  ]
  for (const [input, text, images] of rows) {
    const segments = read(input)
    assert.equal(segments.length, 1, input)
    assert.deepEqual(segments[0], { kind: 'markdown', text, ...(images.length ? { images } : {}) }, input)
  }
  // Drawn by the panel: the tag stays one piece of text, its math unread, and goes as tags do.
  assert.deepEqual(read('See [[Note]] and <img src="pic.png" alt="$x$"> end')[0], {
    kind: 'rich',
    runs: [{ kind: 'text', text: 'See ' }, { kind: 'note', text: 'Note', target: 'Note' }, { kind: 'text', text: ' and  end' }]
  })
  // In a callout, a task and a plain numbered item.
  assert.deepEqual(read('> [!note]\n> <img src="pic.png" alt="$x$"> and $y$')[0], { kind: 'callout', tone: 'accent', title: 'Note', text: '<img src="pic.png" alt="$x$"> and `y`' })
  assert.equal((read('> [!note]\n> ![[pic.png|a $x$]] and $m$')[0] as Extract<Segment, { kind: 'callout' }>).text, '*(a $x$)* and `m`')
  const [task] = read('- [ ] do <img src="pic.png" alt="$x$"> and ![[pic.png|a $x$]] $m$')
  assert.equal(task.kind === 'tasks' && task.items[0].text, 'do <img src="pic.png" alt="$x$"> and *(a $x$)* `m`')
  const [numbered] = read('1. [ ] task\n2. see <img src="pic.png" alt="$x$">')
  assert.equal(numbered.kind === 'tasks' && numbered.items[1].text, 'see <img src="pic.png" alt="$x$">')
})

test('display math in a list item stays in the item: its fence keeps the indentation of its $$', () => {
  assert.equal(only('- item\n  $$\n  x\n  $$\n- next'), '- item\n  ```latex\n  x\n  ```\n- next')
  assert.equal(only('1. one\n   $$\n   a\n   b\n   $$\n2. two'), '1. one\n   ```latex\n   a\n   b\n   ```\n2. two')
  assert.equal(only('- item\n  $$\n  x\n$$\n- next'), '- item\n  ```latex\n  x\n  ```\n- next')
  assert.equal(only('- item\n\n  $$ x^2 $$\n\n- next'), '- item\n\n  `x^2`\n\n- next')
  // Four columns or more could be an indented code block: as written.
  assert.equal(only('Text\n\n    $$\n    x\n    $$\n\nAfter'), 'Text\n\n    $$\n    x\n    $$\n\nAfter')
  assert.equal(only('$$\nx\n$$'), '```latex\nx\n```')
})

test('every reference CommonMark resolves to a hidden definition is written out, so no address is lost', () => {
  const defs = '\n\n[1]: https://one.com\n[2]: https://two.com "Two"\n[x]: https://x.com\n[Mixed Case  Label]: https://mixed.com\n[badge]: https://e.com/ci.png\n[ci]: https://e.com/ci\n[r]: https://r.com'
  const rows: [string, string][] = [
    // One character, digits, spaces and case, in the three forms, and as images.
    ['See [1] and [2].', 'See [1](https://one.com) and [2](https://two.com "Two").'],
    ['See [X], [x][] and [text][X].', 'See [X](https://x.com), [x](https://x.com) and [text](https://x.com).'],
    ['See [mixed   case label] and [t][MIXED CASE LABEL].', 'See [mixed   case label](https://mixed.com) and [t](https://mixed.com).'],
    ['An image ![1] and ![alt][1] and ![1][].', 'An image ![1](https://one.com) and ![alt](https://one.com) and ![1](https://one.com).'],
    // `[foo][bar][baz]`: the label nothing defines links nothing, the next pair is a link.
    ['See [no][such][1] here.', 'See [no][such](https://one.com) here.'],
    // A label that holds code or a tag, and a badge: an image's reference inside a link's.
    ['See [`code` text][r] and [<b>bold</b>][r].', 'See [`code` text](https://r.com) and [<b>bold</b>](https://r.com).'],
    ['[![CI][badge]][ci] here', '[![CI](https://e.com/ci.png)](https://e.com/ci) here'],
    // An escaped bracket is no link.
    ['See \\[1] here and [1].', 'See \\[1] here and [1](https://one.com).']
  ]
  for (const [input, expected] of rows) {
    const text = only(input + defs)
    assert.equal(text.split('\n')[0], expected, input)
    // Every definition was used or names nothing left: all are hidden.
    assert.ok(!/\]: https/.test(text), text)
  }
  // A label nothing defines stays as written, and so does its definition-less neighbour.
  assert.equal(only('A [nothing] and [1].' + defs).split('\n')[0], 'A [nothing] and [1](https://one.com).')
  // A task's box, a callout's type and a footnote are no reference, and a box keeps no definition in view.
  const [tasks, rest] = read('- [x] Done and [x]\n\n[x]: https://x.com\n')
  assert.ok(tasks.kind === 'tasks' && tasks.items[0].status === 'done' && tasks.items[0].text === 'Done and [x](https://x.com)')
  assert.ok(rest === undefined || (rest.kind === 'markdown' && !rest.text.includes('[x]:')), JSON.stringify(rest))
  assert.equal(read('- [x] done\n\n[x]: https://x.com\n').length, 1)
  // `[x]` with no space after it is no box: a link, as CommonMark reads it.
  assert.equal(only('- [x]no space\n\n[x]: https://x.com').split('\n')[0], '- [x](https://x.com)no space')
  const [callout] = read('> [!note] Title\n> body [1]\n\n[!note]: https://n.com\n[1]: https://one.com')
  assert.ok(callout.kind === 'callout' && callout.title === 'Title' && callout.text === 'body [1](https://one.com)')
  // An address holds the brackets and parentheses that pair in it: no reference and no mark is read there.
  assert.equal(only('https://e.com/$x$/^[f]/[r] $y$\n\n[r]: https://r.com'), 'https://e.com/$x$/^[f]/[r] `y`\n\n')
  assert.equal(only('See https://en.wikipedia.org/wiki/A_(b)==c== and ==d==.'), 'See https://en.wikipedia.org/wiki/A_(b)==c== and **d**.')
  assert.equal(only('(see https://e.com/$x$) and [r]\n\n[r]: https://r.com'), '(see https://e.com/$x$) and [r](https://r.com)\n\n')
  // A label left in brackets where nothing reads it as a link keeps its definition in view.
  assert.equal(only('See [1\nwrapped] here.\n\n[1 wrapped]: https://w.com'), 'See [1 wrapped] here.\n\n[1 wrapped]: https://w.com')
})

test('a very long line with many whole pieces is read in time that grows with its length', () => {
  const line = '`code` <b>tag</b> [link](https://e.com/a) [[Note]] ![i](p.png) $x$ ==y== '.repeat(4000)
  // About 300,000 characters: well under a second when linear, many seconds when quadratic. The process's processor time,
  // which waiting for the processor on a loaded machine does not add to, and the best of three reads when one takes the limit.
  let best = Infinity
  for (let round = 0; round < 3 && best >= 3000; round++) {
    const before = cpuUsage()
    noteSegments(line)
    const spent = cpuUsage(before)
    best = Math.min(best, (spent.user + spent.system) / 1000)
  }
  assert.ok(best < 3000, `${Math.round(best)} ms`)
})

test('an indented code block is code for every pass, as a fence is', () => {
  // The marks, the addresses and the references of prose are read nowhere in it.
  const marks = 'Text before.\n\n    if (a==b==c) { $x$ = 1; }\n    s = "<mark>m</mark> ^[f] <www.e.com> ![[pic.png]] [[N]] ^abc"\n\nAfter.'
  assert.equal(only(marks), marks)
  assert.equal(only('    total == $sum$ ==x==\n    <www.e.com>'), '    total == $sum$ ==x==\n    <www.e.com>')
  const refs = only('Text.\n\n    let v = a[i] + b[todo]\n    [i]: https://not.a/definition\n\nAfter [todo].\n\n[todo]: https://todo.com\n[i]: https://i.com')
  assert.equal(refs.split('\n\n').slice(0, 3).join('\n\n'), 'Text.\n\n    let v = a[i] + b[todo]\n    [i]: https://not.a/definition\n\nAfter [todo](https://todo.com).')
  // The block keeps a comment of HTML, display math and an image as written: an image there is no picture.
  const kept = 'Text.\n\n    <!-- kept -->\n    $$\n    x\n    $$\n    ![a](pic.png)'
  assert.equal(only(kept), kept)
  assert.deepEqual(noteSegments('Text.\n\n    ![a](pic.png)\n\n    [[Note]]', 'Note.md').map(segment => segment.kind), ['markdown'])
  // Tabs, a heading before it and a block at the start of a quote or a callout are code too.
  assert.equal(only('Text.\n\n\t$x$ ==y=='), 'Text.\n\n\t$x$ ==y==')
  assert.equal(read('# Title\n    $x$ ==y==')[1].kind === 'markdown' && (read('# Title\n    $x$ ==y==')[1] as Extract<Segment, { kind: 'markdown' }>).text, '    $x$ ==y==')
  assert.equal(only('> Quote.\n>\n>     $x$ ==y==\n\n$z$'), '> Quote.\n>\n>     $x$ ==y==\n\n`z`')
  const [callout] = read('> [!note] Title\n> Text $a$.\n>\n>     $x$ ==y==')
  assert.ok(callout.kind === 'callout' && callout.text === 'Text `a`.\n\n    $x$ ==y==', JSON.stringify(callout))
})

test('a line indented four spaces that goes on a paragraph or a list item is prose, not code', () => {
  assert.equal(only('Text $a$\n    ==b== $c$'), 'Text `a` **b** `c`')
  assert.equal(only('- item\n\n    $x$ ==y=='), '- item\n\n    `x` **y**')
  assert.equal(only('1. item\n    $x$'), '1. item `x`')
})

test('a fence inside a quote, a callout or a list item is code for every pass, and the prose after it is not', () => {
  // A label in code is no reference, so its definition is hidden.
  assert.equal(only('> ```\n> $x$ ==y== [i]\n> ```\n> $z$\n\n[i]: https://i.com'), '> ```\n> $x$ ==y== [i]\n> ```\n> `z`\n\n')
  const [callout] = read('> [!note] Title\n> ```\n> $x$ ==y==\n> ```\n> $z$')
  assert.ok(callout.kind === 'callout' && callout.text === '```\n$x$ ==y==\n```\n`z`', JSON.stringify(callout))
  assert.equal(only('- item\n  ```\n  $x$ ==y==\n  ```\n- $z$'), '- item\n  ```\n  $x$ ==y==\n  ```\n- `z`')
})

test('an HTML table handed on whole is left to HTML: no reference is read in it, and its definition stays', () => {
  const table = '<table><tr><td>a[i] $x$</td></tr>\n<tr><td>b</td></tr></table>\n\n[i]: https://i.com'
  const text = read(table).map(segment => (segment.kind === 'markdown' ? segment.text : '')).join('\n')
  assert.ok(text.includes('a[i]') && !text.includes('(https://i.com)') && text.includes('[i]: https://i.com'), text)
})

test('front matter and the delimiter row of a table are read by no pass', () => {
  assert.equal(only('---\ntitle: a[i] $x$\n---\n| a[i] | b |\n| :-- | --: |\n\n[i]: https://i.com'), '| a[i](https://i.com) | b |\n| :-- | --: |\n\n')
})

test('a reference inside math is not read: the math is code, its brackets with it', () => {
  assert.equal(only('$a[i]$ and $$x[i]$$ and [i]\n\n[i]: https://i.com').split('\n')[0], '`a[i]` and $$x[i]$$ and [i](https://i.com)')
  // A label in math, as one in code, is no reference: its definition is hidden, as Obsidian hides it.
  assert.equal(only('$a[i]$\n\n[i]: https://i.com'), '`a[i]`\n\n')
})

test('a line indented four columns past a list item\'s text, after a blank line, is code; the item\'s paragraphs and nested lists are not', () => {
  for (const block of ['- item\n\n      $x$ ==y== <www.e.com> code', '- item\n\n        $x$ ==y== <www.e.com> code', '1. item\n\n       $x$ ==y== <www.e.com> code', '- a\n  - b\n\n        $x$ code under b', '> - item\n>\n>       $x$ code']) {
    assert.equal(only(block), block)
  }
  // The block ends where the item's text goes on, and the list after it is read as before.
  assert.equal(only('1. item\n\n       $x$ code\n       more ==y==\n\n   second $z$\n2. next $w$'), '1. item\n\n       $x$ code\n       more ==y==\n\n   second `z`\n2. next `w`')
  assert.equal(only('- item\n\n    second $x$ ==y=='), '- item\n\n    second `x` **y**')
  assert.equal(only('10. item\n\n    second $x$'), '10. item\n\n    second `x`')
  assert.equal(only('- a\n\n    - b $x$\n\n        - c $y$'), '- a\n\n    - b `x`\n\n        - c `y`')
  assert.equal(only('- a\n  - b\n\n    para of b $x$'), '- a\n  - b\n\n    para of b `x`')
})

/** The text of the one Markdown segment a details block folds. */
function folded(text: string): string {
  const [fold] = read(text) as Extract<Segment, { kind: 'fold' }>[]
  assert.equal(fold.kind, 'fold')
  assert.equal(fold.segments.length, 1)
  return (fold.segments[0] as Extract<Segment, { kind: 'markdown' }>).text
}

test('a details block keeps the blank line after its summary, and the indentation of the line after that', () => {
  assert.equal(folded('<details>\n<summary>T</summary>\n\n    $x$ ==y== <www.e.com> code\n\n</details>'), '    $x$ ==y== <www.e.com> code\n\n')
  assert.equal(folded('<details><summary>T</summary>     text $x$</details>'), 'text `x`')
  assert.equal(folded('<details>\n<summary>A $x$</summary>\n\nbody $z$\n</details>'), 'body `z`\n')
})

test('a tab after spaces counts to the next stop of four, and a line that goes on a definition is no code', () => {
  assert.equal(only('Para\n\n  \t$x$ ==y=='), 'Para\n\n  \t$x$ ==y==')
  assert.equal(only('[r]: https://r.com\n    $x$ ==y== [r]'), '\n`x` **y** [r](https://r.com)')
})

test('a details block whose lines are all indented reads as before: its summary the title, its text prose', () => {
  assert.equal(folded('<details>\n    <summary>Title</summary>\n    Body $x$\n</details>'), 'Body `x`\n')
})

test('a summary is a plain title: entities decoded, every mark its text', () => {
  const title = (summary: string) => (read(`<details><summary>${summary}</summary>x</details>`)[0] as Extract<Segment, { kind: 'fold' }>).title
  assert.equal(title('Q &amp; A'), 'Q & A')
  assert.equal(title('&nbsp;Click to expand'), 'Click to expand')
  assert.equal(title('&lt;b&gt; &#65;&#x42; &bogus;'), '<b> AB &bogus;')
  assert.equal(title('See [[Wiki|alias]] and [[Name]]'), 'See alias and Name')
  assert.equal(title('![](pic.png) Pic'), 'Pic')
  assert.equal(title('![A cat](pic.png) Pic'), 'A cat Pic')
  assert.equal(title('![[pic.png]] Pic'), 'Pic')
  assert.equal(title('<img src="p.png" alt="Logo"> Pic'), 'Logo Pic')
  assert.equal(title('==High== $x^2$ ~~old~~ *it* `code` **bold**'), 'High x^2 old it code bold')
})

test('a details block that never closes, or whose summary does not lead it, is no fold', () => {
  const open = read('<details>\n<summary>Open end</summary>\n\nBody.\n\nMore.')
  assert.ok(open.every((segment) => segment.kind !== 'fold'), JSON.stringify(open))
  assert.ok(JSON.stringify(open).includes('**Open end**') && JSON.stringify(open).includes('More.'))
  const late = read('<details>\nText first.\n<summary>Late</summary>\n\nBody.\n\n</details>')
  assert.ok(late.every((segment) => segment.kind !== 'fold'), JSON.stringify(late))
  assert.ok(JSON.stringify(late).includes('**Late**') && !JSON.stringify(late).includes('<summary'))
})

test('a summary keeps a price, code and underscores as written, and decodes the common entities', () => {
  const title = (summary: string) => (read(`<details><summary>${summary}</summary>x</details>`)[0] as Extract<Segment, { kind: 'fold' }>).title
  assert.equal(title('Costs $5 to $10'), 'Costs $5 to $10')
  assert.equal(title('Math $a+b$ here'), 'Math a+b here')
  assert.equal(title('<code>__init__</code> and `__new__`'), '__init__ and __new__')
  assert.equal(title('_it_ and snake_case_name and __bold__'), 'it and snake_case_name and bold')
  assert.equal(title('A &mdash; B &ndash; C&hellip; &copy; &reg; &trade; &laquo;x&raquo; &quot;q&quot; &apos;a&apos; &unknown;'), 'A — B – C… © ® ™ «x» "q" \'a\' &unknown;')
})

test('a details block still open at the end of the note, even around a closed one, loses nothing after it', () => {
  const segments = read('<details>\n<summary>Outer</summary>\n\n<details>\n<summary>Inner</summary>\n\nIn.\n\n</details>\n\nAfter the inner one.')
  // The outer one is a bold line; the inner one closes, so it folds on its own, and what follows it stays.
  assert.deepEqual(segments.map((segment) => segment.kind), ['markdown', 'fold', 'markdown'])
  assert.ok(JSON.stringify(segments[0]).includes('**Outer**'))
  assert.equal((segments[1] as Extract<Segment, { kind: 'fold' }>).title, 'Inner')
  assert.ok(JSON.stringify(segments[2]).includes('After the inner one.'))
})

test('a details block with no summary can hold one with a summary: a fold inside a fold', () => {
  const [outer] = read('<details>\nText.\n\n<details>\n<summary>Inner</summary>\n\nIn.\n\n</details>\n\n</details>') as Extract<Segment, { kind: 'fold' }>[]
  assert.equal(outer.kind, 'fold')
  assert.equal(outer.title, '')
  const inner = outer.segments.find((segment) => segment.kind === 'fold') as Extract<Segment, { kind: 'fold' }>
  assert.equal(inner.title, 'Inner')
})

test('a summary-less details block that never closes leaves the closed one it holds a fold titled by its own summary', () => {
  const segments = read('<details>\n\nL1\n\n<details>\n<summary>S2</summary>\n\nL2\n\n</details>\n')
  assert.deepEqual(segments, [
    { kind: 'markdown', text: '\n\nL1\n' },
    { kind: 'fold', title: 'S2', open: false, segments: [{ kind: 'markdown', text: 'L2\n\n' }] }
  ])
})

test('a details block whose summary comes late bolds only its own summary: the closed one it holds keeps its title', () => {
  const segments = read('<details>\nText.\n<summary>Late</summary>\n\n<details>\n<summary>Inner</summary>\n\nx\n\n</details>\n\n</details>')
  assert.deepEqual(segments, [
    { kind: 'markdown', text: '\nText.\n\n**Late**\n' },
    { kind: 'fold', title: 'Inner', open: false, segments: [{ kind: 'markdown', text: 'x\n\n' }] }
  ])
})

test('the summary of a details block that never closes is a bold line with its markup kept', () => {
  const [line, body] = read('<details>\n<summary>&lt;b&gt; [[W|al]] `a*b*c`</summary>\n\nbody')
  // The link stays a link, the code code, and the entity is not read again as a tag.
  assert.deepEqual(line, {
    kind: 'rich',
    runs: [
      { kind: 'text', text: '&lt;b&gt; ', bold: true },
      { kind: 'note', text: 'al', target: 'W' },
      { kind: 'text', text: ' ', bold: true },
      { kind: 'text', text: 'a*b*c', bold: true, code: true }
    ]
  })
  assert.deepEqual(body, { kind: 'markdown', text: '\nbody' })
  assert.equal(only('<details>\n<summary>A *b* `c` &amp; <i>d</i></summary>\n\nbody'), '\n**A *b* `c` &amp; d**\n\nbody')
})

test('a second summary of a details block that folds is a bold line inside it, not a tag', () => {
  assert.equal(folded('<details>\n<summary>A</summary>\n\nx\n\n<summary>B</summary>\n\ny\n\n</details>'), 'x\n\n**B**\n\ny\n\n')
})

test('details nested to three depths, each closed or not, its summary leading, late or none, are read by one rule', () => {
  type Summary = 'lead' | 'late' | 'none'
  const shapes: { closed: boolean; summary: Summary }[] = []
  for (const closed of [true, false]) for (const summary of ['lead', 'late', 'none'] as const) shapes.push({ closed, summary })
  const summary = (at: number) => `<summary>S${at} &amp; *e${at}* \`c${at}\`</summary>`
  const bold = (at: number) => `**S${at} &amp; *e${at}* \`c${at}\`**`
  const title = (at: number) => `S${at} & e${at} c${at}`
  const prose = (at: number) => [`P${at} before.`, `In${at} first.`, `In${at} last.`, `P${at} after.`]
  let inputs = 0
  for (const a of shapes) for (const b of shapes) for (const c of shapes) {
    const levels = [a, b, c]
    const block = (at: number): string => {
      if (at === levels.length) return ''
      const { closed, summary: where } = levels[at]
      return (
        `P${at} before.\n\n<details>\n` +
        (where === 'lead' ? `${summary(at)}\n\n` : '') +
        `In${at} first.\n` +
        (where === 'late' ? `${summary(at)}\n\n` : '\n') +
        block(at + 1) +
        `In${at} last.\n\n` +
        (closed ? '</details>\n\n' : '') +
        `P${at} after.\n\n`
      )
    }
    const note = `${block(0)}Tail.\n\n## After\n\nEnd.`
    const segments = read(note)
    const all = allSegments(segments)
    const shown = JSON.stringify(segments)
    const where = `${JSON.stringify(note)}\n${JSON.stringify(segments, null, 1)}`
    // The tags pair by depth: the closing ones close the innermost blocks, whichever level wrote them.
    const closing = levels.filter((level) => level.closed).length
    const closes = (at: number) => at >= levels.length - closing
    const folds = levels.flatMap((level, at) => (closes(at) && level.summary !== 'late' ? [level.summary === 'lead' ? title(at) : ''] : []))
    // Every fold, in the order drawn, is a block that closes with its summary leading or none, titled by its own.
    assert.deepEqual(all.flatMap((segment) => (segment.kind === 'fold' ? [segment.title] : [])), folds, where)
    // No tag leaks, no line is lost, and the tail and the heading after it stay outside every fold.
    assert.ok(!/<\/?(?:details|summary)\b/i.test(shown), where)
    for (const at of levels.keys()) for (const line of prose(at)) assert.ok(shown.includes(line), `${line} lost: ${where}`)
    assert.ok(segments.some((segment) => segment.kind === 'heading' && segment.text === 'After'), where)
    assert.ok(JSON.stringify(segments[segments.length - 1]).includes('End.') && shown.includes('Tail.'), where)
    // A summary that titles its fold is nowhere a bold line; any other is a bold line of its own, once, its marks kept.
    const texts = all.flatMap((segment) => (segment.kind === 'markdown' ? [segment.text] : [])).join('\n\n')
    for (const at of levels.keys()) {
      const titled = folds.includes(title(at))
      const lines = texts.split('\n').filter((line) => line.includes(`S${at} `))
      if (titled || levels[at].summary === 'none') assert.deepEqual(lines, [], where)
      else assert.deepEqual(lines, [bold(at)], where)
    }
    inputs++
  }
  assert.equal(inputs, 216)
})

test('a paragraph indented one to three columns after a list ends the list, and an indented block after it is code', () => {
  const after = '- a\n\n Para at col 1\n\n    $x$ ==y== <www.e.com>'
  assert.equal(only(after), '- a\n\n Para at col 1\n\n    $x$ ==y== <www.e.com>')
  assert.equal(only('1. a\n\n  Para at col 2 $z$\n\n    $x$ ==y=='), '1. a\n\n  Para at col 2 `z`\n\n    $x$ ==y==')
  // A line at the item's own text is still the item's, so what follows it as code is not (it is prose of the item).
  assert.equal(only('- a\n\n  second $x$\n\n    still the item ==y=='), '- a\n\n  second `x`\n\n    still the item **y**')
  // A nested list ends at a paragraph that is left of its text but not of the outer one.
  assert.equal(only('- a\n  - b\n\n  para of a\n\n      $x$ code'), '- a\n  - b\n\n  para of a\n\n      $x$ code')
  // A paragraph at the margin ends it as before.
  assert.equal(only('- a\n\nPara\n\n    $x$ ==y=='), '- a\n\nPara\n\n    $x$ ==y==')
})

test('a list item whose own text is indented code, five or more spaces after the marker, is code', () => {
  assert.equal(only('-     $x$ ==y== <www.e.com>'), '-     $x$ ==y== <www.e.com>')
  assert.equal(only('1.      $x$ ==y=='), '1.      $x$ ==y==')
  assert.equal(only('- a\n-     $x$ ==y==\n- b $z$'), '- a\n-     $x$ ==y==\n- b `z`')
  // Its code goes on at four columns past the item's text, and four spaces after the marker are no code.
  assert.equal(only('-     $x$\n      $y$\n\n  after $z$'), '-     $x$\n      $y$\n\n  after `z`')
  assert.equal(only('-    $x$'), '-    `x`')
  // A box in it is no task, and the note's task list does not take it.
  assert.deepEqual(read('-     [ ] not a task').map((segment) => segment.kind), ['markdown'])
})

test('a definition whose title is on the next line is read with its title, and hidden with it', () => {
  assert.equal(only('See [r].\n\n[r]: https://r.com\n  "Title"'), 'See [r](https://r.com "Title").\n\n\n')
  assert.equal(only('See [r].\n\n[r]: https://r.com\n    "Title"'), 'See [r](https://r.com "Title").\n\n\n')
  assert.equal(only("See [r].\n\n[r]: https://r.com\n  'Title'"), 'See [r](https://r.com "Title").\n\n\n')
  assert.equal(only('See [r].\n\n[r]: https://r.com\n  (Title)'), 'See [r](https://r.com "Title").\n\n\n')
  // A title on the definition's own line wins, a line of text after it is text, and a definition kept in view keeps its title line.
  assert.equal(only('[r]: https://r.com "Own"\n  "Next"'), '\n  "Next"')
  assert.equal(only('[r]: https://r.com\n  "Title" and more'), '\n  "Title" and more')
  assert.equal(only('Label in brackets \\[r] and [r][].\n\n[r]: https://r.com\n  "Title"').includes('"Title"'), true)
})

test('a wikilink is read to the same length wherever it is read: the bounds of its parts, whole', () => {
  const long = `[[${'F/'.repeat(100)}Note#${'h'.repeat(100)}|alias $x$ ==y==]]`
  assert.ok(long.length > 300 && long.length < 1100)
  const [callout] = noteSegments(`> [!note] T\n> ${long} text`, 'Note.md')
  assert.ok(callout.kind === 'callout' && callout.text === '**alias $x$ ==y==** text', JSON.stringify(callout))
  assert.deepEqual(noteLinks(long, 'Note.md').map((link) => link.target), [`${'F/'.repeat(100)}Note`])
  // Past the bound of a part it is no link, in the list and in the callout alike: as written, whole.
  const tooLong = `[[${'a'.repeat(301)}]] $x$`
  assert.deepEqual(noteLinks(tooLong, 'Note.md'), [])
  assert.equal(only(tooLong), `[[${'a'.repeat(301)}]] \`x\``)
})

test('an image inside a link is read with the bounds of an image on its own, and past them the text stays as written, whole', () => {
  const kinds = (text: string) => noteSegments(`- ${text}`, 'Docs/Note.md')
  const long = `[![${'a'.repeat(400)}](pic.png)](Target.md)`
  const [list] = kinds(long)
  assert.ok(list.kind === 'list' && list.items[0].runs.some((run) => run.kind === 'note' && run.target === 'Docs/Target.md'), JSON.stringify(list))
  assert.deepEqual(noteLinks(long, 'Docs/Note.md').map((link) => link.target), ['Docs/Target.md'])
  assert.deepEqual(fileLinks(long, 'Docs/Note.md'), [])
  const tooLong = `[![${'a'.repeat(1001)}](pic.png)](Target.md)`
  assert.deepEqual(noteLinks(tooLong, 'Docs/Note.md'), [])
  assert.deepEqual(fileLinks(tooLong, 'Docs/Note.md'), [])
  assert.deepEqual(kinds(tooLong).map((segment) => segment.kind), ['markdown'])
})

test('a data: address is read whole: its == is no highlight, and a link around the image stays a link', () => {
  const data = `data:image/png;base64,${'A'.repeat(3000)}==`
  const text = `a ![x](${data}) b ![y](${data}) c ==d==`
  assert.equal(only(text), `a ![x](${data}) b ![y](${data}) c **d**`)
  assert.deepEqual(noteLinks(`[![x](${data})](Target.md)`, 'Note.md').map((link) => link.target), ['Target.md'])
})

test('a web address of up to 2,000 characters is a link when its line becomes runs', () => {
  const address = `https://e.com/${'a'.repeat(1500)}`
  const [list] = noteSegments(`- [[Note]] [t](${address})`, 'Note.md')
  assert.ok(list.kind === 'list' && list.items[0].runs.some((run) => run.kind === 'link' && run.href === address), JSON.stringify(list))
})

test('a summary past its bound leaves the block as written, not a fold with no title', () => {
  const block = `<details>\n<summary>${'x'.repeat(2500)}</summary>\nbody ==y==\n</details>`
  const segments = noteSegments(block, 'Note.md')
  assert.ok(segments.every((segment) => segment.kind !== 'fold'), JSON.stringify(segments).slice(0, 300))
  const text = segments.map((segment) => (segment.kind === 'markdown' ? segment.text : '')).join('')
  assert.ok(text.includes(`<summary>${'x'.repeat(2500)}</summary>`) && text.includes('body'), text.slice(0, 200))
  // One that is read still folds.
  assert.equal(noteSegments('<details>\n<summary>Title</summary>\nbody\n</details>', 'Note.md')[0].kind, 'fold')
})

test('an image inside a link may have spaces in its destination, as it always could', () => {
  for (const text of ['[![x](my pic.png)](Target.md)', '[![x](my pic.png "t")](Target.md)']) {
    assert.deepEqual(noteLinks(text, 'Docs/Note.md').map((link) => link.target), ['Docs/Target.md'], text)
    const [list] = noteSegments(`- ${text}`, 'Docs/Note.md')
    assert.ok(list.kind === 'list' && list.items[0].runs.some((run) => run.kind === 'note' && run.target === 'Docs/Target.md'), text)
  }
})

/** The text runs draw: each run's text as it is, a link's and a note's label. */
function runsText(runs: readonly Inline[]): string {
  return runs.map((run) => (run.kind === 'ref' ? run.label : run.text)).join('')
}

/**
 * What a note's segments draw, in order, a line each: a fold's title, then what it holds. Markdown as Orca's
 * draws it, its escapes taken out (CommonMark's, of ASCII punctuation); runs as the panel draws them, as they are.
 */
function drawn(segments: readonly Segment[]): string {
  const markdown = (text: string): string => text.replace(/\\([!-/:-@[-`{-~])/g, '$1')
  return segments
    .map((segment): string => {
      switch (segment.kind) {
        case 'fold':
          return `${segment.title}\n${drawn(segment.segments)}`
        case 'markdown':
          return markdown(segment.text)
        case 'heading':
          return segment.runs ? runsText(segment.runs) : segment.text
        case 'rich':
          return runsText(segment.runs)
        case 'list':
          return segment.items.map((item) => runsText(item.runs)).join('\n')
        case 'tasks':
          return segment.items.map((item) => `${item.marker ?? ''} ${item.runs ? runsText(item.runs) : markdown(item.text)}${item.due ? ` 📅 ${item.due}` : ''}`).join('\n')
        case 'callout':
          return `${segment.title}\n${markdown(segment.text)}`
        default:
          return ''
      }
    })
    .join('\n')
}

/** A text's letters and digits but those of its tags and of a callout's type: what must be drawn, in order. */
function letters(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/\[![a-z]+\]/gi, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
}

const DETAILS = '<details><summary>S</summary>x</details>'
const IN_FOLD = (inner: string): string => `<details>\n<summary>Out</summary>\n\n${inner}\n\n</details>`
/** One line of each kind, a text put in its middle. */
const LINE_KINDS: Record<string, (text: string) => string> = {
  paragraph: (text) => `Para ${text}`,
  heading: (text) => `## Head ${text}`,
  table: (text) => `| a | b |\n|---|---|\n| ${text} | y |\n| z | w |`,
  task: (text) => `- [ ] task ${text} 📅 2026-12-20`,
  numbered: (text) => `1. [ ] task ${text}\n2. [ ] next`,
  list: (text) => `- item ${text}\n- next`,
  quote: (text) => `> quoted ${text}\n> more`,
  callout: (text) => `> [!note] Title\n> body ${text}\n> more`
}
/** A details block that opens and closes on the line, with text after it or none; one that opens there; a stray closing tag. */
const TAG_FORMS: Record<string, string> = { both: `${DETAILS} after`, bothAtEnd: DETAILS, opens: '<details><summary>S</summary>\nbody\n</details>', stray: '</details> after' }
/** The text after a block's closing tag, on a line of each kind, the block opened on an earlier line. */
const CLOSERS: Record<string, string> = {
  paragraph: 'body </details> after',
  heading: '## Head </details> after',
  table: '| x | y </details> after',
  task: '- [ ] task </details> after',
  list: '- two </details> after',
  quote: '> quoted </details> after'
}
/** What may follow a block's closing tag on its line, which would start a block of its own on a line of its own. */
const TAILS = ['``` B', '# Heading', '#', '> quoted', '> see [[Note]]', '- [ ] do it', '- item', '-', '*', '+', '1.', '1. item', '---', '=', '[a]: https://x.y', '[^1]: note', ': def', '<div>x</div>', '<div align="center">[[Note]]</div>']

/** Every input of the table, named: each line kind with each tag form, in a fold and not; each closer; each tail; and the earlier rounds'. */
const MID_LINE: [string, string][] = [
  ...Object.entries(LINE_KINDS).flatMap(([kind, line]) =>
    Object.entries(TAG_FORMS).flatMap(([form, text]): [string, string][] => [
      [`${kind}, ${form}`, line(text)],
      [`${kind}, ${form}, in a fold`, IN_FOLD(line(text))]
    ])
  ),
  ...Object.entries(CLOSERS).flatMap(([kind, closer]): [string, string][] => [
    [`closes on a ${kind}`, `<details><summary>S</summary>\n\n${closer}\n\nEnd`],
    [`closes on a ${kind}, in a fold`, IN_FOLD(`<details><summary>S</summary>\n\n${closer}\n\nEnd`)]
  ]),
  ...TAILS.map((tail): [string, string] => [`tail ${tail}`, `A ${DETAILS} ${tail}\n\nMore *text*`]),
  ['inner opens after text, summary on its line', IN_FOLD('Before <details><summary>In</summary>\nbody\n</details>')],
  ['inner opens after text, summary below', IN_FOLD('Before <details>\n<summary>In</summary>\nbody\n</details>')],
  ['inner opens after text, no summary', IN_FOLD('Before <details>\nbody\n</details>')],
  ['inner closes before text', IN_FOLD('<details>\n<summary>In</summary>\nbody </details> After')],
  ['inner on one line', IN_FOLD('Before <details><summary>In</summary>body</details> After')],
  ['opens after text', 'Before <details><summary>In</summary>\nbody\n</details>\nAfter'],
  ['two on one line', `Before <details><summary>In</summary>body</details> After <details><summary>Two</summary>more</details> End`],
  ['a tag at the start, text after', `${DETAILS} after`],
  ['a hashtag before', `#tag and ${DETAILS} after`],
  ['a wrapped, indented line', `Para\n    more ${DETAILS} after`],
  ['a stray closing tag in a paragraph', 'text </details> more'],
  ...['A ', ''].flatMap((before): [string, string][] => [
    [`${before}a closing tag in code inside`, `${before}<details><summary>S</summary>\nbody uses \`</details>\` here\n</details> end`],
    [`${before}an escaped closing tag inside`, `${before}<details><summary>S</summary>\nbody \\</details> here\n</details> end`],
    [`${before}a closing tag in a link's text inside`, `${before}<details><summary>S</summary>\nbody\nsee [the </details> tag](https://x.y) tail\n\nMore </details> end`],
    [`${before}an opening tag in code inside`, `${before}<details><summary>S</summary>\nbody uses \`<details>\` here\n</details> end`]
  ]),
  ['display math', '$\na <details> b\n$\n\nAfter'],
  ['display math, a block in it', `$\na ${DETAILS} b\n$\n\nAfter`],
  ['a footnote definition', `Text[^1]\n\n[^1]: note ${DETAILS} tail`],
  ['a definition list', `Term\n: def ${DETAILS} tail`],
  ['closes on a footnote definition', '<details><summary>S</summary>\n\n[^1]: note </details> tail\n\nText[^1]'],
  ['closes on a definition list', '<details><summary>S</summary>\n\nTerm\n: def </details> tail'],
  ['one that never closes', 'Use a <details> block to fold text.\n\n- [ ] Task'],
  ['one with a summary that never closes', 'Text <details><summary>S</summary>\n\n- [ ] Task'],
  ['one that never closes, then one that does', `Use a <details> tag.\n\nA ${DETAILS} after\n\n- [ ] Task`],
  ['an opening tag in indented code inside', 'Text <details><summary>S</summary>\n\n    <details> example\n\n</details>\n\n- [ ] t'],
  ['an opening tag in an HTML table inside', 'Text <details><summary>S</summary>\n\n<table><tr><td><details>b</td></tr></table>\n\n</details> after\n\n- [ ] t'],
  ['a closing tag in indented code inside', 'Text <details><summary>S</summary>\n\n    code </details> here\n\n</details> after'],
  ['a closing tag in an HTML table inside', 'Text <details><summary>S</summary>\n\n<table><tr><td>a </details> b</td></tr></table>\n\n</details> after'],
  ['a closing tag on a setext heading\'s line', 'A <details><summary>S</summary>\nbody\n</details> B\n---'],
  ['a closing tag on a setext heading\'s line, the block on its own line', '<details><summary>S</summary>\nbody\n</details> B\n---\n\n- [ ] t']
]

test('a details tag in the middle of a line: no text lost, in order, and no backslash drawn, whatever the line', () => {
  for (const [name, input] of MID_LINE) {
    const shown = drawn(read(input))
    assert.equal(letters(shown), letters(input), `${name}: ${JSON.stringify(shown)}`)
    assert.ok(!shown.includes('\\'), `${name}: ${JSON.stringify(shown)}`)
  }
})

test('on a paragraph\'s line a details block is a block: no tag left as text, the text after it a paragraph', () => {
  for (const [name, input] of MID_LINE.filter(([name]) => /^(?:paragraph, (?:both|bothAtEnd|opens)|closes on|tail|inner|opens after|two on|a tag at|a hashtag|a wrapped)/.test(name))) {
    const segments = read(input)
    assert.ok(!/<\/?(?:details|summary)/i.test(JSON.stringify(segments)), `${name}: ${JSON.stringify(segments)}`)
  }
  const [before, fold, after] = read('Before <details><summary>In</summary>\nbody\n</details> After') as Segment[]
  assert.deepEqual(before, { kind: 'markdown', text: 'Before' })
  assert.equal(fold.kind === 'fold' && fold.title, 'In')
  assert.deepEqual(after, { kind: 'markdown', text: 'After' })
  const [outer] = read('<details>\n<summary>Out</summary>\n\nText <details>\n<summary>In</summary>\nbody\n</details>\n\n</details>') as Extract<Segment, { kind: 'fold' }>[]
  assert.deepEqual(outer.segments.map((segment) => segment.kind), ['markdown', 'fold'])
  assert.equal((outer.segments[1] as Extract<Segment, { kind: 'fold' }>).title, 'In')
  assert.deepEqual(read(`${DETAILS} after`), [{ kind: 'fold', title: 'S', open: false, segments: [{ kind: 'markdown', text: 'x' }] }, { kind: 'markdown', text: 'after' }])
})

test('on a heading, a table row, a task, a list item, a quote or a callout a tag that opens and closes there stays inline', () => {
  const table = `| a | b |\n|---|---|\n| ${DETAILS} | y |\n| z | w |`
  assert.deepEqual(read(table), [{ kind: 'markdown', text: table }])
  assert.deepEqual(read(IN_FOLD(`| a | b |\n|---|---|\n| <details><summary>S</summary>\nbody\n</details> | y |\n| z | w |`))[0], {
    kind: 'fold',
    title: 'Out',
    open: false,
    segments: [{ kind: 'markdown', text: '| a | b |\n|---|---|\n| <details><summary>S</summary>\nbody\n</details> | y |\n| z | w |\n\n' }]
  })
  assert.deepEqual(read(`## Head ${DETAILS} after`), [{ kind: 'heading', level: 2, text: 'Head Sx after', markdown: '## Head Sx after' }])
  const [task] = (read(`- [ ] task ${DETAILS} 📅 2026-12-20`)[0] as Extract<Segment, { kind: 'tasks' }>).items
  assert.equal(task.text, `task ${DETAILS}`)
  assert.equal(task.due, '2026-12-20')
  assert.equal(task.line, 1)
  assert.deepEqual(read(`> [!note] Title\n> body ${DETAILS} after`), [{ kind: 'callout', tone: 'accent', title: 'Title', text: `body ${DETAILS} after` }])
  assert.equal((read('- [ ] task </details> after')[0] as Extract<Segment, { kind: 'tasks' }>).items[0].text, 'task </details> after')
  assert.deepEqual(read(`- item ${DETAILS}\n- next`), [{ kind: 'markdown', text: `- item ${DETAILS}\n- next` }])
})

test('a closing tag on such a line that closes a block opened on an earlier line puts the text after it on a line of its own', () => {
  const [fold, after] = read('<details><summary>S</summary>\n\n- [ ] task </details> after 📅 2026-12-20\n\nEnd')
  assert.deepEqual(fold, { kind: 'fold', title: 'S', open: false, segments: [{ kind: 'tasks', items: [{ level: 0, status: 'todo', text: 'task' }] }] })
  assert.deepEqual(after, { kind: 'markdown', text: 'after 📅 2026-12-20\n\nEnd' })
  assert.deepEqual(read('<details><summary>S</summary>\n\n## Head </details> after')[1], { kind: 'markdown', text: 'after' })
})

test('a piece after a cut is text: a block mark escaped (drawn without its backslash), an HTML block read as one', () => {
  const after = (tail: string): Segment[] => read(`A ${DETAILS} ${tail}`)
  for (const [tail, text] of [['``` B', '\\``` B'], ['# Heading', '\\# Heading'], ['> quoted', '\\> quoted'], ['- [ ] do it', '\\- [ ] do it'], ['*', '\\*'], ['+', '\\+'], ['1.', '1\\.'], ['1) item', '1\\) item'], ['---', '\\---'], ['=', '\\='], ['[a]: https://x.y', '\\[a]: https://x.y'], ['[^1]: note', '\\[^1]: note'], [': def', '\\: def']]) {
    assert.deepEqual(after(tail).slice(2), [{ kind: 'markdown', text }], tail)
  }
  assert.deepEqual(after('> see [[Note]]')[2], { kind: 'rich', runs: [{ kind: 'text', text: '> see ' }, { kind: 'note', text: 'Note', target: 'Note' }] })
  assert.deepEqual(after('<div align="center">[[Note]]</div>')[2], { kind: 'rich', runs: [{ kind: 'note', text: 'Note', target: 'Note' }] })
  assert.deepEqual(after('[link](https://x.y) and [a] text').slice(2), [{ kind: 'markdown', text: '[link](https://x.y) and [a] text' }])
  const indented = read(`Para\n    more ${DETAILS} after`)
  assert.deepEqual(indented[indented.length - 1], { kind: 'markdown', text: 'after' })
})

test('one that has no summary folds with no title; one that never closes stays text of its line, as main reads it', () => {
  const plain = read('Before <details>\nbody\n</details> After')
  assert.deepEqual(plain.map((segment) => segment.kind), ['markdown', 'fold', 'markdown'])
  assert.ok(!/<\/?details/.test(JSON.stringify(plain)))
  assert.equal(only('Before <details><summary>In</summary>\nbody\n\nMore.'), 'Before <details><summary>In</summary> body\n\nMore.')
})

test('a details tag in code, a fence or an indented block, escaped, or in a link text stays as written', () => {
  assert.equal(only('Use `<details>` here <b>x</b>'), 'Use `<details>` here <b>x</b>')
  assert.equal(only('```\ntext <details>\n```'), '```\ntext <details>\n```')
  assert.equal(only('    text <details>'), '    text <details>')
  assert.equal(only('Use \\<details> as a tag.\n\nMore text.'), 'Use \\<details> as a tag.\n\nMore text.')
  assert.equal(only('Use \\</details> as a tag.\n\nMore text.'), 'Use \\</details> as a tag.\n\nMore text.')
  assert.equal(only('See [the <details> tag](https://x.y) here.\n\nMore.'), 'See [the <details> tag](https://x.y) here.\n\nMore.')
  assert.equal(only('See [the </details> tag](https://x.y) here.'), 'See [the </details> tag](https://x.y) here.')
  assert.equal(only('text </details> more'), 'text </details> more')
})

test('a task line keeps its own line number when text with a details tag comes before it', () => {
  const last = read(`A ${DETAILS} C\n- [ ] Task`).find((segment) => segment.kind === 'tasks') as Extract<Segment, { kind: 'tasks' }>
  assert.equal(last.items[0].line, 2)
  assert.equal(last.items[0].raw, '- [ ] Task')
})

test("a line a setext underline follows is a heading's: a tag that opens and closes on it stays its text", () => {
  assert.equal(only('Title <details>\n==='), 'Title <details>\n===')
  assert.equal(only(`Title ${DETAILS} after\n---`), `Title ${DETAILS} after\n---`)
})

test('runs draw an escaped mark without its backslash, and an escaped tag as text', () => {
  const runs = (line: string): string => runsText(inlineRuns(line, 'Note.md'))
  assert.equal(runs('\\> \\< \\= \\: \\$ \\" see [[Note]]'), '> < = : $ " see Note')
  assert.equal(runs('\\<b>bold\\</b> [[Note]]'), '<b>bold</b> Note')
  assert.equal(runs('<b>bold</b> \\\\<i>x</i> [[Note]]'), 'bold \\x Note')
})

test('a details tag the split does not count, escaped, in code or in a link\'s text, does not close the block either', () => {
  for (const before of ['A ', '']) {
    const segments = read(`${before}<details><summary>S</summary>\nbody uses \`</details>\` here\n</details> end`)
    assert.deepEqual(segments.slice(-2), [{ kind: 'fold', title: 'S', open: false, segments: [{ kind: 'markdown', text: 'body uses \`</details>\` here\n' }] }, { kind: 'markdown', text: 'end' }], before)
    assert.deepEqual(read(`${before}<details><summary>S</summary>\nbody \\</details> here\n</details> end`).slice(-2), [{ kind: 'fold', title: 'S', open: false, segments: [{ kind: 'markdown', text: 'body \\</details> here\n' }] }, { kind: 'markdown', text: 'end' }], before)
    const linked = read(`${before}<details><summary>S</summary>\nbody\nsee [the </details> tag](https://x.y) tail\n\nMore </details> end`)
    assert.deepEqual(linked.slice(-2), [{ kind: 'fold', title: 'S', open: false, segments: [{ kind: 'markdown', text: 'body see [the </details> tag](https://x.y) tail\n\nMore ' }] }, { kind: 'markdown', text: 'end' }], before)
  }
})

test('a line of display math is code: no tag in it is moved', () => {
  assert.equal(only('$$\na <details> b\n$$\n\nAfter'), '\`\`\`latex\na <details> b\n\`\`\`\n\nAfter')
  assert.equal(only(`$$\na ${DETAILS} b\n$$`), `\`\`\`latex\na ${DETAILS} b\n\`\`\``)
})

test('a footnote\'s definition and a definition list\'s line keep a tag that opens and closes on them as their text', () => {
  assert.equal(only(`Text[^1]\n\n[^1]: note ${DETAILS} tail`), `Text[^1]\n\n[^1]: note ${DETAILS} tail`)
  assert.equal(only(`Term\n: def ${DETAILS} tail`), `Term\n: def ${DETAILS} tail`)
  assert.deepEqual(read('<details><summary>S</summary>\n\nTerm\n: def </details> tail')[1], { kind: 'markdown', text: 'tail' })
})

test('a details tag in the middle of a line that never closes is text of its line, and the tasks after it keep their line', () => {
  const tasks = (text: string): Task[] => allSegments(read(text)).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))
  assert.deepEqual(read('Use a <details> block to fold text.\n\n- [ ] Task')[0], { kind: 'markdown', text: 'Use a <details> block to fold text.\n' })
  assert.deepEqual(tasks('Use a <details> block to fold text.\n\n- [ ] Task').map(({ line, raw }) => ({ line, raw })), [{ line: 3, raw: '- [ ] Task' }])
  assert.deepEqual(tasks('The <details> element is useful.\n\n- [ ] Task\n\n## Later\n\n- [ ] Other').map(({ line, raw }) => ({ line, raw })), [
    { line: 3, raw: '- [ ] Task' },
    { line: 7, raw: '- [ ] Other' }
  ])
  assert.deepEqual(read('Text <details><summary>S</summary>\n\n- [ ] Task')[0], { kind: 'markdown', text: 'Text <details><summary>S</summary>\n' })
  assert.deepEqual(tasks('Text <details><summary>S</summary>\n\n- [ ] Task').map(({ line, raw }) => ({ line, raw })), [{ line: 3, raw: '- [ ] Task' }])
  // One that never closes leaves a later pair as it was: that one folds, and the task after it keeps its line.
  const later = read(`Use a <details> tag.\n\nA ${DETAILS} after\n\n- [ ] Task`)
  assert.deepEqual(later.map((segment) => segment.kind), ['markdown', 'fold', 'markdown', 'tasks'])
  assert.deepEqual(tasks(`Use a <details> tag.\n\nA ${DETAILS} after\n\n- [ ] Task`).map(({ line, raw }) => ({ line, raw })), [{ line: 5, raw: '- [ ] Task' }])
})

test('a details tag in indented code or an HTML table counts nowhere while a strict closing tag pairs the block; a README\'s indented one closes a block none closes', () => {
  const tasks = (text: string) => allSegments(read(text)).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))
  const fold = (body: Segment[]): Segment => ({ kind: 'fold', title: 'S', open: false, segments: body })
  // CommonMark: after a blank line an indented line is code, and its tag counts for nothing, at the start of a line too.
  const code = 'Text <details><summary>S</summary>\n\n    <details> example\n\n</details>\n\n- [ ] t'
  assert.deepEqual(read(code).slice(0, 2), [{ kind: 'markdown', text: 'Text' }, fold([{ kind: 'markdown', text: '    <details> example\n\n' }])])
  assert.deepEqual(tasks(code).map(({ line, raw }) => ({ line, raw })), [{ line: 7, raw: '- [ ] t' }])
  const own = '<details>\n<summary>S</summary>\n\n    <details> example\n\n</details>\n\n- [ ] t'
  assert.deepEqual(read(own)[0], fold([{ kind: 'markdown', text: '    <details> example\n\n' }]))
  assert.deepEqual(tasks(own).map(({ line, raw }) => ({ line, raw })), [{ line: 8, raw: '- [ ] t' }])
  const table = 'Text <details><summary>S</summary>\n\n<table><tr><td><details>b</td></tr></table>\n\n</details> after\n\n- [ ] t'
  assert.deepEqual(read(table).slice(1, 3), [fold([{ kind: 'markdown', text: '<table><tr><td><details>b</td></tr></table>' }]), { kind: 'markdown', text: 'after\n' }])
  assert.deepEqual(tasks(table).map(({ line, raw }) => ({ line, raw })), [{ line: 7, raw: '- [ ] t' }])
  assert.deepEqual(read('Text <details><summary>S</summary>\n\n    code </details> here\n\n</details> after').slice(1), [fold([{ kind: 'markdown', text: '    code </details> here\n\n' }]), { kind: 'markdown', text: 'after' }])
  // In the middle of a line a tag the strict reading leaves open is text of its line: a looser reading is never sought, so
  // a quoted, indented closing tag takes no task into a fold.
  const quoted = 'Text <details><summary>S</summary>\n\nb\n- [ ] task\n\n>     </details>\na'
  assert.equal(allSegments(read(quoted)).some((segment) => segment.kind === 'fold'), false)
  assert.deepEqual(tasks(quoted).map(({ line, raw }) => ({ line, raw })), [{ line: 4, raw: '- [ ] task' }])
  // A details block written as a README has it, its closing tag indented, closes nowhere strictly: it closes there, and the
  // task after it keeps its line.
  const readme = read('<details>\n<summary>S</summary>\n\n    </details>\n\n- [ ] t')
  assert.deepEqual(readme[0], fold([]))
  assert.deepEqual(tasks('<details>\n<summary>S</summary>\n\n    </details>\n\n- [ ] t').map(({ line, raw }) => ({ line, raw })), [{ line: 6, raw: '- [ ] t' }])
  assert.deepEqual(read('Text <details><summary>S</summary>\n\n<table><tr><td>a </details> b</td></tr></table>\n\n</details> after').slice(1), [
    fold([{ kind: 'markdown', text: '<table><tr><td>a </details> b</td></tr></table>' }]),
    { kind: 'markdown', text: 'after' }
  ])
})

test("a setext heading's line cut after a closing tag ends with a blank line: the underline is a rule, not the piece's heading", () => {
  assert.deepEqual(read('A <details><summary>S</summary>\nbody\n</details> B\n---'), [
    { kind: 'markdown', text: 'A' },
    { kind: 'fold', title: 'S', open: false, segments: [{ kind: 'markdown', text: 'body\n' }] },
    { kind: 'markdown', text: 'B\n\n---' }
  ])
  const own = read('<details><summary>S</summary>\nbody\n</details> B\n---\n\n- [ ] t')
  assert.deepEqual(own.slice(0, 2), [{ kind: 'fold', title: 'S', open: false, segments: [{ kind: 'markdown', text: 'body\n' }] }, { kind: 'markdown', text: 'B\n\n---\n' }])
  const [task] = (own[2] as Extract<Segment, { kind: 'tasks' }>).items
  assert.deepEqual({ line: task.line, raw: task.raw }, { line: 6, raw: '- [ ] t' })
})

test('a tag in the middle of a line inside a block pairs with the closing tag after it, which the outer block then lacks', () => {
  // The innermost tag still open takes a closing tag, as the reader pairs them: here the outer block never closes.
  const segments = read('<details>\n<summary>Out</summary>\n\nUse a <details> tag.\n\n</details>\n\n- [ ] Task')
  assert.deepEqual(segments.slice(0, 2), [{ kind: 'markdown', text: '\n**Out**\n\nUse a' }, { kind: 'fold', title: '', open: false, segments: [{ kind: 'markdown', text: ' tag.\n\n' }] }])
})

test("a link inside a link's text is the one link, in a callout, a task and a heading as in a paragraph", () => {
  const text = 'p [a [b](c.md) d](e.md) q'
  const runs: Inline[] = [{ kind: 'text', text: 'p [a ' }, { kind: 'note', text: 'b', target: 'c.md' }, { kind: 'text', text: ' d](e.md) q' }]
  assert.deepEqual(read(text), [{ kind: 'rich', runs }])
  // Orca's Markdown would read `[a **b** d](e.md)` as a link that opens nothing: its `[` is escaped, as CommonMark has it.
  assert.deepEqual(read(`> [!note] T\n> ${text}`), [{ kind: 'callout', tone: 'accent', title: 'T', text: 'p \\[a **b** d](e.md) q' }])
  assert.equal((read(`- [ ] ${text}`)[0] as Extract<Segment, { kind: 'tasks' }>).items[0].text, 'p \\[a **b** d](e.md) q')
  const heading = read(`## ${text}`)[0] as Extract<Segment, { kind: 'heading' }>
  assert.deepEqual({ markdown: heading.markdown, runs: heading.runs }, { markdown: '## p \\[a **b** d](e.md) q', runs })
  assert.deepEqual(noteLinks(`> [!note] T\n> ${text}`, 'Note.md'), [{ label: 'b', target: 'c.md' }])
  // A web link inside a web link is Orca's to read: nothing is escaped.
  assert.equal(only('p [a [b](https://c) d](https://e) q'), 'p [a [b](https://c) d](https://e) q')
})

test("brackets followed by a `(` that is no destination stay in a link's text", () => {
  // `[a](b y` is no link (a destination holds no space), so the outer link is one.
  assert.deepEqual(read('[x [a](b y](n.md)'), [{ kind: 'rich', runs: [{ kind: 'note', text: 'x [a](b y', target: 'n.md' }] }])
  assert.deepEqual(noteLinks('[x [a](b y](n.md)', 'Note.md'), [{ label: 'x [a](b y', target: 'n.md' }])
  assert.deepEqual(read('> [!note] T\n> [x [a](b y](n.md)'), [{ kind: 'callout', tone: 'accent', title: 'T', text: '**x [a](b y**' }])
  assert.equal(only('[x [a](b y](https://u)'), '[x [a](b y](https://u)')
})

test('a closing tag of any HTML block counts nowhere in a code span, escaped or in a fence, and what follows it on its line is read', () => {
  assert.deepEqual(read('<div>\n\n<details>\n<summary>S</summary>\n\nbody `</div>` and `</details>` here\n</details>\n\n</div>\n\nafter'), [
    { kind: 'fold', title: 'S', open: false, segments: [{ kind: 'markdown', text: 'body `</div>` and `</details>` here\n' }] },
    { kind: 'markdown', text: '\nafter' }
  ])
  assert.deepEqual(read('<div>\n\nbody \\</div> here\n\n</div>\n\nafter'), [{ kind: 'markdown', text: '\n\nbody \\</div> here\n\n' }, { kind: 'markdown', text: '\nafter' }])
  assert.deepEqual(read('<div>\n\n```\n</div>\n```\n\nmore\n\n</div>\n\nafter'), [{ kind: 'markdown', text: '\n\n```\n</div>\n```\n\nmore\n\n' }, { kind: 'markdown', text: '\nafter' }])
  // After a blank line an indented line is code (CommonMark): its tag counts only when no strict one closes the block.
  assert.deepEqual(read('<div>\n\n    </div> indented\n\nmore\n\n</div>\n\nafter'), [{ kind: 'markdown', text: '\n\n    </div> indented\n\nmore\n\n' }, { kind: 'markdown', text: '\nafter' }])
  // None does: it closes there, and what follows the tag is past the block, where the line is code, and stays code.
  assert.deepEqual(read('<div>\n\n    </div> indented\n\nmore'), [{ kind: 'markdown', text: '    indented\n\nmore' }])
  assert.deepEqual(read('<p>a</p> b'), [{ kind: 'markdown', text: 'a' }, { kind: 'markdown', text: 'b' }])
  assert.deepEqual(read('<div>\na\n</div>word after'), [{ kind: 'markdown', text: '\na\n' }, { kind: 'markdown', text: 'word after' }])
  // A line holds at most eight blocks one after another: past them, its rest goes on as written.
  const blocks = read(`${'abcdefgh'.split('').map((letter) => `<p>${letter}</p>`).join('')}<p>i</p> j`)
  assert.deepEqual(blocks.slice(7), [{ kind: 'markdown', text: 'h' }, { kind: 'markdown', text: '<p>i</p> j' }])
  const segments = read('<div>\n\n- [ ] t\n\n</div> tail\n\n- [ ] u')
  assert.deepEqual(segments[1], { kind: 'markdown', text: 'tail\n' })
  const [task] = (segments[2] as Extract<Segment, { kind: 'tasks' }>).items
  assert.deepEqual({ line: task.line, raw: task.raw }, { line: 7, raw: '- [ ] u' })
})

test('`<a:b>` is text, not a tag: a tag name is letters, digits and `-`, as CommonMark has it', () => {
  assert.equal(only('a <a:b> c'), 'a <a:b> c')
  assert.deepEqual(inlineRuns('[[N]] a <a:b> c', 'Note.md')[1], { kind: 'text', text: ' a <a:b> c' })
  assert.deepEqual(read('## a <a:b> c'), [{ kind: 'heading', level: 2, text: 'a <a:b> c', markdown: '## a <a:b> c' }])
})

test("an escaped character of a heading is the character: `\\#` is a `#`", () => {
  assert.deepEqual(read('## a \\# b \\* c'), [{ kind: 'heading', level: 2, text: 'a # b * c', markdown: '## a \\# b \\* c', runs: [{ kind: 'text', text: 'a # b * c' }] }])
  assert.equal((read('# a \\# b')[0] as Extract<Segment, { kind: 'heading' }>).text, 'a # b')
})

test("a link's scheme is read in any case, and opens in lower case", () => {
  assert.equal(only('[x](HTTPS://E.COM)'), '[x](https://E.COM)')
  assert.deepEqual(inlineRuns('[[N]] [x](HTTPS://E.COM)', 'Note.md')[2], { kind: 'link', text: 'x', href: 'https://E.COM' })
  assert.equal((read('## [x](HTTPS://E.COM)')[0] as Extract<Segment, { kind: 'heading' }>).markdown, '## [x](https://E.COM)')
  assert.equal(only('[x](MailTo:a@e.com)'), '[x](mailto:a@e.com)')
})

test('a highlight or strong text holds code, tags and links whole, and never starts or ends inside one', () => {
  assert.equal(only('==a <b>c</b> d=='), '**a <b>c</b> d**')
  assert.deepEqual(inlineRuns('[[N]] ==a `c` d==', 'Note.md').slice(1), [{ kind: 'text', text: ' a ' }, { kind: 'text', text: 'c', code: true }, { kind: 'text', text: ' d' }])
  assert.deepEqual(inlineRuns('[[N]] **a `b** c`', 'Note.md').slice(1), [{ kind: 'text', text: ' **a ' }, { kind: 'text', text: 'b** c', code: true }])
  assert.equal(only('**a `b** c`'), '**a `b** c`')
})

test('a bare address keeps the parentheses that pair in it, and ends before an image or a link after it', () => {
  const link = (address: string): Inline => ({ kind: 'link', text: address, href: address })
  assert.deepEqual(inlineRuns('[[N]] https://e.com/a_(b) x', 'Note.md').slice(2), [link('https://e.com/a_(b)'), { kind: 'text', text: ' x' }])
  assert.deepEqual(inlineRuns('[[N]] see https://e.com/a_(b).', 'Note.md').slice(2), [link('https://e.com/a_(b)'), { kind: 'text', text: '.' }])
  assert.deepEqual(inlineRuns('[[N]] https://e.com/a(b x', 'Note.md').slice(2), [link('https://e.com/a(b'), { kind: 'text', text: ' x' }])
  assert.deepEqual(inlineRuns('[[N]] https://e.com/x![i](p.png)', 'Note.md').slice(2), [link('https://e.com/x'), { kind: 'text', text: '(i)' }])
})

test('a quote line right after a reference definition opens a new quote, where four columns are code; a tab after `>` is two', () => {
  // CommonMark: the quote is a new container with no paragraph open in it, so its indented line is code.
  assert.deepEqual(noteLinks('[r]: https://e.com\n>     [[QCode]]', 'Note.md'), [])
  assert.deepEqual(read('[r]: https://e.com\n>     [[QCode]]'), [{ kind: 'markdown', text: '\n>     [[QCode]]' }])
  // A tab after `>` is its optional space and two columns: no code, so the callout's title goes on and the link is one.
  assert.deepEqual(read('> [!note] T\n>\t[[TabCode]]'), [{ kind: 'callout', tone: 'accent', title: 'T', text: '**TabCode**' }])
  assert.deepEqual(noteLinks('> [!note] T\n>\t[[TabCode]]', 'Note.md'), [{ label: 'TabCode', target: 'TabCode' }])
  assert.deepEqual(noteLinks('para\n>\t [[N]]', 'Note.md'), [{ label: 'N', target: 'N' }])
})

test('an escaped wikilink is text for every pass: a highlight in it is read', () => {
  assert.equal(only('a \\[[X ==c== ]] d'), 'a \\[[X **c** ]] d')
})

test("a link two bracket levels deep in a link's text is still a link of its own, and the outer one is none", () => {
  const runs = (text: string) => (read(text)[0] as Extract<Segment, { kind: 'rich' }>).runs
  assert.deepEqual(runs('[x [[b](c.md)] [z](b y) w](https://e)'), [
    { kind: 'text', text: '[x [' },
    { kind: 'note', text: 'b', target: 'c.md' },
    { kind: 'text', text: '] [z](b y) w](' },
    { kind: 'link', text: 'https://e', href: 'https://e' },
    { kind: 'text', text: ')' }
  ])
  assert.deepEqual(noteLinks('[x [[b](c.md)] [z](b y) w](e.md)', 'Note.md'), [{ label: 'b', target: 'c.md' }])
  assert.deepEqual(noteLinks('[x [[b](c.md)] y](https://e)', 'Note.md'), [{ label: 'b', target: 'c.md' }])
  assert.equal((read('- [ ] [x [[b](c.md)] [z](b y) w](e.md)')[0] as Extract<Segment, { kind: 'tasks' }>).items[0].text, '\\[x [**b**] [z](b y) w](e.md)')
  assert.deepEqual(noteLinks('> [!note] T\n> [x [[b](c.md)] [z](b y) w](https://e)', 'Note.md'), [{ label: 'b', target: 'c.md' }])
  // An image is no link: inside a bracket pair of a link's text it is part of that text, as it is right inside it.
  assert.equal(only('[x [![i](p.png)] y](https://e)'), '[x [![i](p.png)] y](https://e)')
})

test("the text after a table's closing tag stays the table's, as written, where no link is counted: what is drawn as a link is what is counted", () => {
  for (const text of ['<table>\n<tr><td>a</td></tr>\n</table> [[N]]', '<table><tr><td>a</td></tr></table> [[N]] [x](f.pdf)']) {
    assert.deepEqual(read(text), [{ kind: 'markdown', text }])
    assert.deepEqual(noteLinks(text, 'Note.md'), [])
    assert.deepEqual(fileLinks(text, 'Note.md'), [])
  }
  assert.deepEqual(read('<div>\n<table>\n<tr><td>a</td></tr>\n</table> [[T]]\n</div>'), [{ kind: 'markdown', text: '<table>\n<tr><td>a</td></tr>\n</table> [[T]]' }])
})

test('the brackets a note link leaves open are escaped only where a `]` before a `(` closes them, never in a tag or an autolink', () => {
  const callout = (line: string): string => (read(`> [!note] T\n> ${line}`)[0] as Extract<Segment, { kind: 'callout' }>).text
  const task = (line: string): string => (read(`- [ ] ${line}`)[0] as Extract<Segment, { kind: 'tasks' }>).items[0].text
  assert.equal(callout('<https://e.com/[x> [b](c.md)'), '<https://e.com/[x> **b**')
  assert.equal(callout('<span title="[">x</span> [b](c.md)'), '<span title="[">x</span> **b**')
  // A bracket nothing closes needs no escape: no link can start there, so the address keeps its `[`.
  assert.equal(callout('https://e.com/a[ [b](c.md)'), 'https://e.com/a[ **b**')
  assert.equal(callout('[a](https://e) [ [b](c.md)'), '[a](https://e) [ **b**')
  assert.equal(callout('[a [b](c.md) d] (e.md)'), '[a **b** d] (e.md)')
  // A link is read before an address: one that ends at a `)` or `,`, or runs into the bracket, leaves it to be escaped.
  assert.equal(callout('(https://e.com)[x [b](c.md) y](e.md)'), '(https://e.com)\\[x **b** y](e.md)')
  assert.equal(callout('https://e.com,[x [b](c.md) y](e.md)'), 'https://e.com,\\[x **b** y](e.md)')
  assert.equal(task('www.e.com/[x [b](c.md) y](e.md)'), 'www.e.com/\\[x **b** y](e.md)')
  assert.equal(task('[a [b](c.md) [c](d.md) e](f.md) [g](h)'), '\\[a **b** **c** e](f.md) [g](h)')
})

test('a title read as plain text drops the brackets a note link leaves open, as it drops every link', () => {
  assert.deepEqual(read('> [!note] [a [b](c.md) d](e.md)'), [{ kind: 'callout', tone: 'accent', title: 'a b d', text: '' }])
  assert.equal((read('## [a [b](c.md) d](e.md)')[0] as Extract<Segment, { kind: 'heading' }>).text, 'a b d')
  const outer = read('> [!note] T\n> body\n> > [!tip] [a [b](c.md) d](e.md)\n> > in')[0] as Extract<Segment, { kind: 'callout' }>
  assert.equal(outer.nested![0].callout.title, 'a b d')
})

test('strong text whose first closing mark is inside a tag or code closes at the next one after it', () => {
  assert.deepEqual(inlineRuns('[[N]] **a <span title="**">b</span> c**', 'Note.md').slice(1), [{ kind: 'text', text: ' ' }, { kind: 'text', text: 'a b c', bold: true }])
  assert.deepEqual(inlineRuns('[[N]] __a <span title="__">b</span> c__', 'Note.md').slice(1), [{ kind: 'text', text: ' ' }, { kind: 'text', text: 'a b c', bold: true }])
  assert.deepEqual(inlineRuns('[[N]] **a `b** c` d**', 'Note.md').slice(1), [
    { kind: 'text', text: ' ' },
    { kind: 'text', text: 'a ', bold: true },
    { kind: 'text', text: 'b** c', bold: true, code: true },
    { kind: 'text', text: ' d', bold: true }
  ])
  // With no closing mark after it, the marks stay as written.
  assert.deepEqual(inlineRuns('[[N]] **a `b** c`', 'Note.md').slice(1), [{ kind: 'text', text: ' **a ' }, { kind: 'text', text: 'b** c', code: true }])
})

test("closing tags alone after a block's closing tag close nothing and go, as the block's own do", () => {
  assert.deepEqual(read('<div>\na\n</div></div>\n\nnext'), [{ kind: 'markdown', text: '\na\n' }, { kind: 'markdown', text: '\nnext' }])
  assert.deepEqual(read('<div>\na\n</div></div> b'), [{ kind: 'markdown', text: '\na\n' }, { kind: 'markdown', text: '</div> b' }])
})

test("inside an open HTML block an indented line is the block's, at the top and in a quote: its closing tag ends the block", () => {
  // A README centres its title with indented tags: the block ends at its `</div>`, not at the end of the note.
  assert.deepEqual(read('<div align=center>\n    <h1>T</h1>\n\n    <p>S</p>\n    </div>\n\n## Next\n\n- [ ] task'), [
    { kind: 'markdown', text: '\n    <h1>T</h1>\n\n    <p>S</p>\n    ', align: 'center' },
    { kind: 'heading', level: 2, text: 'Next', markdown: '## Next' },
    { kind: 'tasks', items: [{ level: 0, status: 'todo', text: 'task', line: 9, raw: '- [ ] task' }] }
  ])
  assert.deepEqual(read('<table>\n    <tr><td>a</td></tr>\n\n    </table>\n\n## Next\n\n- [ ] task'), [
    { kind: 'markdown', text: '<table>\n    <tr><td>a</td></tr>\n\n    </table>' },
    { kind: 'heading', level: 2, text: 'Next', markdown: '## Next' },
    { kind: 'tasks', items: [{ level: 0, status: 'todo', text: 'task', line: 8, raw: '- [ ] task' }] }
  ])
  for (const [text, line] of [['<div align="center">\n\n    </div>\n\n- [ ] t\n\n# H [[L]]', 5], ['<table>\n>     a </table>\n\n- [ ] t\n\n# H [[L]]', 4]] as const) {
    const segments = read(text)
    assert.deepEqual(segments.find(s => s.kind === 'tasks'), { kind: 'tasks', items: [{ level: 0, status: 'todo', text: 't', line, raw: '- [ ] t' }] })
    assert.equal(segments.some(s => 'align' in s && s.kind === 'heading'), false)
    assert.deepEqual(noteLinks(text, 'Note.md'), [{ label: 'L', target: 'L' }])
  }
  // What follows a closing tag on an indented line is past the block, where the line is code: drawn as code, no link
  // counted, as `noteLinks` reads it; at the top, in a details block and in one block inside another.
  for (const [text, last] of [
    ['<div>\n\n    </div>[a](c.md)', { kind: 'markdown', text: '    [a](c.md)' }],
    ['<details><summary>S</summary>\n\n    code </details> [a](c.md)', { kind: 'markdown', text: '    [a](c.md)' }],
    ['<details><summary>O</summary>\n\n<div>\n\n    </div> [a](c.md)\n\n</details>', { kind: 'fold', title: 'O', open: false, segments: [{ kind: 'markdown', text: '    [a](c.md)\n\n' }] }]
  ] as const) {
    assert.deepEqual(read(text).at(-1), last)
    assert.deepEqual(noteLinks(text, 'Note.md'), [])
  }
  // A details block is read by the same rule: it folds, and the task after it keeps its line.
  assert.deepEqual(read('<details>\n<summary>S</summary>\n\n    In\n\n    </details>\n\n- [ ] t'), [
    { kind: 'fold', title: 'S', open: false, segments: [{ kind: 'markdown', text: '    In\n\n    ' }] },
    { kind: 'tasks', items: [{ level: 0, status: 'todo', text: 't', line: 8, raw: '- [ ] t' }] }
  ])
})

test('a strong mark that can only open stops the search for a closing one: what it opens is a pair of its own', () => {
  const runs = (line: string) => inlineRuns(`[[N]] ${line}`, 'Note.md').slice(1)
  assert.deepEqual(runs('**a `x**` **b**'), [
    { kind: 'text', text: ' **a ' },
    { kind: 'text', text: 'x**', code: true },
    { kind: 'text', text: ' ' },
    { kind: 'text', text: 'b', bold: true }
  ])
  assert.deepEqual(runs('__a `x__` __b__'), [
    { kind: 'text', text: ' __a ' },
    { kind: 'text', text: 'x__', code: true },
    { kind: 'text', text: ' ' },
    { kind: 'text', text: 'b', bold: true }
  ])
  assert.deepEqual(runs('**a <i title="**"> **b** c'), [
    { kind: 'text', text: ' **a  ' },
    { kind: 'text', text: 'b', bold: true },
    { kind: 'text', text: ' c' }
  ])
  // A mark that can close still closes past the code.
  assert.deepEqual(runs('**a `x**` b**c'), [
    { kind: 'text', text: ' ' },
    { kind: 'text', text: 'a ', bold: true },
    { kind: 'text', text: 'x**', bold: true, code: true },
    { kind: 'text', text: ' b', bold: true },
    { kind: 'text', text: 'c' }
  ])
})

test('an HTML block closes by the strictest reading that closes it: code tags only where no other closes it, a tag in a code span last', () => {
  const tasks = (text: string) => allSegments(read(text)).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))
  const lines = (text: string) => tasks(text).map(({ line }) => line)
  // CommonMark first: the indented code example is code, and the table and the div close at their own tags.
  assert.deepEqual(read('<table>\n<tr><td>a</td></tr>\n\n    <table> example\n\n</table>\n\n- [ ] t')[0], { kind: 'markdown', text: '<table>\n<tr><td>a</td></tr>\n\n    <table> example\n\n</table>' })
  assert.deepEqual(lines('<table>\n<tr><td>a</td></tr>\n\n    <table> example\n\n</table>\n\n- [ ] t'), [8])
  assert.deepEqual(lines('<div align="center">\n\nUse this:\n\n    <div> example\n\n</div>\n\n- [ ] t'), [9])
  // A div only a tag in a code span closes: it closes there, and the link after it is drawn and counted.
  const span = '<table> W\n\nUse `</table>` x\nb [x](n.md) a'
  assert.deepEqual(read(span)[0], { kind: 'markdown', text: '<table> W\n\nUse `</table>` x' })
  assert.deepEqual(noteLinks(span, 'Docs/Note.md'), [{ label: 'x', target: 'Docs/n.md' }])
  assert.deepEqual(lines('<p>\n\nUse `</p>` here\n\n- [ ] t'), [5])
  // A tag in a code span counts for nothing while a real one closes the block: the task between them is inside, on a whole line of its own.
  assert.deepEqual(lines('<div>\nUse `</div>` here\n\n- [ ] t\n\n</div>'), [4])
})

test("what follows a block's closing tag on its line opens a block only where one closes it, never a details block or a table", () => {
  const lines = (text: string) => allSegments(read(text)).flatMap((segment) => (segment.kind === 'tasks' ? segment.items.map(({ line }) => line) : []))
  assert.deepEqual(lines('<div>a</div><details>b\n\n- [ ] t'), [3])
  assert.deepEqual(lines('<div>a</div><table>b\n\n- [ ] t'), [3])
  assert.deepEqual(lines('<div>a</div><p>b\n\n- [ ] t'), [3])
  assert.deepEqual(read('<div>a</div><p>b</p>').map((segment) => segment.kind), ['markdown', 'markdown'])
})

test('at the top of a note a line indented four columns that goes on a paragraph starts no HTML block, as in CommonMark', () => {
  const text = '> q\n    <p><div>x\n\n1. [ ] t</p>'
  assert.deepEqual(allSegments(read(text)).flatMap((segment) => (segment.kind === 'tasks' ? segment.items.map(({ line }) => line) : [])), [4])
  // Inside a block a README indents the blocks it holds: they are read as blocks.
  assert.deepEqual(read('<div align="center">\n  <p align="right">\n    x\n  </p>\n</div>')[0], { kind: 'markdown', text: '\n    x\n  ', align: 'right' })
})

test("the lines of an HTML table whose opening tag a block took in go on as written after it, where noteLinks reads no link", () => {
  const text = '<details>\n<summary>S</summary>\n\n<table> x\n\n    </details>\nw [[L]] text'
  const segments = read(text)
  assert.deepEqual(segments.at(-1), { kind: 'markdown', text: 'w [[L]] text' })
  assert.deepEqual(noteLinks(text, 'Note.md'), [])
})

test("a strong mark that can only open, by CommonMark's flanking, stops the search for a closing one: punctuation before it too", () => {
  const runs = (line: string) => inlineRuns(`[[N]] ${line}`, 'Note.md').slice(1)
  assert.deepEqual(runs('**a `x**`**b**'), [{ kind: 'text', text: ' **a ' }, { kind: 'text', text: 'x**', code: true }, { kind: 'text', text: 'b', bold: true }])
  assert.deepEqual(runs('__a `x__`__b__'), [{ kind: 'text', text: ' __a ' }, { kind: 'text', text: 'x__', code: true }, { kind: 'text', text: 'b', bold: true }])
})

test("a code span in a link's text is read whole, at every level of brackets, as CommonMark binds it tighter than the link", () => {
  const runs = (line: string) => inlineRuns(line, 'Docs/Note.md')
  const targets = (text: string) => allSegments(read(text)).flatMap((segment) => (segment.kind === 'rich' ? segment.runs : segment.kind === 'list' ? segment.items.flatMap((item) => item.runs) : [])).flatMap((run) => (run.kind === 'note' || run.kind === 'file' ? [run.target] : []))
  // The `](b.md)` in code ends no link: nothing is drawn as a link to `b.md`, and the code is kept.
  assert.deepEqual(read('[a [x](b y) `](b.md)`'), [{ kind: 'markdown', text: '[a [x](b y) `](b.md)`' }])
  assert.deepEqual(runs('See [a [x](b y) `](b.md)` and [[N]]'), [
    { kind: 'text', text: 'See [a [x](b y) ' },
    { kind: 'text', text: '](b.md)', code: true },
    { kind: 'text', text: ' and ' },
    { kind: 'note', text: 'N', target: 'N' }
  ])
  assert.deepEqual(targets('- [a [x](b y) `](b.md)` [[N]]'), ['N'])
  assert.deepEqual(targets('[a [x] `](b.md)` [[N]]'), ['N'])
  assert.deepEqual(runs('[a [x] `](b.md)` [[N]]').slice(1, 2), [{ kind: 'text', text: '](b.md)', code: true }])
  // The code span is part of the outer link's text, which ends at the `]` after it: a link to `e`, no note.
  const outer = 'h [a3 [x](b y) `a](b.md)x`](e) z [[N]]'
  assert.deepEqual(targets(outer), ['N'])
  assert.deepEqual(noteLinks(outer, 'Docs/Note.md'), [{ label: 'N', target: 'N' }])
  // One level down, in a bracket pair of the text, and in a callout, the same.
  assert.deepEqual(targets('[a [b `](c.md)` d] e](f.md) [[N]]'), ['f.md', 'N'])
  assert.deepEqual(noteLinks('> [!note] T\n> [a [x](b y) `](b.md)` [[N]]', 'Docs/Note.md'), [{ label: 'N', target: 'N' }])
  // A run of backticks that never closes is text, so the link it is in is one.
  assert.deepEqual(targets('[a `b](c.md) [[N]]'), ['c.md', 'N'])
  assert.deepEqual(noteLinks('[a `b](c.md)', 'Docs/Note.md'), [{ label: 'a `b', target: 'Docs/c.md' }])
})

test("an HTML block's tag name ends at a space, a slash or a closing bracket, as CommonMark has it: `<div</div>` opens no block", () => {
  const lines = (text: string) => allSegments(read(text)).flatMap((segment) => (segment.kind === 'tasks' ? segment.items.map(({ line }) => line) : []))
  assert.deepEqual(lines('<div</div>\n- [ ] t'), [2])
  assert.deepEqual(lines('<details</details>\n- [ ] t'), [2])
  assert.deepEqual(lines('<div>\n<div</div>\n</div>\n- [ ] t'), [4])
  // A block that never closes holds the rest of the note: the task is inside it, on a whole line of its own.
  assert.deepEqual(lines('<div/>\n- [ ] t'), [2])
})
