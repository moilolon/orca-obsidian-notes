/**
 * The notes view: the vault's tree and its filter.
 *
 * @module
 */
import { Box, EmptyState, IconButton, Input, read, set, Spinner, Stack, Text, Toolbar, Tree, type TreeItem } from 'orca'
import { openNote } from '../actions/note'
import { expanded, filterFolded, guarded, lastNote, problem, text, tree, treeFilter, treeLimit, truncated } from '../state'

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
        <IconButton icon="filter" label={text('filterNotes')} tooltip={text('filterNotes')} variant="ghost" size="xs" disabled={!filtering} onPress={() => set(filterFolded, [])} />
        {folders.length ? (
          <Toolbar label={text('treeActions')} gap="none">
            {/* Filtering, they fold and unfold what the filter shows, and leave the tree's own folding as it was. */}
            <IconButton icon="expand" label={text('expandAll')} tooltip={text('expandAll')} variant="ghost" size="xs" onPress={() => (filtering ? set(filterFolded, []) : set(expanded, folders))} />
            <IconButton icon="collapse" label={text('collapseAll')} tooltip={text('collapseAll')} variant="ghost" size="xs" onPress={() => (filtering ? set(filterFolded, folderKeys(shown)) : set(expanded, []))} />
          </Toolbar>
        ) : null}
      </Box>
      {shown.length === 0 ? (
        <Text muted size="sm">{text('noMatches')}</Text>
      ) : (
        <Tree
          label={text('notesTree')}
          items={withCounts(shown)}
          selected={read(lastNote) || undefined}
          // While filtering, every folder on the way to a match is open, but for the ones the person folded.
          expanded={filtering ? folderKeys(shown).filter((key) => !read(filterFolded).includes(key)) : read(expanded)}
          maxHeight="none"
          onToggle={({ key, expanded: open }) => {
            if (filtering) set(filterFolded, open ? read(filterFolded).filter((k) => k !== key) : [...read(filterFolded), key])
            else set(expanded, open ? [...read(expanded), key] : read(expanded).filter((k) => k !== key))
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
