import type { TreeItem } from 'orca'
import { assert, test } from 'orca/testing'
import { canOpen, expandAll, TREE_ROWS, treeToDraw, visibleTree } from './notes'

const notes = (folder: string, count: number): TreeItem[] => Array.from({ length: count }, (_unused, index) => ({ key: `${folder}/${index}.md`, label: String(index) }))
const folder = (key: string, children: TreeItem[]): TreeItem => ({ key, label: key, icon: 'folder', children })

/** Every row the Tree is given, at every level. */
const rows = (items: readonly TreeItem[]): number => items.reduce((sum, item) => sum + 1 + rows(item.children ?? []), 0)

test('gives the Tree a closed folder as one row that loads its notes when it opens', () => {
  const drawn = visibleTree([folder('A', notes('A', 3)), { key: 'top.md', label: 'top' }], [])
  assert.deepEqual(drawn, { items: [{ key: 'A', label: 'A', icon: 'folder', hasChildren: true }, { key: 'top.md', label: 'top' }], open: [], full: false, foldHelps: false })
})

test('opens the folders asked for, nested ones too, and nothing under a closed one', () => {
  const tree = [folder('A', [folder('A/B', notes('A/B', 2)), ...notes('A', 2)]), folder('C', [folder('C/D', notes('C/D', 2))])]
  const drawn = visibleTree(tree, ['A', 'A/B', 'C/D'])
  assert.deepEqual(drawn.open, ['A', 'A/B'])
  assert.equal(rows(drawn.items), 7)
  assert.equal(drawn.full, false)
})

test('stays under the rows Orca draws, giving the open folders their rows in tree order', () => {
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
  assert.deepEqual(treeToDraw(small, ['A']), { items: small, open: ['A'], full: false, foldHelps: false })
  const big = [folder('A', notes('A', TREE_ROWS))]
  assert.deepEqual(treeToDraw(big, []).items, [{ key: 'A', label: 'A', icon: 'folder', hasChildren: true }])
})

test('says whether a folder finds a row once opened, without closing any other to make room', () => {
  // Under the limit every folder finds its rows.
  assert.equal(canOpen([folder('A', notes('A', 3))], [], 'A'), true)
  // 1,998 notes and A on the top level: A opens with its one row, and A/B takes its five rows
  // from the last notes of the top level, a level of its parents.
  const nested = [folder('A', [folder('A/B', notes('A/B', 5))]), ...notes('top', TREE_ROWS - 2)]
  assert.equal(canOpen(nested, [], 'A'), true)
  assert.equal(canOpen(nested, ['A'], 'A/B'), true)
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

test('opens a folder of a level of 2,000 rows or more by taking the last notes of that level', () => {
  // Two folders and 2,100 notes at the root: the notes fill every row left after the folders.
  const flat = [folder('Templates', notes('Templates', 5)), folder('Daily', notes('Daily', 5)), ...notes('root', 2100)]
  const closed = visibleTree(flat, [])
  assert.equal(rows(closed.items), TREE_ROWS)
  assert.equal(closed.full, true)
  // Nothing is open, so no fold would show the notes left out: only the search reaches them.
  assert.equal(closed.foldHelps, false)
  assert.equal(canOpen(flat, [], 'Templates'), true)
  const one = visibleTree(flat, ['Templates'])
  assert.deepEqual(one.open, ['Templates'])
  assert.equal(one.items[0].children?.length, 5)
  assert.equal(one.items.length, 2 + 1993)
  assert.equal(rows(one.items), TREE_ROWS)
  assert.equal(one.foldHelps, true)
  // Daily below the open Templates takes root notes too, not Templates' rows.
  assert.equal(canOpen(flat, ['Templates'], 'Daily'), true)
  assert.deepEqual(expandAll(flat, []), { open: ['Templates', 'Daily'], refused: [] })
  // Big holds Big/Sub and 2,500 notes: Sub opens with the rows of Big's last notes.
  const big = [folder('Big', [folder('Big/Sub', notes('Big/Sub', 3)), ...notes('Big', 2500)])]
  const bigOnly = visibleTree(big, ['Big'])
  assert.equal(bigOnly.items[0].children?.length, 1 + 1998)
  assert.equal(bigOnly.foldHelps, false)
  assert.equal(canOpen(big, ['Big'], 'Big/Sub'), true)
  const withSub = visibleTree(big, ['Big', 'Big/Sub'])
  assert.deepEqual(withSub.open, ['Big', 'Big/Sub'])
  assert.equal(withSub.items[0].children?.[0].children?.length, 3)
  assert.equal(withSub.items[0].children?.length, 1 + 1995)
  assert.equal(rows(withSub.items), TREE_ROWS)
  assert.equal(withSub.foldHelps, true)
  assert.deepEqual(expandAll(big, []), { open: ['Big', 'Big/Sub'], refused: [] })
})

test('takes exactly the rows a folder needs from the notes of its level, and gives them back when it folds', () => {
  // F and 1,995 notes at the root: 1,996 rows closed, 2,001 with F open.
  const tree = [folder('F', notes('F', 5)), ...notes('root', 1995)]
  const closed = visibleTree(tree, [])
  assert.equal(rows(closed.items), 1996)
  assert.equal(closed.full, false)
  const open = visibleTree(tree, ['F'])
  assert.equal(open.items[0].children?.length, 5)
  assert.equal(open.items.length, 1 + 1994)
  assert.equal(rows(open.items), TREE_ROWS)
  assert.equal(open.full, true)
  assert.equal(open.foldHelps, true)
  // Folded again, every note of the level is back.
  assert.deepEqual(visibleTree(tree, []), closed)
})

test('still refuses a folder that would take the rows of an open folder that is not its parent', () => {
  // The round-3 case: B and C open, A above them.
  const tree = ['A', 'B', 'C'].map((key) => folder(key, notes(key, 1500)))
  assert.equal(canOpen(tree, ['B', 'C'], 'A'), false)
  // A folder's own folders never give way: P/Y open, P/X before it would shorten P/Y.
  const nested = [folder('P', [folder('P/X', notes('P/X', 600)), folder('P/Y', notes('P/Y', 1500)), ...notes('P', 10)])]
  assert.equal(canOpen(nested, ['P', 'P/Y'], 'P/X'), false)
  // With P/Y folded, P/X opens and only P's last notes give way.
  assert.equal(canOpen(nested, ['P'], 'P/X'), true)
})
