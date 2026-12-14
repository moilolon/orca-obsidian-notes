import { assert, test } from 'orca/testing'
import { inlineRuns } from './inline'
import { noteLinks, noteSegments } from './segments'

test('an escaped bracket draws the text, no stray backslash and no button; an escaped bang leaves the bang and a link', () => {
  assert.deepEqual(inlineRuns('\\[[Note]]', 'N.md'), [{ kind: 'text', text: '[[Note]]' }])
  assert.deepEqual(inlineRuns('\\![[Note]]', 'N.md'), [{ kind: 'text', text: '!' }, { kind: 'note', text: 'Note', target: 'Note' }])
  assert.deepEqual(inlineRuns('\\\\[[Note]]', 'N.md'), [{ kind: 'text', text: '\\' }, { kind: 'note', text: 'Note', target: 'Note' }])
})

test('the notes the panel draws as buttons are the ones noteLinks lists, for references too', () => {
  const text = ['[x][r] [Note][] ![Pic][] ![Shortcut] [web][w]', '', '[r]: Docs/Target.md', '[note]: Docs/Note.md', '[pic]: Docs/Pic.md', '[shortcut]: Docs/Shortcut.md', '[w]: https://example.com/a.md'].join('\n')
  const drawn: string[] = []
  for (const segment of noteSegments(text, 'N.md')) {
    if (segment.kind === 'rich') for (const run of segment.runs) if (run.kind === 'note') drawn.push(run.target)
  }
  assert.deepEqual(drawn.sort(), noteLinks(text, 'N.md').map((link) => link.target).sort())
  assert.equal(drawn.length, 4)
})

test('an escaped wikilink is text in a heading, a callout title and a details summary too, with no backslash', () => {
  const [heading] = noteSegments('# \\[[Note]] head\n', 'N.md')
  assert.equal(heading.kind === 'heading' ? heading.text : '', '[[Note]] head')
  const [callout] = noteSegments('> [!note] \\[[Note]] title\n> body\n', 'N.md')
  assert.equal(callout.kind === 'callout' ? callout.title : '', '[[Note]] title')
  const [fold] = noteSegments('<details><summary>\\[[Note]]</summary>\n\nbody\n\n</details>\n', 'N.md')
  assert.equal(fold.kind === 'fold' ? fold.title : '', '[[Note]]')
  // An unescaped one reads as before.
  const [plain] = noteSegments('# [[Note]] head\n', 'N.md')
  assert.equal(plain.kind === 'heading' ? plain.text : '', 'Note head')
})

test('display math and an HTML table handed on whole hold no link, as the panel draws them as code and as written', () => {
  assert.deepEqual(noteLinks('$$\n[x][r]\n$$\n\n[r]: Math.md', 'N.md'), [])
  assert.deepEqual(noteLinks('$$\n[[InMath]]\n$$\n\n[[Real]]', 'N.md'), [{ label: 'Real', target: 'Real' }])
  assert.deepEqual(noteLinks('<table>\n<tr><td><b>[x][r]</b></td><td colspan=2>y</td></tr>\n</table>\n\n[r]: Tbl.md', 'N.md'), [])
  assert.deepEqual(noteLinks('$$ [[Inline]] $$\n', 'N.md'), [])
})

const text = (value: string, bold?: boolean) => ({ kind: 'text', text: value, ...(bold ? { bold } : {}) })
const note = { kind: 'note', text: 'N', target: 'N' }

test('a highlight is plain text around what it holds, its marks gone, wherever its text is bold, a link or code', () => {
  assert.deepEqual(inlineRuns('[[N]] ==**h**== ==a b==', 'D.md'), [note, text(' '), text('h', true), text(' a b')])
  // One rule with readInlineMarks: no `=` inside, and nothing whole (code, math, a wikilink, an address) across a mark.
  assert.deepEqual(inlineRuns('==a=b== [[N]]', 'D.md'), [text('==a=b== '), note])
  assert.deepEqual(inlineRuns('[[N]] ==a ==b== c==', 'D.md'), [note, text(' ==a b c==')])
  assert.deepEqual(inlineRuns('[[N]] ==a `b==` c==', 'D.md'), [note, text(' ==a '), { kind: 'text', text: 'b==', code: true }, text(' c==')])
  assert.deepEqual(inlineRuns('[[N]] ==a $b==c$ d==', 'D.md'), [note, text(' ==a '), { kind: 'text', text: 'b==c', code: true }, text(' d==')])
  assert.deepEqual(inlineRuns('[[N]] ==a [[X==Y]] b==', 'D.md'), [note, text(' ==a '), { kind: 'note', text: 'X==Y', target: 'X==Y' }, text(' b==')])
  assert.deepEqual(inlineRuns('[[N]] ==a [x](https://e.com/==) b==', 'D.md'), [note, text(' ==a '), { kind: 'link', text: 'x', href: 'https://e.com/==' }, text(' b==')])
  // Not a highlight: a space after the opening mark or before the closing one.
  assert.deepEqual(inlineRuns('[[N]] a == b == c', 'D.md'), [note, text(' a == b == c')])
})

