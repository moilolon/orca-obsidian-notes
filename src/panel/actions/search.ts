/**
 * The search and the vault's tags.
 *
 * @module
 */
import { read, set } from '../host'
import { plugin } from '../plugin'
import { foldedGroups, guarded, query, recent, results, resultsTruncated, tagOrder, vault, vaultTags } from '../state'
import { scrollToTop, showView } from './navigation'

/** The search that waits for the person to stop typing. */
let searchTimer: ReturnType<typeof setTimeout> | null = null
/** How long after the last key a search starts: each key would otherwise read the whole vault. */
const SEARCH_DELAY_MS = 250

export async function search(value: string): Promise<void> {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = null
  set(query, value)
  if (!value.trim()) return set(results, null)
  const answer = await plugin.request('notes.search', { vault: read(vault), query: value })
  // A slower answer to an older query does not replace a newer one.
  if (read(query) !== value) return
  set(foldedGroups, [])
  set(results, answer.results)
  set(resultsTruncated, answer.truncated)
}

/** Searches as the person types, once they pause. */
export function searchSoon(value: string): void {
  set(query, value)
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void guarded(() => search(value)), SEARCH_DELAY_MS)
}

/** Whether the tags are being asked for, so a render does not ask twice. */
let tagsAsked = false

/** Asks the worker for the vault's tags, once per vault and per change of it. */
export async function loadTags(): Promise<void> {
  if (read(vaultTags) !== null || tagsAsked) return
  tagsAsked = true
  try {
    set(vaultTags, (await plugin.request('notes.tags', { vault: read(vault) })).tags)
  } catch {
    // The search works without them.
    set(vaultTags, [])
  }
  tagsAsked = false
}

/** Shows the notes that have a tag, in the search view. */
export async function searchTag(tag: string): Promise<void> {
  scrollToTop()
  showView('search')
  await search(`#${tag}`)
}

/** Folds or unfolds one folder's group of results. */
export function toggleGroup(name: string, folded: boolean): void {
  set(foldedGroups, folded ? read(foldedGroups).filter((group) => group !== name) : [...read(foldedGroups), name])
}

/** Unfolds every group of results. */
export function expandGroups(): void {
  set(foldedGroups, [])
}

/** Folds the groups named. */
export function collapseGroups(names: string[]): void {
  set(foldedGroups, names)
}

/** How the tags are ordered; remembered. */
export function setTagOrder(order: 'used' | 'az'): void {
  set(tagOrder, order)
}

/** Forgets the notes read last. */
export function clearRecent(): void {
  set(recent, [])
}
