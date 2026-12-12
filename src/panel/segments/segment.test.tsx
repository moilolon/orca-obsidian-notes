import '../components-host'
import { assert, mount, test } from 'orca/testing'
import { layoutOf } from '../../markdown/sections'
import { noteSegments } from '../../markdown/segments'
import { SegmentView } from './segment'

async function drawn(text: string): Promise<string> {
  const view = await mount(() => <>{noteSegments(text, 'Note.md').map((segment) => SegmentView(segment, 0))}</>)
  const summary = JSON.stringify(view.tree())
  assert.deepEqual(view.errors, [])
  await view.unmount()
  return summary
}

test('an image that cannot be drawn leaves its alt text where it was, a picture with none leaves nothing', async () => {
  const summary = await drawn('A web picture: ![A web *picture*](https://example.com/p.png) and a missing one ![Missing](none.png) and ![](bare.png).')
  assert.ok(summary.includes('*(A web \\\\*picture\\\\*)*'), summary)
  assert.ok(summary.includes('*(Missing)*'), summary)
  assert.ok(!summary.includes('p.png'), summary)
})

test('a callout inside a callout is drawn as a callout inside it', async () => {
  const summary = await drawn('> [!note] Outer\n> The outer body.\n>\n> > [!tip] Inner\n> > The inner body.\n>\n> After it.')
  const tree = JSON.parse(summary) as { type: string; props?: { title?: string }; children?: unknown[] }
  const callouts: string[] = []
  const walk = (node: unknown): void => {
    if (typeof node !== 'object' || node === null) return
    const item = node as { type?: string; props?: { title?: string }; children?: unknown[] }
    if (item.type === 'Callout') callouts.push(String(item.props?.title))
    item.children?.forEach(walk)
  }
  walk(tree)
  assert.deepEqual(callouts, ['Outer', 'Inner'])
  assert.ok(!summary.includes('[!tip]'), summary)
  assert.ok(summary.includes('The inner body.') && summary.includes('After it.'), summary)
  // The inner callout is inside the outer one, before the text that follows it.
  assert.ok(summary.indexOf('"title":"Inner"') < summary.indexOf('After it.'), summary)
})

/** A note's segments drawn the way the reading view draws them, each at its own place. */
async function mounted(text: string) {
  const segments = noteSegments(text, 'Note.md')
  const layout = layoutOf(segments)
  return mount(() => <>{segments.map((segment) => SegmentView(segment, 0, layout))}</>)
}

/** Whether Orca draws the words: what a closed Collapsible holds is in the plugin's tree but not on screen. */
const shows = (view: Awaited<ReturnType<typeof mounted>>, words: string): boolean => view.findAll({ type: 'Markdown', text: new RegExp(words) }).length > 0

/** The titles of every element of a type the panel draws, closed ones and those nested in others included. */
function titles(view: Awaited<ReturnType<typeof mounted>>, type: string): string[] {
  const found: string[] = []
  const walk = (node: ReturnType<typeof view.tree>): void => {
    if (typeof node !== 'object' || node === null) return
    if (node.type === type) found.push(String(node.props?.title))
    for (const child of node.children || []) walk(child)
  }
  walk(view.tree())
  return found
}

test('a callout with a - starts closed and one with a + starts open, both under a Collapsible in the callout, and the press folds each', async () => {
  const view = await mounted('> [!note]- Shut\n> Hidden body.\n\n> [!tip]+ Ajar\n> Shown body.\n\n> [!warning] Plain\n> Always there.')
  assert.deepEqual(view.errors, [])
  assert.deepEqual(titles(view, 'Collapsible'), ['Shut', 'Ajar'])
  // The callout that does not fold has its own title and no control; the folding ones keep the tone and carry the title in the Collapsible.
  assert.deepEqual(titles(view, 'Callout'), ['undefined', 'undefined', 'Plain'])
  assert.ok(!shows(view, 'Hidden body.'))
  assert.ok(shows(view, 'Shown body.') && shows(view, 'Always there.'))
  await view.toggle({ type: 'Collapsible', label: 'Shut' })
  assert.ok(shows(view, 'Hidden body.'))
  await view.toggle({ type: 'Collapsible', label: 'Ajar' })
  assert.ok(!shows(view, 'Shown body.'))
  await view.unmount()
})

test('a folded callout inside a callout is a fold inside it, and its body comes with it once opened', async () => {
  const view = await mounted('> [!note] Outer\n> The outer body.\n>\n> > [!tip]- Inner\n> > The inner body.\n>\n> After it.')
  assert.deepEqual(view.errors, [])
  assert.deepEqual(titles(view, 'Collapsible'), ['Inner'])
  assert.ok(shows(view, 'After it.'))
  assert.ok(!shows(view, 'The inner body.'))
  await view.toggle({ type: 'Collapsible', label: 'Inner' })
  assert.ok(shows(view, 'The inner body.'))
  await view.unmount()
})

test('a details block starts closed unless it has open, its summary the title and its body what folds, with the word Details for none', async () => {
  const view = await mounted('<details>\n<summary>Closed one</summary>\n\nClosed body.\n\n</details>\n\n<details open>\n<summary>Open one</summary>\n\nOpen body.\n\n</details>\n\n<details>\nNo summary body.\n</details>')
  assert.deepEqual(view.errors, [])
  assert.deepEqual(titles(view, 'Collapsible'), ['Closed one', 'Open one', 'Details'])
  assert.ok(!shows(view, 'Closed body.') && !shows(view, 'No summary body.') && shows(view, 'Open body.'))
  await view.toggle({ type: 'Collapsible', label: 'Details' })
  assert.ok(shows(view, 'No summary body.'))
  await view.unmount()
})

test('a details block inside a details block folds on its own, and what is inside draws as it does outside a fold', async () => {
  const view = await mounted('<details open>\n<summary>Outer</summary>\n\nOuter text.\n\n- [ ] A task\n\n<details>\n<summary>Inner</summary>\n\nInner text.\n\n</details>\n\n</details>')
  assert.deepEqual(view.errors, [])
  assert.deepEqual(titles(view, 'Collapsible'), ['Outer', 'Inner'])
  assert.ok(shows(view, 'Outer text'))
  assert.ok(!shows(view, 'Inner text.'))
  await view.toggle({ type: 'Collapsible', label: 'Inner' })
  assert.ok(shows(view, 'Inner text.'))
  await view.toggle({ type: 'Collapsible', label: 'Outer' })
  assert.ok(!shows(view, 'Outer text'))
  await view.unmount()
})
