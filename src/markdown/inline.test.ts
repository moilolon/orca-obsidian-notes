import { assert, test } from 'orca/testing'
import { inlineRuns } from './inline'
import { noteLinks } from './links'
import { noteSegments } from './segments'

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
