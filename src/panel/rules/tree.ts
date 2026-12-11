/**
 * The rules of the notes tree: the filter, the counts, the limit of what Orca draws and what is drawn.
 *
 * @module
 */
import type { TreeItem } from '../../protocol'

/** The notes of a tree, folders left out. */
export function countNotes(items: readonly TreeItem[]): number {
  return items.reduce((sum, item) => sum + (item.children ? countNotes(item.children) : item.key.toLowerCase().endsWith('.md') ? 1 : 0), 0)
}

/**
 * The tree narrowed to the entries whose name holds `words`, with the folders on the way to
 * them; a folder whose name holds them keeps all it has.
 */
function filterTree(items: readonly TreeItem[], words: string): TreeItem[] {
  const wanted = words.trim().toLocaleLowerCase()
  if (!wanted) return [...items]
  const kept: TreeItem[] = []
  for (const item of items) {
    if (item.label.toLocaleLowerCase().includes(wanted)) kept.push(item)
    else if (item.children) {
      const children = filterTree(item.children, wanted)
      if (children.length) kept.push({ ...item, children })
    }
  }
  return kept
}

export function folderKeys(items: readonly TreeItem[]): string[] {
  return items.flatMap((item) => (item.children ? [item.key, ...folderKeys(item.children)] : []))
}

/** The tree with, beside each folder, how many notes it holds. */
function withCounts(items: readonly TreeItem[]): TreeItem[] {
  return items.map((item) => (item.children ? { ...item, description: String(countNotes(item.children)), children: withCounts(item.children) } : item))
}

/** The items, every level counted, that Orca draws in one Tree; past them it draws none. */
export const TREE_ROWS = 2000

/**
 * Steps of work over the tree, counted where every pass visits its entries (`countRows`,
 * `visibleTree`, `walkTree`): the tests read it to check that Expand all and a render stay within a
 * few passes over the vault, whatever its shape.
 */
export const treeWork = { steps: 0 }

/** What the Tree is given past TREE_ROWS, and what the note above the tree says of it. */
export type DrawnTree = {
  items: TreeItem[]
  /** The folders drawn open. */
  open: string[]
  /** Some row was left out. */
  full: boolean
  /** Folding a folder drawn open would show some row left out outside it. */
  foldHelps: boolean
}

/**
 * What the Tree is given: the rows of the open folders only, each closed folder one row that
 * loads its own when it opens, so a vault of any size stays under TREE_ROWS. At each level the
 * folders' rows come first, then the open folders, in tree order, each with as many of its rows
 * as still fit, then the plain notes of the level with what is left, cut from the end. So a folder
 * that opens takes rows from the last notes of its own level and of its parents' levels, never
 * from its parents' folders, and even one of more than TREE_ROWS notes opens. An open folder that
 * finds no row left is drawn closed and stays in `open` as it was.
 */
export function visibleTree(items: readonly TreeItem[], open: readonly string[]): DrawnTree {
  const wanted = new Set(open)
  const opened: string[] = []
  let left = TREE_ROWS
  let full = false
  // Each row left out, and each open folder that took rows, as a step in the order rows are given
  // out: rows freed by folding a folder go to what comes after it.
  let step = 0
  let lastCut = -1
  let firstOpened = Infinity
  const cut = () => {
    full = true
    lastCut = step++
  }
  const level = (list: readonly TreeItem[]): TreeItem[] => {
    treeWork.steps += list.length
    const folders = list.filter((item) => item.children)
    const folderRows = Math.min(folders.length, left)
    if (folderRows < folders.length) cut()
    left -= folderRows
    const drawnFolders = new Map<string, TreeItem>()
    for (const item of folders.slice(0, folderRows)) {
      const { children, ...folder } = item
      if (!wanted.has(item.key)) {
        drawnFolders.set(item.key, { ...folder, hasChildren: true })
        continue
      }
      if (left === 0) {
        cut()
        drawnFolders.set(item.key, { ...folder, hasChildren: true })
        continue
      }
      opened.push(item.key)
      const before = left
      drawnFolders.set(item.key, { ...folder, children: level(children ?? []) })
      if (left < before) firstOpened = Math.min(firstOpened, step++)
    }
    const notes = list.length - folders.length
    const noteRows = Math.min(notes, left)
    if (noteRows < notes) cut()
    left -= noteRows
    let note = 0
    return list.flatMap((item) => {
      if (item.children) {
        const folder = drawnFolders.get(item.key)
        return folder ? [folder] : []
      }
      return note++ < noteRows ? [item] : []
    })
  }
  const drawnItems = level(items)
  return { items: drawnItems, open: opened, full, foldHelps: lastCut > firstOpened }
}

/** Every row of the items, folders and the rows of their children. */
function countRows(items: readonly TreeItem[]): number {
  treeWork.steps += items.length
  return items.reduce((sum, item) => sum + 1 + countRows(item.children ?? []), 0)
}

/**
 * What the Tree is given: the whole tree, as it always was, when every row fits under TREE_ROWS,
 * and `visibleTree` of it only past that.
 */
