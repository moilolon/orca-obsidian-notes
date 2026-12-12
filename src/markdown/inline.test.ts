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
