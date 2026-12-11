/**
 * Opening a note, and following what it links to.
 *
 * @module
 */
import { read, set } from '../host'
import { plugin } from '../plugin'
import { frontMatterBlock, frontMatterProperties } from '../../markdown/front-matter'
import { fileLinks, noteLinks } from '../../markdown/links'
import { onlyLineFeeds } from '../../markdown/task-note-edit'
import { taskNote } from '../../markdown/task-note'
import { folderCrumbs } from '../../markdown/sections'
import { noteSegments } from '../../markdown/segments'
import type { NoteLink, Task } from '../../markdown/types'
import type { NoteFile } from '../../protocol'
import { backlinks, expanded, lastNote, note, propertiesOpen, recent, steps, stepsAt, text, vault, view, type ResolvedLink, type View } from '../state'
import { loadImages } from './drawings'
import { NOTE_STEP, recordStep, scrollToTop } from './navigation'

const MAX_RECENT = 10

/** The note each link leads to; unknown (pressing resolves it then) when the worker cannot say. */
async function resolveLinks(links: NoteLink[]): Promise<ResolvedLink[]> {
  if (!links.length) return []
  try {
    const answer = await plugin.request('notes.resolve', { vault: read(vault), targets: links.map((link) => link.target) })
    return links.map((link, index) => ({ ...link, path: answer.paths[index] }))
  } catch {
    return links
  }
}

/** The vault file each file link names; unknown (pressing tries anyway) when the worker cannot say. */
async function resolveFiles(links: NoteLink[]): Promise<ResolvedLink[]> {
  if (!links.length) return []
  try {
    const answer = await plugin.request('notes.resolveFiles', { vault: read(vault), targets: links.map((link) => link.target) })
    return links.map((link, index) => ({ ...link, path: answer.paths[index] }))
  } catch {
    return links
  }
}

export async function openFile(link: ResolvedLink): Promise<void> {
  await plugin.request('notes.openFile', { vault: read(vault), path: link.path || link.target })
}

async function loadBacklinks(path: string): Promise<void> {
  set(backlinks, null)
  let found: NoteFile[] = []
  try {
    found = (await plugin.request('notes.backlinks', { vault: read(vault), path })).results
  } catch {
    // The backlinks are extra: the note reads the same without them.
  }
  const open = read(note)
  if (open && open.path === path) set(backlinks, found)
}

/**
 * Reads a note into the panel; `show` switches to it, otherwise the current view stays.
 * `record` adds it to the trail when it is shown; going back or forward, or reading the
 * same note again, leaves the trail as it is.
 */
export async function openNote(path: string, show: boolean = true, record: boolean = true): Promise<void> {
  const answer = await plugin.request('notes.read', { vault: read(vault), path })
  if (record && show) recordStep(NOTE_STEP + answer.path)
  if (show) set(recent, [answer.path, ...read(recent).filter((path) => path !== answer.path)].slice(0, MAX_RECENT))
  const changed = read(note)?.path !== answer.path
  const segments = noteSegments(answer.text, answer.path)
  const properties = frontMatterProperties(answer.text)
  // The files drawn where they are: on lines of their own, and as the values of a property.
  const onLines = [...segments.flatMap((segment) => (segment.kind === 'files' ? segment.items : [])), ...properties.flatMap((property) => property.files || [])]
  const [links, files, placed] = await Promise.all([resolveLinks(noteLinks(answer.text, answer.path)), resolveFiles(fileLinks(answer.text, answer.path)), resolveFiles(onLines)])
  // The notes a task note's projects link to, resolved after the text's links, so a missing one is drawn as a missing link is. Only a task note's, and a note already linked or named twice is listed once: any other note lists what it did.
  const seen = new Set(links.map((link) => link.target.toLowerCase()))
  const projects = (taskNote(properties) ? properties : [])
    .filter((property) => property.label.trim().toLowerCase() === 'projects')
    .flatMap((property) => (property.notes || []).flatMap((target) => (target && !seen.has(target.toLowerCase()) && seen.add(target.toLowerCase()) ? [{ label: target, target }] : [])))
  links.push(...(await resolveLinks(projects)))
  set(note, {
    path: answer.path,
    title: answer.title,
    segments,
    links,
    files,
    placed,
    properties,
    frontMatter: frontMatterBlock(answer.text),
    onlyLf: onlyLineFeeds(answer.text)
  })
  set(lastNote, answer.path)
  // The tree is open down to the note read, so it is in sight there.
  const folders = folderCrumbs(answer.path).map((crumb) => crumb.path)
  if (folders.some((folder) => !read(expanded).includes(folder))) set(expanded, [...new Set([...read(expanded), ...folders])])
  // A note shown from another view, or another note, is read from its start, not where the last one was left.
  if (show && (changed || read(view) !== 'reading')) scrollToTop()
  if (show) set(view, 'reading')
  if (changed || show) void loadBacklinks(answer.path)
  void loadImages(segments)
}

