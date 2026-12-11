/**
 * What the person does to the notes tree: its filter, and folding and unfolding its folders.
 *
 * @module
 */
import { read, set } from '../host'
import { expandAll, folderKeys, canOpen, treeModel, type TreeModel } from '../rules/tree'
import { expanded, filterFolded, tree, treeFilter, treeRefused } from '../state'

/** The tree as the panel holds it now, worked out as the view does. */
function current(): TreeModel | null {
  const items = read(tree)
  return items ? treeModel(items, read(treeFilter), read(expanded), read(filterFolded), read(treeRefused)) : null
}

/** Narrows the tree to the entries whose name holds `value`; the folders folded meanwhile open again. */
export function setTreeFilter(value: string): void {
  set(treeFilter, value)
  set(filterFolded, [])
}

/**
 * Expand all, and the funnel while filtering: opens every folder that can open without taking a
 * row from one drawn open; the others stay closed and the note says why. Filtering, it unfolds
 * what the filter shows and leaves the tree's own folding as it was.
 */
export function expandFolders(): void {
  const model = current()
  if (!model) return
  const all = expandAll(model.counted, model.openNow)
  const opened = new Set(all.open)
  if (model.filtering) set(filterFolded, folderKeys(model.shown).filter((key) => !opened.has(key)))
  else set(expanded, all.open)
  set(treeRefused, all.refused.length ? { keys: all.refused, filter: read(treeFilter), open: all.open } : null)
}

/** Folds every folder the tree shows; filtering, only what the filter shows, and the tree's own folding stays. */
export function collapseFolders(): void {
  const model = current()
  if (!model) return
  if (model.filtering) set(filterFolded, folderKeys(model.shown))
  else set(expanded, [])
}

/**
 * The person pressed a folder. Only their own press changes the open folders, each key once. A
 * folder that cannot open (no row left, or it would take rows from one drawn open) changes
 * nothing: it stays closed, and the press is remembered for the note.
 */
export function toggleFolder(key: string, open: boolean): void {
  const model = current()
  if (!model) return
  if (!open) {
    if (model.filtering) set(filterFolded, [...new Set([...read(filterFolded), key])])
    else set(expanded, read(expanded).filter((k) => k !== key))
  } else if (!canOpen(model.counted, model.openNow, key)) set(treeRefused, { keys: [key], filter: read(treeFilter), open: model.openNow })
  else if (model.filtering) set(filterFolded, read(filterFolded).filter((k) => k !== key))
  else if (!read(expanded).includes(key)) set(expanded, [...read(expanded), key])
}
