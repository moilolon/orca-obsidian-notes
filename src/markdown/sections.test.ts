import { assert, test } from 'orca/testing'
import { folderCrumbs, layoutOf, sectionColor, sectionIndexes, splitTitle } from './sections'
import { allSegments, noteSegments } from './segments'

test('numbers the sections, each subsection with its own', () => {
  const segments = noteSegments('# Title\nIntro\n## One\n### One.a\nText\n## Two\n## Three')
  const headings = segments
    .map((segment, index) => ({ segment, section: sectionIndexes(segments)[index] }))
    .filter(({ segment }) => segment.kind === 'heading')
    .map(({ segment, section }) => `${segment.kind === 'heading' ? segment.text : ''}:${section}`)
  assert.deepEqual(headings, ['Title:0', 'One:0', 'One.a:0', 'Two:1', 'Three:2'])
})

test('gives every section a color of its own, however many there are', () => {
  for (const scheme of ['light', 'dark'] as const) {
    const colors = Array.from({ length: 60 }, (_unused, index) => sectionColor(index, scheme))
    assert.ok(colors.every((color) => /^#[0-9a-f]{6}$/.test(color)), colors.join(' '))
    assert.equal(new Set(colors).size, colors.length)
  }
  assert.notEqual(sectionColor(0, 'light'), sectionColor(0, 'dark'))
})

test('lists the folders a note sits in, outermost first', () => {
  assert.deepEqual(folderCrumbs('Work/Docs/TODO.md'), [
    { label: 'Work', path: 'Work' },
    { label: 'Docs', path: 'Work/Docs' }
  ])
  assert.deepEqual(folderCrumbs('Top.md'), [])
})

test('takes the opening # heading as the title, or the file name', () => {
  const segments = noteSegments('# Mi lista\n\nText')
  assert.deepEqual(splitTitle(segments, 'TODO'), { title: 'Mi lista', body: [{ kind: 'markdown', text: '\nText' }] })
  assert.equal(splitTitle(noteSegments('Text\n# Later'), 'TODO').title, 'TODO')
})

test('a ## heading inside a details block starts a section as it does outside, and a fold is kept by its kind, title and count', () => {
  const body = noteSegments('## One\n\n<details><summary>S</summary>\n\n## Two\n\nText.\n\n</details>\n\n## Three\n\n> [!note]- S\n> a\n\n<details><summary>S</summary>x</details>\n\n<details><summary>S</summary>y</details>', 'N.md')
  const { sections, keys } = layoutOf(body)
  const headings = allSegments(body).filter((segment) => segment.kind === 'heading').map((segment) => sections.get(segment))
  assert.deepEqual(headings, [0, 1, 2])
  assert.deepEqual([...keys.values()], ['details:S#0', 'callout:S#0', 'details:S#1', 'details:S#2'])
  // A block added above leaves the key of the others as it was.
  const more = layoutOf(noteSegments('New paragraph.\n\n## One\n\n<details><summary>S</summary>\n\n## Two\n\n</details>', 'N.md'))
  assert.deepEqual([...more.keys.values()], ['details:S#0'])
})
