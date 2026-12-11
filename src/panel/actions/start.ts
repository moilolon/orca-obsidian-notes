/**
 * The panel's start: the vault list and its retries, the note open last time, and the worker's
 * posts, which both kinds of panel call once it is mounted.
 *
 * @module
 */
import { bindPanelEnd, panelEnd, read, set, whenStored, type Disposable } from '../host'
import { plugin } from '../plugin'
import { errorText, guarded, lastNote, noteNotSent, problem, vault, vaults, vaultsLoaded, view } from '../state'
import { searchFromCommand, searchIfCommanded, recordStep } from './navigation'
import { openNote } from './note'
import { followDisk, loadTree } from './vaults'

/**
 * The worker stops when idle and starts again on the next request, which can fail while the
 * computer wakes up: the vault list is asked again after these waits, the last one from then on.
 * Past them the error shows, and the panel keeps trying until the worker answers.
 */
const LIST_RETRY_DELAYS_MS = [500, 2000, 5000]

/** Ends the wait before the next try at the vault list: the retry button. */
let tryNow: (() => void) | null = null

function waitBeforeRetry(ms: number): Promise<void> {
  return new Promise((done) => {
    const timer = setTimeout(done, ms)
    tryNow = () => {
      clearTimeout(timer)
      done()
    }
  })
}

/**
 * The vault list, asked again until the worker answers, so a worker starting up is never "no
 * vaults". Null when the panel closed first.
 */
async function listVaults(): Promise<string[] | null> {
  for (let attempt = 0; !panelEnd()?.aborted; attempt++) {
    try {
      const { vaults: list } = await plugin.request('vaults.list')
      set(problem, '')
      return list
    } catch (error) {
      if (attempt >= LIST_RETRY_DELAYS_MS.length) set(problem, errorText(error))
      await waitBeforeRetry(LIST_RETRY_DELAYS_MS[Math.min(attempt, LIST_RETRY_DELAYS_MS.length - 1)])
      tryNow = null
    }
  }
  return null
}

/**
 * What the panel remembers, settled first, then the vault list, the tree and the note open last time. Until the list arrives the panel shows
 * no vault page: while it cannot be read, the error and a button to try again at once.
 */
async function start(): Promise<void> {
  // What the panel remembers is read from the storage first: until then the atoms hold their defaults.
  await whenStored()
  const list = await listVaults()
  if (!list) return
  set(vaults, list)
  set(vaultsLoaded, true)
  if (!list.length) return set(view, 'vaults')
  if (!list.includes(read(vault))) set(vault, list[0])
  await loadTree()
  if (!read(lastNote)) return recordStep('notes')
  try {
    await openNote(read(lastNote))
  } catch {
    // Moved or deleted since: start from the tree, with no error for a note nobody asked for.
    set(lastNote, '')
    recordStep('notes')
  }
}

/**
 * Starts a panel that has just mounted, with `signal` aborting when it closes: reads the vault
 * list, the tree and the note open last time, and from then on follows the worker's word that the
 * vault changed on disk. Returns what the kind of panel disposes when the panel closes.
 */
export function startPanel(signal: AbortSignal): Disposable[] {
  bindPanelEnd(signal)
  signal.addEventListener('abort', () => tryNow?.())
  // The start ends by opening the last note, which would undo a search shown meanwhile: the
  // command is heard after it, whether it came as a post or as the flag asked on mount.
  const started = guarded(start).then(searchIfCommanded)
  return [
    plugin.on('notes.changed', ({ vault: changed }) => {
      if (changed === read(vault)) void guarded(followDisk)
    }),
    // The command "Obsidian: Search notes" reached an open panel.
    plugin.on('notes.searchCommand', () => void started.then(searchFromCommand)),
    // A new agent started and the worker could not give it the note.
    plugin.on('agents.noteNotSent', ({ vault: from, path }) => set(noteNotSent, `${from}\n${path}`))
  ]
}

/** Tries the vault list again at once: the retry button. */
export function retryNow(): void {
  tryNow?.()
}
