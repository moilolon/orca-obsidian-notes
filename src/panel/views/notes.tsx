/**
 * The notes view: the vault's tree and its filter.
 *
 * @module
 */
import { Box, EmptyState, IconButton, Input, read, Spinner, Stack, Text, Toolbar, Tree, type TreeItem as OrcaTreeItem } from 'orca'
import { openNote } from '../actions/note'
import { collapseFolders, expandFolders, setTreeFilter, toggleFolder } from '../actions/vaults'
import { TREE_ROWS, treeModel } from '../rules/tree'
import { expanded, filterFolded, guarded, lastNote, problem, text, tree, treeFilter, treeLimit, treeRefused, truncated } from '../state'

export function NotesView() {
  const items = read(tree)
  if (items === null) return <Spinner label={text('readingVault')} />
  // After a failed read the error says what happened: "no notes" would mislead.
  if (items.length === 0 && read(problem)) return null
  if (items.length === 0) return <EmptyState icon="file-text" title={text('noNotesTitle')} description={text('noNotesDescription')} />
  const filter = read(treeFilter)
  const { shown, folders, filtering, drawn, refused, foldHelps } = treeModel(items, filter, read(expanded), read(filterFolded), read(treeRefused))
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
            onChange={setTreeFilter}
          />
        </Box>
        {/* Orca's Input takes no icon inside it: the funnel sits after it, as the magnifier after the search box. Dimmed with nothing typed; with a filter, pressing it unfolds the folders folded since, as Expand all does: each one that can open without taking rows from a folder drawn open. */}
        <IconButton icon="filter" label={text('filterNotes')} tooltip={text('filterNotes')} variant="ghost" size="xs" disabled={!filtering} onPress={expandFolders} />
        {folders.length ? (
          <Toolbar label={text('treeActions')} gap="none">
            {/* Filtering, they fold and unfold what the filter shows, and leave the tree's own folding as it was. */}
            <IconButton icon="expand" label={text('expandAll')} tooltip={text('expandAll')} variant="ghost" size="xs" onPress={expandFolders} />
            <IconButton icon="collapse" label={text('collapseAll')} tooltip={text('collapseAll')} variant="ghost" size="xs" onPress={collapseFolders} />
          </Toolbar>
        ) : null}
      </Box>
      {/* Worked out from what is drawn now: some row left out, or the folder just pressed refused. */}
      {shown.length > 0 && (drawn.full || refused) ? <Text muted size="xs">{text(foldHelps ? 'treeFull' : 'treeFullSearch', { count: TREE_ROWS })}</Text> : null}
      {shown.length === 0 ? (
        <Text muted size="sm">{text('noMatches')}</Text>
      ) : (
        <Tree
          label={text('notesTree')}
          items={drawn.items as OrcaTreeItem[]}
          selected={read(lastNote) || undefined}
          expanded={drawn.open}
          maxHeight="none"
          onToggle={({ key, expanded: open }) => toggleFolder(key, open)}
          onSelect={({ key }) => {
            if (key.toLowerCase().endsWith('.md')) void guarded(() => openNote(key))
          }}
        />
      )}
      {read(truncated) ? <Text muted size="xs">{text('truncated', { count: read(treeLimit) })}</Text> : null}
    </Stack>
  )
}
