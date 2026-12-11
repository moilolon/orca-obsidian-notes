/**
 * The vault list, the vault in use and its tree.
 *
 * @module
 */
import { read, set } from '../host'
import { plugin } from '../plugin'
import { backlinks, expanded, imageSources, lastNote, newVault, note, recent, results, sectionLines, steps, stepsAt, tree, treeLimit, truncated, vault, vaults, vaultTags, view, type OpenNote } from '../state'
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
  // An image may have changed too: its copy gets a new name, so ask again.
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
