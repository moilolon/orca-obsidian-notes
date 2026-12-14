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

/** The IconButtons that fold a callout, by label and icon. */
const foldButtons = (view: Awaited<ReturnType<typeof mounted>>): string[] => {
  const found: string[] = []
  const walk = (node: ReturnType<typeof view.tree>): void => {
    if (typeof node !== 'object' || node === null) return
    if (node.type === 'IconButton') found.push(`${node.props?.label}:${node.props?.icon}`)
    for (const child of node.children || []) walk(child)
  }
  walk(view.tree())
  return found
}

test('a callout with a - starts closed and one with a + starts open, each the plain callout with its own title and a button that folds it', async () => {
  const view = await mounted('> [!note]- Shut\n> Hidden body.\n\n> [!tip]+ Ajar\n> Shown body.\n\n> [!warning] Plain\n> Always there.')
  assert.deepEqual(view.errors, [])
  // No Collapsible and no second title: every callout carries its own title, as the plain one does; only the folding ones have the button.
  assert.deepEqual(titles(view, 'Collapsible'), [])
  assert.deepEqual(titles(view, 'Callout'), ['Shut', 'Ajar', 'Plain'])
  assert.deepEqual(foldButtons(view), ['Show:expand', 'Hide:collapse'])
  assert.ok(!shows(view, 'Hidden body.'))
  assert.ok(shows(view, 'Shown body.') && shows(view, 'Always there.'))
  await view.press({ type: 'IconButton', label: 'Show' })
  assert.ok(shows(view, 'Hidden body.'))
  assert.deepEqual(foldButtons(view), ['Hide:collapse', 'Hide:collapse'])
  await view.press({ type: 'IconButton', label: 'Hide' })
  assert.ok(!shows(view, 'Hidden body.'))
  await view.unmount()
})

/** A tree as its types and the text of its Markdown, with the props that say how it is laid out. */
function shape(node: ReturnType<Awaited<ReturnType<typeof mounted>>['tree']>): unknown {
  if (typeof node !== 'object' || node === null) return node
  const { type, props = {}, children = [] } = node
  const kept = Object.fromEntries(['direction', 'gap', 'align', 'grow', 'shrink', 'title', 'tone', 'icon', 'label', 'variant', 'size'].filter((k) => k in props).map((k) => [k, props[k]]))
  const inner = children.map(shape)
  return type === 'Markdown' ? [type, props.content] : [type, kept, ...inner]
}

test('a folding callout is one row: the plain callout, its body only when open, and the button beside it', async () => {
  const view = await mounted('> [!note]- Shut\n> Hidden body.\n\n> [!tip]+ Ajar\n> Shown body.')
  const row = (callout: unknown[], icon: string, label: string) => ['Box', { direction: 'row', gap: 'xs', align: 'start' }, ['Box', { grow: true, shrink: true }, callout], ['IconButton', { icon, label, variant: 'ghost', size: 'xs' }]]
  const tree = view.tree() as { children?: ReturnType<typeof view.tree>[] }
  const found = (tree.children || []).map(shape)
  assert.deepEqual(found, [
    row(['Callout', { tone: 'accent', title: 'Shut' }], 'expand', 'Show'),
    row(['Callout', { tone: 'success', title: 'Ajar' }, ['Markdown', 'Shown body.']], 'collapse', 'Hide')
  ])
  await view.unmount()
})

