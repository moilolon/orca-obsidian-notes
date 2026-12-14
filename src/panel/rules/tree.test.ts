import type { TreeItem } from '../../protocol'
import { assert, test } from 'orca/testing'
import { canOpen, closedFolders, expandAll, TREE_ROWS, treeToDraw, treeWork, visibleTree } from './tree'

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

/** Every folder of a tree, in tree order. */
const allFolders = (items: readonly TreeItem[]): string[] => items.flatMap((item) => (item.children ? [item.key, ...allFolders(item.children)] : []))

/** Expand all as it was first written: `canOpen` for each folder in turn. Slow, but plainly right. */
function expandAllByPresses(items: readonly TreeItem[], open: readonly string[]): { open: string[]; refused: string[] } {
  const next = [...open]
  const refused: string[] = []
  for (const key of allFolders(items)) {
    if (next.includes(key)) continue
    if (canOpen(items, next, key)) next.push(key)
    else refused.push(key)
  }
  return { open: next, refused }
}

/** A random number generator that gives the same numbers on every run. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** A random tree of folders (none empty) and notes, some of its levels of hundreds of notes. */
function randomTree(random: () => number, key: string, depth: number): TreeItem[] {
  const count = (max: number) => Math.floor(random() * (max + 1))
  const folders = depth < 3 ? count(depth === 0 ? 5 : 3) : 0
  const many = random() < 0.45 ? 900 : 120
  const children: TreeItem[] = []
  for (let index = 0; index < folders; index++) {
    const path = key ? `${key}/d${index}` : `d${index}`
    const inner = randomTree(random, path, depth + 1)
    children.push(folder(path, inner.length ? inner : notes(path, 1)))
  }
  const plain = notes(key || 'root', count(many))
  // Notes before, between or after the folders: the order on screen is the tree's own.
  const at = count(children.length)
  return [...children.slice(0, at), ...plain, ...children.slice(at)]
}

test('opens on Expand all, and says of each folder drawn closed, what a press on each would', () => {
  const random = seeded(59)
  let past = 0
  for (let round = 0; round < 120; round++) {
    const tree = randomTree(random, '', 0)
    if (rows(tree) > TREE_ROWS) past++
    const open = allFolders(tree).filter(() => random() < 0.4).sort(() => random() - 0.5)
    assert.deepEqual(expandAll(tree, open), expandAllByPresses(tree, open), `round ${round}`)
    const drawn = treeToDraw(tree, open)
    const closedRows = (items: readonly TreeItem[]): string[] =>
      items.flatMap((item) => (item.hasChildren && !item.children ? [item.key] : closedRows(item.children ?? [])))
    const expected = new Map(
      closedRows(drawn.items).map((key) => [
        key,
        { opens: canOpen(tree, open, key), opensAfterFolds: canOpen(tree, open.filter((other) => key.startsWith(`${other}/`)), key) }
      ])
    )
    assert.deepEqual(closedFolders(tree, open), expected, `round ${round}`)
  }
  // Most rounds are past the limit, so the walk is what they check.
  assert.ok(past > 60, String(past))
})

test('expands 4,000 folders, or a chain of 1,000 nested ones, in a few passes over the entries', () => {
  const wide = Array.from({ length: 4000 }, (_unused, index) => folder(`F${index}`, notes(`F${index}`, 1)))
  treeWork.steps = 0
  const all = expandAll(wide, [])
  // The root's 4,000 folder rows leave nothing to open: every folder is refused, none checked twice.
  assert.equal(all.open.length, 0)
  assert.equal(all.refused.length, 4000)
  assert.ok(treeWork.steps <= 4 * rows(wide), String(treeWork.steps))
  // 1,000 folders of one note under a root of 1,500 notes.
  const many = [...Array.from({ length: 1000 }, (_unused, index) => folder(`G${index}`, notes(`G${index}`, 1))), ...notes('root', 1500)]
  treeWork.steps = 0
  // Each one opens with its note, taken from the root's last notes.
  assert.equal(expandAll(many, []).open.length, 1000)
  assert.ok(treeWork.steps <= 4 * rows(many), String(treeWork.steps))
  let chain: TreeItem[] = notes('deep', 3)
  for (let depth = 1000; depth > 0; depth--) chain = [folder(`C${depth}`, [...chain, ...notes(`C${depth}`, 2)])]
  treeWork.steps = 0
  const deep = expandAll(chain, [])
  assert.ok(deep.open.length > 0)
  assert.ok(treeWork.steps <= 4 * rows(chain), String(treeWork.steps))
  treeWork.steps = 0
  closedFolders(wide, [])
  assert.ok(treeWork.steps <= 4 * rows(wide), String(treeWork.steps))
})
