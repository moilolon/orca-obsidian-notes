/**
 * The vault list, the vault in use and its tree, and what the person does to the tree: its filter, folding and unfolding.
 *
 * @module
 */
import { read, set } from '../host'
import { plugin } from '../plugin'
import { expandAll, folderKeys, canOpen, treeModel, type TreeModel } from '../rules/tree'
import { backlinks, expanded, filterFolded, imageSources, lastNote, newVault, note, recent, results, sectionLines, steps, stepsAt, tree, treeFilter, treeLimit, treeRefused, truncated, vault, vaults, vaultTags, view, type OpenNote } from '../state'
import { scrollToTop, showView } from './navigation'
import { openNote } from './note'

/** The path being typed to add a vault. */
export function setNewVault(path: string): void {
  set(newVault, path)
}

/** Turns the line under each section heading on or off; remembered. */
export function setSectionLines(on: boolean): void {
  set(sectionLines, on)
}

/** The folder dialog waits for the person: give it the longest wait Orca allows. */
const PICKER_TIMEOUT_MS = 120000

/**
 * The vault's tree. `quiet` keeps the tree on screen while it loads (a change on disk); a
 * failure puts back what was there, so the spinner never stays.
 */
export async function loadTree(options: { refresh?: boolean; quiet?: boolean } = {}): Promise<void> {
  const before = read(tree)
  if (!options.quiet) set(tree, null)
  try {
    const answer = await plugin.request('notes.tree', { vault: read(vault), refresh: options.refresh === true })
    set(tree, answer.items)
    set(truncated, answer.truncated)
    set(treeLimit, answer.limit)
  } catch (error) {
    set(tree, before || [])
    throw error
  }
}

/** The vault changed on disk: the tree and the open note follow it without a spinner. */
export async function followDisk(): Promise<void> {
  set(vaultTags, null)
  // An image may have changed too: its new bytes get a new name, so ask again.
  set(imageSources, {})
  await loadTree({ quiet: true })
  const open = read(note)
  if (!open) return
  try {
    await openNote(open.path, false)
  } catch {
    // Renamed or deleted: the panel keeps showing what it read last.
  }
}

export async function switchVault(path: string): Promise<void> {
  set(vault, path)
  set(note, null)
  set(lastNote, '')
  set(steps, [])
  set(stepsAt, -1)
  set(recent, [])
  set(vaultTags, null)
  set(expanded, [])
  set(results, null)
  set(backlinks, null)
  set(imageSources, {})
  set(tree, [])
  // The new vault's tree is read from its top, even when the tree was already shown.
  scrollToTop()
  showView('notes')
  await loadTree()
}

export async function addVault(): Promise<void> {
  const path = read(newVault).trim()
  if (!path) return
  const answer = await plugin.request('vaults.add', { path })
  set(vaults, answer.vaults)
  set(newVault, '')
  await switchVault(answer.added)
}

export async function pickVault(): Promise<void> {
  const answer = await plugin.request('vaults.pick', undefined, { timeoutMs: PICKER_TIMEOUT_MS })
  set(vaults, answer.vaults)
  if (answer.added) await switchVault(answer.added)
}

export async function removeVault(path: string): Promise<void> {
  const answer = await plugin.request('vaults.remove', { path })
  set(vaults, answer.vaults)
  if (read(vault) !== path) return
  if (answer.vaults.length) return switchVault(answer.vaults[0])
  set(vault, '')
  set(tree, [])
  set(note, null)
  set(view, 'vaults')
}

/** Reads the disk again, whatever the worker kept; the view stays where it is. */
export async function reload(open: OpenNote | null): Promise<void> {
  set(imageSources, {})
  await loadTree({ refresh: true })
  if (open) await openNote(open.path, read(view) === 'reading')
}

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
