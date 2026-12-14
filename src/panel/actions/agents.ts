/**
 * Sending the open note to an agent: the targets and the press that sends.
 *
 * Picking a kind or a workspace sends nothing: only `sendTo`, from a press on a running agent's
 * row or on the new agent's button, asks the worker.
 *
 * @module
 */
import { read, set } from '../host'
import { plugin } from '../plugin'
import type { SendTarget } from '../../protocol'
import { agentTargets, errorText, note, noteNotSent, sendError, sendFor, sendKey, sendKind, sendWorkspace, sending, vault } from '../state'

/** Asks the worker what the open note can be sent to, for the note `path`; ignored if the send moved on meanwhile. */
async function loadTargets(path: string): Promise<void> {
  const found = await plugin.request('agents.targets', { vault: read(vault), path })
  if (read(sendFor) !== sendKey(path)) return
  set(agentTargets, found)
  if (read(sendWorkspace) === null || !found.workspaces.some((w) => w.id === read(sendWorkspace))) set(sendWorkspace, found.focused)
}

export function closeSend(): void {
  set(sendFor, '')
  set(sendError, '')
  set(agentTargets, null)
  set(sendWorkspace, null)
}

/** Opens the send for the open note, or closes it when it is open. Nothing is sent. */
export async function toggleSend(): Promise<void> {
  const open = read(note)
  if (!open) return
  if (read(sendFor) === sendKey(open.path)) return closeSend()
  closeSend()
  set(sendFor, sendKey(open.path))
  try {
    await loadTargets(open.path)
  } catch (error) {
    if (read(sendFor) === sendKey(open.path)) closeSend()
    throw error
  }
}

export function chooseWorkspace(id: string): void {
  set(sendWorkspace, id)
}

/** Remembers the kind picked for a new agent; nothing is sent. */
export function chooseKind(kind: string): void {
  set(sendKind, kind)
}

/** The kind the selector shows: the one last picked if the list still offers it, else the first offered. */
export function shownKind(kinds: readonly string[]): string | null {
  return kinds.includes(read(sendKind)) ? read(sendKind) : (kinds[0] ?? null)
}

/**
 * The press that sends, the only call that asks the worker to: a running agent's row or the new
 * agent's button. A send that went well closes the menu and shows nothing; one that failed keeps it
 * open with the error and reads the list again, since what was on offer may have changed. While a
 * send is under way another press does nothing.
 */
export async function sendTo(target: SendTarget): Promise<void> {
  const open = read(note)
  if (!open || read(sending) || read(sendFor) !== sendKey(open.path)) return
  set(sending, true)
  set(sendError, '')
  // The error of a new agent that never got this note stays until dismissed or a send for this same note.
  if (read(noteNotSent) === sendKey(open.path)) set(noteNotSent, '')
  try {
    await plugin.request('agents.send', { vault: read(vault), path: open.path, target })
    if (read(sendFor) === sendKey(open.path)) closeSend()
  } catch (error) {
    if (read(sendFor) === sendKey(open.path)) {
      set(sendError, errorText(error))
      await loadTargets(open.path).catch(() => undefined)
    }
  } finally {
    set(sending, false)
  }
}

/** Dismisses the note that a new agent started without. */
export function dismissNoteNotSent(): void {
  set(noteNotSent, '')
}