test('strong text needs a word beside its marks, and __ opens and closes no strong text inside a word', () => {
  assert.deepEqual(inlineRuns('[[N]] **b** __b__ (__b__)', 'D.md'), [note, text(' '), text('b', true), text(' '), text('b', true), text(' ('), text('b', true), text(')')])
  assert.deepEqual(inlineRuns('[[N]] x__b__y año__b__ snake__case__name', 'D.md'), [note, text(' x__b__y año__b__ snake__case__name')])
  assert.deepEqual(inlineRuns('[[N]] **  ** ** b** **b ** a ** d ** e', 'D.md'), [note, text(' **  ** ** b** **b ** a ** d ** e')])
  assert.deepEqual(inlineRuns('[[N]] **b** and ** c **', 'D.md'), [note, text(' '), text('b', true), text(' and ** c **')])
})

test('a destination holds parentheses that pair, in every reader of a link or an image', () => {
  assert.deepEqual(inlineRuns('[x](https://e.com/a_(b)) [y](https://e.com/a(b(c))) [[N]]', 'D.md'), [
    { kind: 'link', text: 'x', href: 'https://e.com/a_(b)' },
    text(' '),
    { kind: 'link', text: 'y', href: 'https://e.com/a(b(c))' },
    text(' '),
    note
  ])
  assert.deepEqual(inlineRuns('[[N]] [x](a_(b)c.md "t") ![i](p_(1).png)', 'D.md'), [note, text(' '), { kind: 'note', text: 'x', target: 'D.md'.replace('D.md', 'a_(b)c.md') }, text(' (i)')])
  // A parenthesis that never pairs ends no address: not a link, as CommonMark has it.
  assert.deepEqual(inlineRuns('[x](https://e.com/a(b) [[N]]', 'D.md').map((run) => run.kind), ['text', 'link', 'text', 'note'])
  assert.deepEqual(noteLinks('[x](a_(b)c.md) [y](n.md)', 'D.md').map((link) => link.target), ['a_(b)c.md', 'n.md'])
  const [heading] = noteSegments('## [x](https://e.com/a_(b)) and [[N]]', 'D.md')
  assert.equal(heading.kind === 'heading' ? heading.text : '', 'x and N')
})

test('an autolink is a web link, in a heading and a paragraph; an e-mail one is a mailto link', () => {
  assert.deepEqual(inlineRuns('[[N]] <https://e.com/x> <mailto:a@e.com> <a@e.com> <ftp://x.y/z> <b>t</b>', 'D.md'), [
    note,
    text(' '),
    { kind: 'link', text: 'https://e.com/x', href: 'https://e.com/x' },
    text(' '),
    { kind: 'link', text: 'mailto:a@e.com', href: 'mailto:a@e.com' },
    text(' '),
    { kind: 'link', text: 'a@e.com', href: 'mailto:a@e.com' },
    text(' ftp://x.y/z t')
  ])
  // An escaped one is a `<` and the text after it; an upper case scheme is a web address too.
  assert.deepEqual(inlineRuns('[[N]] a \\<a@b.c> b \\<ftp://x> <HTTPS://E.COM>', 'D.md'), [note, text(' a <a@b.c> b <ftp://x> '), { kind: 'link', text: 'HTTPS://E.COM', href: 'https://E.COM' }])
  const [heading] = noteSegments('## See <https://e.com/x> [[N]]', 'D.md')
  assert.deepEqual(heading.kind === 'heading' ? [heading.text, heading.runs] : [], ['See https://e.com/x N', [text('See '), { kind: 'link', text: 'https://e.com/x', href: 'https://e.com/x' }, text(' '), note]])
  const [plain] = noteSegments('## See <https://e.com/x>', 'D.md')
  assert.equal(plain.kind === 'heading' ? plain.text : '', 'See https://e.com/x')
})