/** Shows the step before (-1) or after (1) the one shown in the trail; a note gone since is skipped over. */
export async function walkTrail(direction: -1 | 1): Promise<void> {
  for (let at = read(stepsAt) + direction; at >= 0 && at < read(steps).length; at += direction) {
    const step = read(steps)[at]
    try {
      if (step.startsWith(NOTE_STEP)) await openNote(step.slice(NOTE_STEP.length), true, false)
      else {
        if (read(view) !== step) scrollToTop()
        set(view, step as View)
      }
      set(stepsAt, at)
      return
    } catch {
      // Moved or deleted since it was read: on to the next.
    }
  }
}

export async function followLink(link: ResolvedLink): Promise<void> {
  const path = link.path === undefined ? (await plugin.request('notes.resolve', { vault: read(vault), targets: [link.target] })).paths[0] : link.path
  if (!path) throw new Error(text('noLinkedNote', { target: link.target }))
  await openNote(path)
}

/** Whether a write (a tick, or completing a task note) is in flight. */
let ticking = false

/**
 * Ticks or unticks a task: the worker rewrites its line in the file, and the note is read again,
 * whether it wrote or refused, so the panel shows the file. The panel keeps no text of the note:
 * it sends the task's `raw` line, which the worker compares with the file's.
 */
export async function tickTask(task: Task, done: boolean): Promise<void> {
  const open = read(note)
  // A press while a write is in flight is ignored: the box it was on is about to be drawn again.
  if (ticking || !open || task.line === undefined || task.raw === undefined) return
  ticking = true
  let failure: unknown
  try {
    await plugin.request('notes.tick', { vault: read(vault), path: open.path, line: task.line, raw: task.raw, done })
  } catch (error) {
    failure = error
  }
  try {
    // Only if the note shown is still this one: one opened meanwhile is not replaced.
    if (read(note)?.path === open.path) await openNote(open.path, false, false)
  } catch (error) {
    failure = failure ?? error
  } finally {
    ticking = false
  }
  if (failure) throw failure
}

/**
 * Completes (`done`) or reopens the open task note: the worker rewrites its front matter lines, and
 * the note is read again, whether it wrote or refused. It sends the front matter block the panel was
 * shown, which the worker compares with the file's.
 */
export async function completeTaskNote(done: boolean): Promise<void> {
  const open = read(note)
  if (ticking || !open) return
  ticking = true
  let failure: unknown
  try {
    await plugin.request('notes.completeTask', { vault: read(vault), path: open.path, frontMatter: open.frontMatter, done })
  } catch (error) {
    failure = error
  }
  try {
    if (read(note)?.path === open.path) await openNote(open.path, false, false)
  } catch (error) {
    failure = failure ?? error
  } finally {
    ticking = false
  }
  if (failure) throw failure
}

export async function openInObsidian(path: string): Promise<void> {
  await plugin.request('notes.openInObsidian', { vault: read(vault), path })
}

/** Folds or unfolds the open note's properties; remembered from one note to the next. */
export function togglePropertiesOpen(): void {
  set(propertiesOpen, !read(propertiesOpen))
}
