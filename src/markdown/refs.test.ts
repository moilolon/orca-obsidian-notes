import { assert, test } from 'orca/testing'
import { inlineRuns, needsRuns } from './inline'
import { refOfAddress, splitRefs } from './refs'
import { noteSegments } from './segments'

const WIDGETS = { label: 'acme/widgets#12', href: 'https://github.com/acme/widgets/issues/12' }

test('reads the short form at the start of a line, after a bracket and in a sentence', () => {
  assert.deepEqual(splitRefs('acme/widgets#12'), [WIDGETS])
  assert.deepEqual(splitRefs('See acme/widgets#12 now'), ['See ', WIDGETS, ' now'])
  assert.deepEqual(splitRefs('Fixed (acme/widgets#12).'), ['Fixed (', WIDGETS, ').'])
  assert.deepEqual(splitRefs('Fixed [acme/widgets#12], done'), ['Fixed [', WIDGETS, '], done'])
  assert.deepEqual(splitRefs('acme/widgets#12.'), [WIDGETS, '.'])
})

test('does not read a bare number, a word, a path or a start that follows a link', () => {
  for (const text of ['#123', 'issue #123', 'a.acme/widgets#12', 'src/acme/widgets#12', './acme/widgets#12', 'acme/widgets#12x', 'acme/widgets#', 'acme/widgets#1/2']) {
    assert.deepEqual(splitRefs(text), [text], text)
  }
  assert.deepEqual(splitRefs('acme/widgets#12', false), ['acme/widgets#12'])
})

test('shortens the address of a GitHub issue or pull request and of a GitLab issue or merge request', () => {
  assert.deepEqual(refOfAddress('https://github.com/acme/widgets/issues/12'), WIDGETS)
  assert.deepEqual(refOfAddress('https://github.com/acme/widgets/pull/7#issuecomment-1'), { label: 'acme/widgets#7', href: 'https://github.com/acme/widgets/pull/7#issuecomment-1' })
  assert.deepEqual(refOfAddress('https://gitlab.com/acme/widgets/-/issues/4'), { label: 'acme/widgets#4', href: 'https://gitlab.com/acme/widgets/-/issues/4' })
  assert.deepEqual(refOfAddress('https://gitlab.com/acme/tools/widgets/-/merge_requests/3'), { label: 'acme/tools/widgets!3', href: 'https://gitlab.com/acme/tools/widgets/-/merge_requests/3' })
  for (const address of ['https://github.com/acme/widgets', 'https://github.com/acme/widgets/issues', 'https://github.com/acme/widgets/pull/7/files', 'https://gitlab.com/acme/widgets/-/pipelines/3', 'https://example.com/acme/widgets/issues/12']) {
    assert.equal(refOfAddress(address), null, address)
  }
})

test('a line becomes runs with its references', () => {
  assert.deepEqual(inlineRuns('Closes acme/widgets#12 and https://gitlab.com/acme/widgets/-/merge_requests/3.', 'N.md'), [
    { kind: 'text', text: 'Closes ' },
    { kind: 'ref', ...WIDGETS },
    { kind: 'text', text: ' and ' },
    { kind: 'ref', label: 'acme/widgets!3', href: 'https://gitlab.com/acme/widgets/-/merge_requests/3' },
    { kind: 'text', text: '.' }
  ])
  assert.deepEqual(inlineRuns('<https://github.com/acme/widgets/pull/9>', 'N.md'), [{ kind: 'ref', label: 'acme/widgets#9', href: 'https://github.com/acme/widgets/pull/9' }])
})

test('leaves code, links, wikilinks and other addresses as they were', () => {
  const same = ['`acme/widgets#12`', '[[acme/widgets#12]]', '[the bug](https://github.com/acme/widgets/issues/12)', 'https://example.com/acme/widgets/issues/12', '[a](x.md)acme/widgets#12', 'plain #12']
  for (const line of same) assert.ok(!inlineRuns(line, 'N.md').some((run) => run.kind === 'ref'), line)
  assert.ok(!needsRuns('Nothing here, only #12 and https://example.com/a', 'N.md'))
  assert.ok(needsRuns('See acme/widgets#12', 'N.md'))
})

test('a paragraph or a list with a reference is runs, one without stays Markdown', () => {
  assert.deepEqual(noteSegments('Fixes acme/widgets#12\n\n- one\n- see acme/widgets#12\n\n- [ ] task acme/widgets#12\n\nJust text #12', 'N.md').map((segment) => segment.kind), ['rich', 'list', 'tasks', 'markdown'])
  assert.deepEqual(noteSegments('Just text\n\n- a\n- b', 'N.md'), [{ kind: 'markdown', text: 'Just text\n\n- a\n- b' }])
  const heading = noteSegments('# Title acme/widgets#12', 'N.md')
  assert.equal(heading.length, 1)
  assert.equal(heading[0].kind, 'heading')
})

test('emphasis around a reference is taken out, and a reference in bold stays bold', () => {
  assert.deepEqual(inlineRuns('*see acme/widgets#12 now*', 'N.md'), [{ kind: 'text', text: 'see ' }, { kind: 'ref', ...WIDGETS }, { kind: 'text', text: ' now' }])
  assert.deepEqual(inlineRuns('*acme/widgets#12*', 'N.md'), [{ kind: 'ref', ...WIDGETS }])
  assert.deepEqual(inlineRuns('**acme/widgets#12**', 'N.md'), [{ kind: 'ref', ...WIDGETS, bold: true }])
})

test('an image or a link text is not read for a reference', () => {
  assert.ok(!inlineRuns('![acme/widgets#12](img.png)', 'N.md').some((run) => run.kind === 'ref'))
  assert.ok(!inlineRuns('![[acme/widgets#12.png]]', 'N.md').some((run) => run.kind === 'ref'))
})

test('an indented code block holds no reference, as on a paragraph without one', () => {
  for (const indent of ['    ', '\t']) {
    for (const line of ['acme/widgets#12', 'https://github.com/acme/widgets/issues/12']) {
      assert.deepEqual(noteSegments(`Text\n\n${indent}${line}`, 'N.md').map((segment) => segment.kind), ['markdown'], line)
    }
  }
  assert.deepEqual(noteSegments('- item\n\n    acme/widgets#12', 'N.md').map((segment) => segment.kind), ['markdown'])
  assert.deepEqual(noteSegments('Text\n    acme/widgets#12', 'N.md').map((segment) => segment.kind), ['rich'])
})

test('an escaped hash is not a reference and is shown without its backslash', () => {
  assert.deepEqual(inlineRuns('acme/widgets\\#12', 'N.md'), [{ kind: 'text', text: 'acme/widgets#12' }])
  assert.deepEqual(inlineRuns('*see acme/widgets\\#12*', 'N.md'), [{ kind: 'text', text: 'see acme/widgets#12' }])
})

test('indented code is read as code wherever a block begins', () => {
  const kinds = (text: string) => noteSegments(text, 'N.md').map((segment) => segment.kind)
  assert.deepEqual(kinds('    acme/widgets#12'), ['markdown'])
  assert.deepEqual(kinds('# Title\n    acme/widgets#12'), ['heading', 'markdown'])
  assert.deepEqual(kinds('```\ncode\n```\n    acme/widgets#12'), ['markdown'])
  assert.deepEqual(kinds('---\ntags: a\n---\n    acme/widgets#12'), ['markdown'])
  assert.deepEqual(kinds('# Title\n\tacme/widgets#12'), ['heading', 'markdown'])
})
