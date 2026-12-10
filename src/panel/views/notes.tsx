/**
 * The notes view: the vault's tree and its filter.
 *
 * @module
 */
import { Box, EmptyState, IconButton, Input, read, set, Spinner, Stack, Text, Toolbar, Tree, type TreeItem } from 'orca'
import { openNote } from '../actions/note'
import { expanded, filterFolded, guarded, lastNote, problem, text, tree, treeFilter, treeLimit, treeRefused, truncated } from '../state'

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

function folderKeys(items: readonly TreeItem[]): string[] {
  return items.flatMap((item) => (item.children ? [item.key, ...folderKeys(item.children)] : []))
}

/** The tree with, beside each folder, how many notes it holds. */
function withCounts(items: readonly TreeItem[]): TreeItem[] {
  return items.map((item) => (item.children ? { ...item, description: String(countNotes(item.children)), children: withCounts(item.children) } : item))
}

/** The items, every level counted, that Orca draws in one Tree; past them it draws none. */
export const TREE_ROWS = 2000

/**
 * What the Tree is given: the rows of the open folders only, each closed folder one row that
 * loads its own when it opens, so a vault of any size stays under TREE_ROWS. The open folders
 * take the rows in tree order: every row of a level drawn is kept before a folder of it opens, and
 * a folder opens with as many of its rows as still fit, so even one of more than TREE_ROWS notes
 * opens. An open folder that finds no row left is drawn closed and stays in `open` as it was;
 * the `open` returned lists only the folders drawn open. `full` says that some row was left out.
 */
export function visibleTree(items: readonly TreeItem[], open: readonly string[]): { items: TreeItem[]; open: string[]; full: boolean } {
  const wanted = new Set(open)
  const opened: string[] = []
  let left = TREE_ROWS
  let full = false
  const level = (list: readonly TreeItem[]): TreeItem[] => {
    const rows = list.slice(0, left)
    if (rows.length < list.length) full = true
    left -= rows.length
    return rows.map((item) => {
      if (!item.children) return item
      const { children, ...folder } = item
      if (!wanted.has(item.key)) return { ...folder, hasChildren: true }
      if (left === 0) {
        full = true
        return { ...folder, hasChildren: true }
      }
      opened.push(item.key)
      return { ...folder, children: level(children) }
    })
  }
  return { items: level(items), open: opened, full }
}

/** Every row of the items, folders and the rows of their children. */
function countRows(items: readonly TreeItem[]): number {
  return items.reduce((sum, item) => sum + 1 + countRows(item.children ?? []), 0)
}

/**
 * What the Tree is given: the whole tree, as it always was, when every row fits under TREE_ROWS,
 * and `visibleTree` of it only past that.
 */
