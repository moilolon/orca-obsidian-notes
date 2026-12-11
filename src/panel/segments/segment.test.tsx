import '../components-host'
import { assert, mount, test } from 'orca/testing'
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