export function treeToDraw(items: readonly TreeItem[], open: readonly string[]): DrawnTree {
  if (countRows(items) <= TREE_ROWS) return { items: [...items], open: [...open], full: false, foldHelps: false }
  return visibleTree(items, open)
}

/** Each folder drawn open, with how many rows of its own (its children) it draws. */
function rowsOfOpen(items: readonly TreeItem[], open: ReadonlySet<string>, into = new Map<string, number>()): Map<string, number> {
  for (const item of items) {
    if (!item.children || !open.has(item.key)) continue
    into.set(item.key, item.children.length)
    rowsOfOpen(item.children, open, into)
  }
  return into
}

/**
 * Whether the folder `key` can open beside the `open` ones: it gets at least one row, and no
 * folder drawn open now, other than its parents, is drawn closed or loses a row for it. Its
 * parents stay open and only the last notes of their levels give way (see `visibleTree`); a
 * folder above other open ones would take their rows, so it stays closed instead, as one that
 * finds no row left does. Rows the limit already cut are no reason to refuse.
 */
export function canOpen(items: readonly TreeItem[], open: readonly string[], key: string): boolean {
  const before = treeToDraw(items, open)
  const after = treeToDraw(items, [...open, key])
  if (!after.open.includes(key)) return false
  const now = rowsOfOpen(after.items, new Set(after.open))
  return [...rowsOfOpen(before.items, new Set(before.open))].every(([folder, rows]) =>
    key.startsWith(`${folder}/`) ? now.has(folder) : (now.get(folder) ?? -1) >= rows
  )
}

/** What `walkTree` finds of a folder drawn closed. */
type ClosedFolder = {
  /** It can open now, as `canOpen` says. */
  opens: boolean
  /** It could open once the folders drawn open that are not its parents are folded. */
  opensAfterFolds: boolean
}

/**
 * One pass over the tree in the order `visibleTree` gives out its rows, which answers for every
 * folder drawn closed what `canOpen` answers for one, and, with `accept`, opens each one that can,
 * as Expand all does. It costs a pass over the entries and, per folder, a search over the levels
 * above it, never a `visibleTree` per folder.
 *
 * When a folder X opens with `left` rows still free at its place, it takes `taken` of them, and
 * the rows lost are the last ones given out after it: the rows after its place form, level by
 * level from its own outwards, the open folders that follow (`later`, which must not lose a row)
 * then the plain notes of the level (`notes`, which may give way). X can open when none of the
 * rows from `left - taken` to `left` belongs to a `later` block. Folders always hold something
 * (the worker lists no empty one, and the filter keeps none), so a folder drawn open has a row.
 */
function walkTree(items: readonly TreeItem[], open: readonly string[], accept: boolean): { open: string[]; refused: string[]; closed: Map<string, ClosedFolder> } {
  const saved = new Set(open)
  const next = [...open]
  const refused: string[] = []
  const closed = new Map<string, ClosedFolder>()
  // The rows a folder's subtree takes once it opens, with the saved folders inside it open.
  const subtree = new Map<TreeItem, number>()
  const rowsIfOpen = (item: TreeItem): number => {
    let rows = subtree.get(item)
    if (rows === undefined) {
      const children = item.children ?? []
      treeWork.steps += children.length
      rows = children.length + children.reduce((sum, child) => sum + (child.children && saved.has(child.key) ? rowsIfOpen(child) : 0), 0)
      subtree.set(item, rows)
    }
    return rows
  }
  const savedRows = (item: TreeItem): number => (item.children && saved.has(item.key) ? rowsIfOpen(item) : 0)
  // The levels the walk is in, outermost first: the rows of the open folders still to come on
  // each, its plain notes, and running sums from the outermost one.
  const later: number[] = []
  const notes: number[] = []
  const sum: number[] = []
  const busy: number[] = []
  const setLater = (value: number) => {
    const top = later.length - 1
    later[top] = value
    sum[top] = (top ? sum[top - 1] : 0) + value + notes[top]
    busy[top] = (top ? busy[top - 1] : 0) + (value > 0 ? 1 : 0)
  }
  // The level holding the row at `position`, counted from the place being looked at outwards.
  const levelAt = (position: number): number => {
    const total = sum[sum.length - 1]
    let low = 0
    let high = sum.length - 1
    while (low < high) {
      const middle = (low + high) >> 1
      if (sum[middle] >= total - position) high = middle
      else low = middle + 1
    }
    return low
  }
  // Whether taking `taken` of the `left` rows free here leaves every following open folder whole.
  const fits = (left: number, taken: number): boolean => {
    const total = sum[sum.length - 1]
    const end = Math.min(left, total)
    const start = left - taken
    if (start >= end) return true
    const outer = levelAt(end - 1)
    const inner = levelAt(start)
    if (inner - outer > 1 && busy[inner - 1] - busy[outer] > 0) return false
    const startOf = (index: number) => total - sum[index]
    if (later[inner] > 0 && startOf(inner) + later[inner] > start) return false
    return outer === inner || later[outer] === 0
  }
  const refuseAll = (list: readonly TreeItem[]) => {
    for (const key of folderKeys(list)) if (!saved.has(key)) refused.push(key)
  }
  let left = TREE_ROWS
  // `foldersAbove`: the folder rows of the levels above, which no fold frees.
  const level = (list: readonly TreeItem[], foldersAbove: number) => {
    treeWork.steps += list.length
    const folders = list.filter((item) => item.children)
    const reserved = Math.min(folders.length, left)
    left -= reserved
    const foldersHere = foldersAbove + folders.length
    later.push(0)
    notes.push(list.length - folders.length)
    setLater(folders.reduce((rows, item) => rows + savedRows(item), 0))
    folders.forEach((item, index) => {
      setLater(later[later.length - 1] - savedRows(item))
      if (index >= reserved) {
        if (accept) refuseAll([item])
        return
      }
      if (saved.has(item.key) && left > 0) {
        level(item.children ?? [], foldersHere)
        return
      }
      const opens = !saved.has(item.key) && left > 0 && fits(left, Math.min(rowsIfOpen(item), left))
      if (!accept) closed.set(item.key, { opens, opensAfterFolds: TREE_ROWS - foldersHere > 0 })
      else if (opens) {
        next.push(item.key)
        level(item.children ?? [], foldersHere)
      } else refuseAll([item])
    })
    left -= Math.min(list.length - folders.length, left)
    later.pop()
    notes.pop()
    sum.pop()
    busy.pop()
  }
  level(items, 0)
  return { open: next, refused, closed }
}

