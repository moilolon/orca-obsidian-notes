/**
 * The rules of the search view: results grouped by folder, the notes read last, and the tags to pick from.
 *
 * @module
 */
import type { NoteFile } from '../../protocol'
import { folderName } from '../state'

/** The folder a note sits in, for a search hit; the vault's name for a note at its root. */
export function folderOf(path: string, vault: string): string {
  return path.split('/').slice(0, -1).join(' / ') || folderName(vault)
}

/** The search hits by the folder they sit in, folders in the order their first hit came. */
export function byFolder(hits: readonly NoteFile[], vault: string): { folder: string; hits: NoteFile[] }[] {
  const groups = new Map<string, NoteFile[]>()
  for (const hit of hits) {
    const folder = folderOf(hit.path, vault)
    groups.set(folder, [...(groups.get(folder) || []), hit])
  }
  return [...groups].map(([folder, list]) => ({ folder, hits: list }))
}

/** The notes read last, the open one left out: where a search often starts. */
export function recentNotes(recent: readonly string[], open: string | undefined): string[] {
  return recent.filter((path) => path !== open).slice(0, 5)
}

export type TagCount = { tag: string; count: number }

/**
 * The vault's tags to pick from, so one can be found among many: as the person types, only those
 * that hold what is typed, with or without its `#`. `initials` has them from A to Z, a row per
 * initial (in `locale`'s capitals).
 */
export function pickableTags(tags: readonly TagCount[], typed: string, locale: string): { matching: TagCount[]; initials: Map<string, TagCount[]> } {
  const wanted = typed.trim().toLowerCase().replace(/^#/, '')
  const matching = wanted ? tags.filter(({ tag }) => tag.includes(wanted)) : [...tags]
  const initials = new Map<string, TagCount[]>()
  for (const item of [...matching].sort((a, b) => a.tag.localeCompare(b.tag))) {
    const initial = (item.tag[0] || '').toLocaleUpperCase(locale)
    initials.set(initial, [...(initials.get(initial) || []), item])
  }
  return { matching, initials }
}