export function treeToDraw(items: readonly TreeItem[], open: readonly string[]): { items: TreeItem[]; open: string[]; full: boolean } {
  if (countRows(items) <= TREE_ROWS) return { items: [...items], open: [...open], full: false }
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
 * folder drawn open now is drawn closed or loses a row for it. The rows go to the open folders in
 * tree order, so a folder above open ones would take theirs; it then stays closed instead, as one
 * that finds no row left does. Rows the limit already cut are no reason to refuse.
 */
export function canOpen(items: readonly TreeItem[], open: readonly string[], key: string): boolean {
  const before = treeToDraw(items, open)
  const after = treeToDraw(items, [...open, key])
  if (!after.open.includes(key)) return false
  const now = rowsOfOpen(after.items, new Set(after.open))
  return [...rowsOfOpen(before.items, new Set(before.open))].every(([folder, rows]) => (now.get(folder) ?? -1) >= rows)
}

/**
 * The open folders after Expand all: the `open` ones, all kept, then every other folder in tree
 * order that `canOpen` beside them. Those that cannot stay closed and are listed as `refused`.
 */
export function expandAll(items: readonly TreeItem[], open: readonly string[]): { open: string[]; refused: string[] } {
  const next = [...open]
  const refused: string[] = []
  for (const key of folderKeys(items)) {
    if (next.includes(key)) continue
    if (canOpen(items, next, key)) next.push(key)
    else refused.push(key)
  }
  return { open: next, refused }
}

/** Whether `key` is a row of the drawn items, as a closed folder. */
function drawnClosed(items: readonly TreeItem[], key: string): boolean {
  return items.some((item) => (item.key === key ? item.hasChildren === true && !item.children : drawnClosed(item.children ?? [], key)))
}

/** Whether two lists of keys hold the same keys in the same order. */
function sameKeys(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((key, index) => key === other[index])
}

export function NotesView() {
  const items = read(tree)
  if (items === null) return <Spinner label={text('readingVault')} />
  // After a failed read the error says what happened: "no notes" would mislead.
  if (items.length === 0 && read(problem)) return null
  if (items.length === 0) return <EmptyState icon="file-text" title={text('noNotesTitle')} description={text('noNotesDescription')} />
  const filter = read(treeFilter)
  const shown = filterTree(items, filter)
  const folders = folderKeys(items)
  const filtering = Boolean(filter.trim())
  const counted = withCounts(shown)
  // While filtering, every folder on the way to a match is open, but for the ones the person folded.
  const openNow = filtering ? folderKeys(shown).filter((key) => !read(filterFolded).includes(key)) : read(expanded)
  const drawn = treeToDraw(counted, openNow)
  // Folders the person pressed, or Expand all reached, that could not open: the note says why
  // while the filter and the open folders are as they were then and one of them, still drawn
  // closed, still cannot open (a change on disk can make room or take the folder away).
  const refusal = read(treeRefused)
  const refused =
    refusal !== null &&
    refusal.filter === filter &&
    sameKeys(refusal.open, openNow) &&
    refusal.keys.some((key) => drawnClosed(drawn.items, key) && !canOpen(counted, openNow, key))
  // Expand all, and the funnel while filtering: open every folder that can open without taking a
  // row from one drawn open; the others stay closed and the note says why.
  const openAll = () => {
    const all = expandAll(counted, openNow)
    if (filtering) set(filterFolded, folderKeys(shown).filter((key) => !all.open.includes(key)))
    else set(expanded, all.open)
    set(treeRefused, all.refused.length ? { keys: all.refused, filter, open: all.open } : null)
  }
  return (
    <Stack gap="sm">
      {/* The filter and, beside it, the tree's two actions: unfold and fold every folder. */}
      <Box direction="row" align="center" gap="xs">
        <Box grow minWidth={0}>
          <Input
            label={text('filterNotes')}
            labelHidden
            type="search"
            placeholder={text('filterNotes')}
            value={filter}
            onChange={(value) => {
              set(treeFilter, value)
              set(filterFolded, [])
            }}
          />
        </Box>
        {/* Orca's Input takes no icon inside it: the funnel sits after it, as the magnifier after the search box. Dimmed with nothing typed; with a filter, pressing it shows every match again, the folders folded since unfolded. */}
        <IconButton icon="filter" label={text('filterNotes')} tooltip={text('filterNotes')} variant="ghost" size="xs" disabled={!filtering} onPress={openAll} />
        {folders.length ? (
          <Toolbar label={text('treeActions')} gap="none">
            {/* Filtering, they fold and unfold what the filter shows, and leave the tree's own folding as it was. */}
            <IconButton icon="expand" label={text('expandAll')} tooltip={text('expandAll')} variant="ghost" size="xs" onPress={openAll} />
            <IconButton icon="collapse" label={text('collapseAll')} tooltip={text('collapseAll')} variant="ghost" size="xs" onPress={() => (filtering ? set(filterFolded, folderKeys(shown)) : set(expanded, []))} />
          </Toolbar>
        ) : null}
      </Box>
      {/* Worked out from what is drawn now: some row left out, or the folder just pressed refused. */}
      {shown.length > 0 && (drawn.full || refused) ? <Text muted size="xs">{text('treeFull', { count: TREE_ROWS })}</Text> : null}
      {shown.length === 0 ? (
        <Text muted size="sm">{text('noMatches')}</Text>
      ) : (
        <Tree
          label={text('notesTree')}
          items={drawn.items}
          selected={read(lastNote) || undefined}
          expanded={drawn.open}
          maxHeight="none"
          // Only the person's own press changes the open folders, each key once. A folder that cannot
          // open (no row left, or it would take rows from one drawn open) changes nothing: it stays
          // closed, and the press is remembered for the note.
          onToggle={({ key, expanded: open }) => {
            if (!open) {
              if (filtering) set(filterFolded, [...new Set([...read(filterFolded), key])])
              else set(expanded, read(expanded).filter((k) => k !== key))
            } else if (!canOpen(counted, openNow, key)) set(treeRefused, { keys: [key], filter, open: openNow })
            else if (filtering) set(filterFolded, read(filterFolded).filter((k) => k !== key))
            else if (!read(expanded).includes(key)) set(expanded, [...read(expanded), key])
          }}
          onSelect={({ key }) => {
            if (key.toLowerCase().endsWith('.md')) void guarded(() => openNote(key))
          }}
        />
      )}
      {read(truncated) ? <Text muted size="xs">{text('truncated', { count: read(treeLimit) })}</Text> : null}
    </Stack>
  )
}
