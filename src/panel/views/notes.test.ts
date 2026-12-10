import type { TreeItem } from 'orca'
import { assert, test } from 'orca/testing'
import { canOpen, expandAll, TREE_ROWS, treeToDraw, visibleTree } from './notes'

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

test('says whether a folder finds a row once opened, without closing any other to make room', () => {
  // Under the limit every folder finds its rows.
  assert.equal(canOpen([folder('A', notes('A', 3))], [], 'A'), true)
  // 1,998 notes and A on the top level: A opens with its one row, A/B then finds none.
  const nested = [folder('A', [folder('A/B', notes('A/B', 5))]), ...notes('top', TREE_ROWS - 2)]
  assert.equal(canOpen(nested, [], 'A'), true)
  assert.equal(canOpen(nested, ['A'], 'A/B'), false)
  // A takes every row left before B in tree order: B finds none and nothing else changes.
  const tree = [folder('A', notes('A', TREE_ROWS - 3)), folder('B', [folder('B/X', notes('B/X', 3))]), folder('Z', notes('Z', 3))]
  assert.equal(canOpen(tree, ['B/X', 'Z', 'A'], 'B'), false)
  assert.equal(canOpen(tree, ['B/X', 'Z'], 'B'), true)
  // Opened again, a folder saved open but drawn closed still finds none.
  assert.equal(canOpen(tree, ['A', 'Z'], 'Z'), false)
})

test('draws a saved open folder that finds no row closed, and keeps it in what was asked', () => {
  const tree = [folder('A', notes('A', TREE_ROWS - 3)), folder('B', [folder('B/X', notes('B/X', 3))]), folder('Z', notes('Z', 3))]
  const drawn = visibleTree(tree, ['B/X', 'Z', 'A'])
  assert.deepEqual(drawn.open, ['A'])
  assert.deepEqual(drawn.items.map((item) => [item.key, item.hasChildren === true]), [['A', false], ['B', true], ['Z', true]])
  assert.equal(rows(drawn.items), TREE_ROWS)
  assert.equal(drawn.full, true)
})

test('refuses a folder that would close or shorten one drawn open, and lets one open with the rows that are free', () => {
  const tree = ['A', 'B', 'C'].map((key) => folder(key, notes(key, 1500)))
  // B and C open: B has 1,500 rows, C the 497 left. A above them would take B's and C's rows.
  assert.equal(canOpen(tree, ['B', 'C'], 'A'), false)
  // Below the open ones it opens with the rows that are free, and none left is a refusal.
  assert.equal(canOpen(tree, ['A'], 'B'), true)
  assert.equal(canOpen(tree, ['A', 'B'], 'C'), false)
  // A press that fits exactly: 1,500 and 497 rows under 3 folders make 2,000.
  const exact = [folder('A', notes('A', 1500)), folder('B', notes('B', 497)), folder('C', notes('C', 5))]
  assert.equal(canOpen(exact, ['A'], 'B'), true)
  assert.equal(rows(treeToDraw(exact, ['A', 'B']).items), TREE_ROWS)
  assert.equal(treeToDraw(exact, ['A', 'B']).full, false)
  assert.equal(canOpen(exact, ['A', 'B'], 'C'), false)
  // A folder nested in an open one takes the rows of the open folders after it.
  const nested = [folder('P', [folder('P/X', notes('P/X', 600)), ...notes('P', 10)]), folder('Q', notes('Q', 1500))]
  assert.equal(canOpen(nested, ['P', 'Q'], 'P/X'), false)
  assert.equal(canOpen(nested, ['P'], 'P/X'), true)
  // Rows the limit had already cut are no reason to refuse: Big is cut before and after.
  const cut = [folder('Big', notes('Big', 2500)), folder('Small', notes('Small', 3))]
  assert.equal(canOpen(cut, ['Big'], 'Small'), false)
  assert.equal(canOpen(cut, [], 'Big'), true)
  const cutLater = [folder('A', notes('A', 1000)), folder('Big', notes('Big', 2500))]
  assert.equal(canOpen(cutLater, ['Big'], 'A'), false)
  assert.equal(canOpen(cutLater, ['A'], 'Big'), true)
})

test('expands every folder that can open, in tree order, keeping the open ones and leaving the others closed', () => {
  const tree = ['A', 'B', 'C'].map((key) => folder(key, notes(key, 1500)))
  assert.deepEqual(expandAll(tree, []), { open: ['A', 'B'], refused: ['C'] })
  // B and C drawn open: A would take their rows, so it stays closed.
  assert.deepEqual(expandAll(tree, ['B', 'C']), { open: ['B', 'C'], refused: ['A'] })
  // A tree that fits opens whole.
  const small = [folder('A', [folder('A/B', notes('A/B', 2))]), folder('C', notes('C', 2))]
  assert.deepEqual(expandAll(small, []), { open: ['A', 'A/B', 'C'], refused: [] })
  // A and C drawn open: B between them would take C's rows.
  assert.deepEqual(expandAll(tree, ['C', 'A']), { open: ['C', 'A'], refused: ['B'] })
  // A saved open folder that is not drawn (C here) is kept.
  assert.deepEqual(expandAll(tree, ['C', 'A', 'B']), { open: ['C', 'A', 'B'], refused: [] })
})
