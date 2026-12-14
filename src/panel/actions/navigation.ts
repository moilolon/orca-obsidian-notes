/**
 * Which view is shown, and the trail of where the person has been.
 *
 * @module
 */
import { read, set } from '../host'
import { plugin } from '../plugin'
import { expanded, note, steps, stepsAt, toTop, view, type View } from '../state'

/** The trail keeps this many steps: the oldest go first. */
const MAX_STEPS = 50
export const NOTE_STEP = 'note:'

/** Adds a step to the trail, dropping what was ahead, as a browser does on a new page; the step shown again adds nothing. */
export function recordStep(step: string): void {
  if (read(steps)[read(stepsAt)] === step) return
  const next = [...read(steps).slice(0, read(stepsAt) + 1), step].slice(-MAX_STEPS)
  set(steps, next)
  set(stepsAt, next.length - 1)
}

/** Draws the box the views scroll in again, at its top: what is shown next is read from its start. */
export function scrollToTop(): void {
  set(toTop, read(toTop) + 1)
}

/** Shows a view, and adds it to the trail: the open note when it is the reading view. */
export function showView(next: View): void {
  if (read(view) !== next) scrollToTop()
  set(view, next)
  const open = read(note)
  if (next !== 'reading') recordStep(next)
  else if (open) recordStep(NOTE_STEP + open.path)
}

export function toggleView(next: View): void {
  showView(read(view) === next && read(note) ? 'reading' : next)
}

/** Shows the notes tree opened down to a folder (`''`, the vault itself, leaves it as it was). */
export function showInTree(path: string): void {
  const parts = path ? path.split('/') : []
  const ancestors = parts.map((_part, index) => parts.slice(0, index + 1).join('/'))
  set(expanded, [...new Set([...read(expanded), ...ancestors])])
  showView('notes')
}

/**
 * The "Search notes" command arrived (the worker's post, or its flag when the panel opened for
 * it): shows the search view and clears the worker's flag, so a panel opened later does not jump.
 */
export async function searchFromCommand(): Promise<void> {
  showView('search')
  try {
    // The post reached this panel, so the flag is done with.
    await plugin.request('notes.searchPending')
  } catch {
    // The worker is gone: nothing was left to clear.
  }
}

/** A panel that mounts asks whether the command opened it: if so, it shows the search view. */
export async function searchIfCommanded(): Promise<void> {
  try {
    const { pending } = await plugin.request('notes.searchPending')
    if (pending) showView('search')
  } catch {
    // No worker answer: the panel starts as it always does.
  }
}
