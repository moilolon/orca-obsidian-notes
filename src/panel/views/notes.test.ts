import type { TreeItem } from 'orca'
import { assert, test } from 'orca/testing'
import { openFolder, TREE_ROWS, treeToDraw, visibleTree } from './notes'

const notes = (folder: string, count: number): TreeItem[] => Array.from({ length: count }, (_unused, index) => ({ key: `${folder}/${index}.md`, label: String(index) }))
const folder = (key: string, children: TreeItem[]): TreeItem => ({ key, label: key, icon: 'folder', children })

/** Every row the Tree is given, at every level. */
const rows = (items: readonly TreeItem[]): number => items.reduce((sum, item) => sum + 1 + rows(item.children ?? []), 0)

test('gives the Tree a closed folder as one row that loads its notes when it opens', () => {
  const drawn = visibleTree([folder('A', notes('A', 3)), { key: 'top.md', label: 'top' }], [])
  assert.deepEqual(drawn, { items: [{ key: 'A', label: 'A', icon: 'folder', hasChildren: true }, { key: 'top.md', label: 'top' }], open: [], full: false })
})

test('opens the folders asked for, nested ones too, and nothing under a closed one', () => {
  const tree = [folder('A', [folder('A/B', notes('A/B', 2)), ...notes('A', 2)]), folder('C', [folder('C/D', notes('C/D', 2))])]
  const drawn = visibleTree(tree, ['A', 'A/B', 'C/D'])
  assert.deepEqual(drawn.open, ['A', 'A/B'])
  assert.equal(rows(drawn.items), 7)
  assert.equal(drawn.full, false)
})

test('stays under the rows Orca draws, keeping every row of a level before a folder of it opens', () => {
  const tree = ['A', 'B', 'C'].map((key) => folder(key, notes(key, 1500)))
  const drawn = visibleTree(tree, ['A', 'B', 'C'])
  // A takes 1,500 of the 1,997 rows left, B the 497 that remain, and C stays closed.
  assert.deepEqual(drawn.open, ['A', 'B'])
  assert.deepEqual(drawn.items.map((item) => item.key), ['A', 'B', 'C'])
  assert.equal(drawn.items[1].children?.length, 497)
  assert.equal(drawn.items[2].children, undefined)
  assert.equal(drawn.items[2].hasChildren, true)
  assert.equal(rows(drawn.items), TREE_ROWS)
  assert.equal(drawn.full, true)
  // One folder of more notes than Orca draws still opens, with the first ones.
  const big = visibleTree([folder('Big', notes('Big', TREE_ROWS + 50))], ['Big'])
  assert.deepEqual(big.open, ['Big'])
  assert.equal(rows(big.items), TREE_ROWS)
  assert.equal(big.full, true)
  // Exactly TREE_ROWS rows: nothing is left out.
  const exact = visibleTree([folder('Exact', notes('Exact', TREE_ROWS - 1))], ['Exact'])
  assert.equal(rows(exact.items), TREE_ROWS)
  assert.equal(exact.full, false)
  const flat = visibleTree(notes('root', TREE_ROWS + 5), [])
  assert.equal(flat.items.length, TREE_ROWS)
  assert.equal(flat.full, true)
})

test('hands a tree that fits under the limit whole, as it is, and a bigger one by its open folders', () => {
  const small = [folder('A', notes('A', 3)), { key: 'top.md', label: 'top' }]
  assert.deepEqual(treeToDraw(small, ['A']), { items: small, open: ['A'], full: false })
  const big = [folder('A', notes('A', TREE_ROWS))]
  assert.deepEqual(treeToDraw(big, []).items, [{ key: 'A', label: 'A', icon: 'folder', hasChildren: true }])
})

test('opens a folder once, closing the oldest others when no row is left, and never holds a key twice', () => {
  assert.deepEqual(openFolder([folder('A', notes('A', 3))], ['A'], 'A'), ['A'])
  // A takes every row but the two of the top level: B finds none, so A closes.
  const full = [folder('A', notes('A', TREE_ROWS - 2)), folder('B', notes('B', 5))]
  assert.deepEqual(openFolder(full, ['A'], 'B'), ['B'])
  assert.deepEqual(openFolder(full, ['A', 'A'], 'A'), ['A'])
  // The parents of the folder stay, and a folder with no row to give stays closed.
  const nested = [folder('A', [folder('A/B', notes('A/B', 5))]), ...notes('top', TREE_ROWS - 2)]
  assert.deepEqual(openFolder(nested, ['A'], 'A/B'), null)
})