/**
 * The open folders after Expand all: the `open` ones, all kept, then every other folder in tree
 * order that `canOpen` beside them. Those that cannot stay closed and are listed as `refused`.
 * One pass over the tree (`walkTree`), not a `canOpen` per folder.
 */
export function expandAll(items: readonly TreeItem[], open: readonly string[]): { open: string[]; refused: string[] } {
  if (countRows(items) <= TREE_ROWS) {
    const kept = new Set(open)
    return { open: [...open, ...folderKeys(items).filter((key) => !kept.has(key))], refused: [] }
  }
  const { open: next, refused } = walkTree(items, open, true)
  return { open: next, refused }
}

/**
 * Each folder drawn closed, with whether it can open now and whether it could once the folders
 * drawn open that are not its parents are folded: one pass over the tree, for the note above it.
 * Empty when the whole tree is drawn.
 */
export function closedFolders(items: readonly TreeItem[], open: readonly string[]): Map<string, ClosedFolder> {
  if (countRows(items) <= TREE_ROWS) return new Map()
  return walkTree(items, open, false).closed
}

/** Whether two lists of keys hold the same keys in the same order. */
function sameKeys(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((key, index) => key === other[index])
}

/** The folders that could not open at the person's last press, as `treeRefused` holds them. */
export type Refusal = { keys: string[]; filter: string; open: string[] }

/** What the notes view draws, worked out from what the panel holds of the tree. */
export type TreeModel = {
  /** The tree narrowed to the filter. */
  shown: TreeItem[]
  /** The same with each folder's count: what the Tree is given a part of. */
  counted: TreeItem[]
  /** Every folder of the whole tree. */
  folders: string[]
  filtering: boolean
  /** The folders open now: those on the way to a match while filtering, but for the ones folded; else the open ones. */
  openNow: string[]
  drawn: DrawnTree
  /** Some folder pressed or reached by Expand all, still drawn closed, still cannot open. */
  refused: boolean
  /** The note says to fold folders: folding would show rows left out or let a refused folder open. */
  foldHelps: boolean
}

/**
 * What the notes view draws. A folder the person pressed or Expand all reached that could not
 * open is explained while the filter and the open folders are as they were then and one of them,
 * still drawn closed, still cannot open (a change on disk can make room or take the folder away):
 * one pass over the tree answers for every folder drawn closed, however many were refused. The note
 * tells the person to fold folders only when folding would help; otherwise it says to search.
 */
export function treeModel(items: readonly TreeItem[], filter: string, open: readonly string[], folded: readonly string[], refusal: Refusal | null): TreeModel {
  const shown = filterTree(items, filter)
  const filtering = Boolean(filter.trim())
  const counted = withCounts(shown)
  const foldedKeys = new Set(folded)
  const openNow = filtering ? folderKeys(shown).filter((key) => !foldedKeys.has(key)) : [...open]
  const drawn = treeToDraw(counted, openNow)
  const closed = refusal !== null && refusal.filter === filter && sameKeys(refusal.open, openNow) ? closedFolders(counted, openNow) : null
  const stillRefused = closed && refusal ? refusal.keys.filter((key) => closed.get(key)?.opens === false) : []
  const foldHelps = (drawn.full && drawn.foldHelps) || stillRefused.some((key) => closed?.get(key)?.opensAfterFolds)
  return { shown, counted, folders: folderKeys(items), filtering, openNow, drawn, refused: stillRefused.length > 0, foldHelps }
}