test('a folded callout inside a callout folds on its own, and its body comes with it once opened', async () => {
  const view = await mounted('> [!note] Outer\n> The outer body.\n>\n> > [!tip]- Inner\n> > The inner body.\n>\n> After it.')
  assert.deepEqual(view.errors, [])
  assert.deepEqual(titles(view, 'Callout'), ['Outer', 'Inner'])
  assert.deepEqual(foldButtons(view), ['Show:expand'])
  assert.ok(shows(view, 'After it.'))
  assert.ok(!shows(view, 'The inner body.'))
  await view.press({ type: 'IconButton', label: 'Show' })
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

function find(node: unknown, match: (item: { type?: string; props?: Record<string, unknown>; children?: unknown[] }) => boolean, found: unknown[] = []): unknown[] {
  if (typeof node !== 'object' || node === null) return found
  const item = node as { type?: string; props?: Record<string, unknown>; children?: unknown[] }
  if (match(item)) found.push(item)
  item.children?.forEach((child) => find(child, match, found))
  return found
}

test('a plain heading is drawn as before; one with marks or links is pieces of the same Heading, links pressable, no Markdown', async () => {
  const kinds = (tree: unknown, type: string) => find(tree, (item) => item.type === type).length
  const plain = JSON.parse(await drawn('### Plain heading')) as unknown
  assert.deepEqual([kinds(plain, 'Heading'), kinds(plain, 'Markdown')], [1, 0])
  const styled = JSON.parse(await drawn('### A *slanted* **strong** `code` [link](https://e.com)')) as unknown
  assert.deepEqual([kinds(styled, 'Heading'), kinds(styled, 'Markdown'), kinds(styled, 'Link'), kinds(styled, 'Text'), kinds(styled, 'Code')], [1, 0, 1, 0, 0])
  const linked = JSON.parse(await drawn('## See [[Garden target]] now')) as unknown
  assert.deepEqual([kinds(linked, 'Heading'), kinds(linked, 'Button')], [2, 1])
  const deep = JSON.parse(await drawn('#### Deep [[Garden target]]')) as unknown
  assert.equal(kinds(deep, 'Button'), 1)
  const logo = await drawn('## Logo ![logo](assets/icon.png)')
  assert.ok(logo.includes('Logo (logo)') && !logo.includes('icon.png') && !logo.includes('"type":"Markdown"'), logo)
  const top = JSON.parse(await drawn('# Top [link](https://e.com)')) as unknown
  assert.deepEqual([kinds(top, 'Markdown'), kinds(top, 'Heading')], [1, 0])
})

test('a web link or an issue reference in a level 3 heading reads in capitals, in levels 2 and 4 as written', async () => {
  const labels = async (text: string) => {
    const tree = JSON.parse(await drawn(text)) as unknown
    return find(tree, (item) => item.type === 'Link').map((item) => JSON.stringify((item as { children?: unknown }).children))
  }
  const [three] = await labels('### A [web link](https://e.com/x) here')
  assert.ok(three.includes('WEB LINK') && !three.includes('web link'), three)
  const [issue] = await labels('### See octo/garden#12 now')
  assert.ok(issue.includes('OCTO/GARDEN#12'), issue)
  for (const text of ['## A [web link](https://e.com/x) here', '#### A [web link](https://e.com/x) here']) {
    const [other] = await labels(text)
    assert.ok(other.includes('web link') && !other.includes('WEB LINK'), text)
  }
  const tree = JSON.parse(await drawn('### Open [[Garden target]] now')) as unknown
  assert.ok(JSON.stringify(find(tree, (item) => item.type === 'Button')).includes('Garden target'))
})

test('a link to a note or a file in a # heading is a button between pieces of # Markdown, web links still open', async () => {
  const kinds = (tree: unknown, type: string) => find(tree, (item) => item.type === type).length
  const tree = JSON.parse(await drawn('# See [[Garden target]] and [web](https://e.com/x) **now**')) as unknown
  assert.equal(kinds(tree, 'Button'), 1)
  assert.equal(kinds(tree, 'Heading'), 0)
  const pieces = find(tree, (item) => item.type === 'Markdown').map((item) => ((item as { props: { content: string } }).props.content))
  assert.deepEqual(pieces, ['# See', '# and [web](https://e.com/x) **now**'])
  const file = JSON.parse(await drawn('# The [[plan.docx]] file')) as unknown
  assert.equal(kinds(file, 'Button'), 1)
  const embed = JSON.parse(await drawn('# Plan ![[Garden target]]')) as unknown
  assert.equal(kinds(embed, 'Button'), 1)
  assert.equal(kinds(embed, 'Image'), 0)
  const plain = JSON.parse(await drawn('# Plain [web](https://e.com/x)')) as unknown
  assert.deepEqual([kinds(plain, 'Markdown'), kinds(plain, 'Button')], [1, 0])
})

test('the pieces of a # heading are Markdown that reads as the text: # and ! escaped, code fenced, entities and addresses kept', async () => {
  const pieces = async (text: string) => find(JSON.parse(await drawn(text)) as unknown, (item) => item.type === 'Markdown').map((item) => (item as { props: { content: string } }).props.content)
  assert.deepEqual(await pieces('# Foo [[Garden target]] # [[Garden target]]'), ['# Foo', '# \\#'])
  assert.deepEqual(await pieces('# A # [[Garden target]] b'), ['# A \\#', '# b'])
  assert.deepEqual(await pieces('# [[Garden target]] Hi!https://e.com/a'), ['# Hi\\![https://e.com/a](https://e.com/a)'])
  assert.deepEqual(await pieces('# Use `` a`b `` with [[Garden target]]'), ['# Use ``a`b`` with'])
  assert.deepEqual(await pieces('# Tom &amp; Jerry [[Garden target]] &copy;'), ['# Tom &amp; Jerry', '# &copy;'])
  assert.deepEqual(await pieces('# [[Garden target]] [x](https://e.com/a_(b)) **bold ** *it* a*b_c<d\\\\'), [
    '# [x](https://e.com/a_%28b%29) \\*\\*bold \\*\\* it a\\*b\\_c\\<d\\\\'
  ])
})

test('a bare www. address or an e-mail address in a # heading piece keeps its underscores unescaped, so Orca\'s Markdown links it whole', async () => {
  const pieces = async (text: string) => find(JSON.parse(await drawn(text)) as unknown, (item) => item.type === 'Markdown').map((item) => (item as { props: { content: string } }).props.content)
  assert.deepEqual(await pieces('# [[Garden target]] see www.e.com/a_b_c and x_y@e.com, a_b'), ['# see www.e.com/a_b_c and x_y@e.com, a\\_b'])
  assert.deepEqual(await pieces('# [[Garden target]] www.e.com/a_. **b**'), ['# www.e.com/a\\_. **b**'])
  // Not an address GFM links (an underscore in its last two labels): escaped as any text.
  assert.deepEqual(await pieces('# [[Garden target]] www._a_.b'), ['# www.\\_a\\_.b'])
  assert.deepEqual(await pieces('# [[Garden target]] www.a.b._x_.y'), ['# www.a.b.\\_x\\_.y'])
  // A `_` that ends the address is no label of it: the address is linked, the mark after it escaped.
  assert.deepEqual(await pieces('# [[Garden target]] _www.e.com_'), ['# \\_www.e.com\\_'])
})

test('an embed of a note in a heading is a button in the heading, not a picture', async () => {
  const tree = JSON.parse(await drawn('### Plan ![[Garden target]]')) as unknown
  assert.equal(find(tree, (item) => item.type === 'Button').length, 1)
  assert.equal(find(tree, (item) => item.type === 'Markdown' || item.type === 'Image').length, 0)
})

test('a heading inside a fold is drawn as one outside: pieces of Orca\'s Heading, its links pressable', async () => {
  const view = await mounted('<details open>\n<summary>S</summary>\n\n### A **strong** [[Garden target]] heading\n\n</details>')
  assert.deepEqual(view.errors, [])
  assert.equal(view.findAll({ type: 'Heading' }).length, 2)
  assert.equal(view.findAll({ type: 'Button' }).length, 1)
  assert.equal(view.findAll({ type: 'Markdown' }).length, 0)
  await view.unmount()
})