test('a hash with no space before it is no closing sequence of a heading', () => {
  const heading = (line: string) => {
    const [segment] = noteSegments(line, 'D.md')
    return segment.kind === 'heading' ? segment.text : ''
  }
  assert.equal(heading('## C# and F#'), 'C# and F#')
  assert.equal(heading('## Head ##'), 'Head')
  assert.equal(heading('## Head #'), 'Head')
  assert.equal(heading('### C# [[N]] F#'), 'C# N F#')
  assert.equal(heading('# F#   '), 'F#')
  assert.equal(heading('## ##'), '')
})

test('an escaped bang is text and the link after it stays a link; an escaped bang before an image link too', () => {
  assert.deepEqual(inlineRuns('[[N]] Hello\\![web](https://u.com)', 'D.md'), [note, text(' Hello!'), { kind: 'link', text: 'web', href: 'https://u.com' }])
  assert.deepEqual(inlineRuns('[[N]] ![web](https://u.com)', 'D.md'), [note, text(' (web)')])
})

test('a link text may hold brackets that pair, a wikilink among them: the link is one, its text plain (a wikilink is its name)', () => {
  assert.deepEqual(inlineRuns('[a [[X]] b](https://u.com) [d [e] f](https://u.com) [[N]]', 'D.md'), [
    { kind: 'link', text: 'a X b', href: 'https://u.com' },
    text(' '),
    { kind: 'link', text: 'd [e] f', href: 'https://u.com' },
    text(' '),
    note
  ])
})

test('the label of a button is plain: the marks of a wikilink alias and of a link text are gone', () => {
  const labels = inlineRuns('[[N|*x*]] [[N|**b** and `c`]] [[N|__u__]] [[N|a_b_c]] [**x**](n.md) [*i*](n.md)', 'D.md').flatMap((run) => (run.kind === 'note' ? [run.text] : []))
  assert.deepEqual(labels, ['x', 'b and c', 'u', 'a_b_c', 'x', 'i'])
})

test('the label of a link reads an image as its alt text', () => {
  assert.deepEqual(inlineRuns('[[N]] [a ![b](p.png) c](https://u.com)', 'D.md'), [note, text(' '), { kind: 'link', text: 'a b c', href: 'https://u.com' }])
})

test('a label reads no mark inside code or math, and an image in it pairs its parentheses as every destination does', () => {
  const link = (label: string) => ({ kind: 'link', text: label, href: 'https://u.com' })
  assert.deepEqual(inlineRuns('[[N]] [`[[X]]`](https://u.com)', 'D.md'), [note, text(' '), link('[[X]]')])
  assert.deepEqual(inlineRuns('[[N]] [**x** `y*z*` $[[X]]$](https://u.com)', 'D.md'), [note, text(' '), link('x y*z* [[X]]')])
  assert.deepEqual(inlineRuns('[[N]] [a ![b](p_(1).png) c](https://u.com)', 'D.md'), [note, text(' '), link('a b c')])
  assert.deepEqual(noteLinks('[a ![b](p_(1).png) c](n.md)', 'D.md').map((one) => one.label), ['a b c'])
})

test('a link text holds no link, and an escaped bracket in it is text', () => {
  assert.deepEqual(inlineRuns('[[N]] [a [b](c.md) d](https://u.com)', 'D.md'), [note, text(' [a '), { kind: 'note', text: 'b', target: 'c.md' }, text(' d]('), { kind: 'link', text: 'https://u.com', href: 'https://u.com' }, text(')')])
  assert.deepEqual(noteLinks('[a [b](c.md) d](e.md)', 'D.md').map((one) => one.target), ['c.md'])
  assert.deepEqual(inlineRuns('[[N]] [a \\[ b](https://u.com)', 'D.md'), [note, text(' '), { kind: 'link', text: 'a [ b', href: 'https://u.com' }])
  // An image in the text, a `data:` one too, keeps the link one.
  assert.deepEqual(noteLinks('[x ![a](data:abc) y](n.md) [![b](my pic.png)](m.md)', 'D.md').map((one) => one.label), ['x a y', 'b'])
})

test('an autolink of another scheme is shown as written, and the scheme of a link is opened in lower case', () => {
  assert.deepEqual(inlineRuns('[[N]] <ftp://x/*a*> <foo:a\\_b> <Mailto:A@B.C>', 'D.md'), [note, text(' ftp://x/*a* foo:a\\_b '), { kind: 'link', text: 'Mailto:A@B.C', href: 'mailto:A@B.C' }])
})
