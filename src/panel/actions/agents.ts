/**
 * Sending the open note to an agent: the targets, the pick and the confirming press.
 *
 * Picking a target sends nothing: only `confirmSend`, the press that confirms, asks the worker.
 *
 * @module
 */
import { plugin, read, set } from 'orca'
import type { RunningAgent, SendTarget } from '../../protocol'
import { agentTargets, note, sendDone, sendFor, sendKey, sendKind, sendPick, sendWorkspace, sending, text, vault } from '../state'

/** Asks the worker what the open note can be sent to, for the note `path`; ignored if the send moved on meanwhile. */
async function loadTargets(path: string): Promise<void> {
  const found = await plugin.request('agents.targets', { vault: read(vault), path })
  if (read(sendFor) !== sendKey(path)) return
  set(agentTargets, found)
  if (read(sendWorkspace) === null || !found.workspaces.some((w) => w.id === read(sendWorkspace))) set(sendWorkspace, found.focused)
}

export function closeSend(): void {
  set(sendFor, '')
  set(sendPick, null)
  set(sendDone, '')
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

/** Picks a target: it is then shown for confirmation, and nothing is sent. */
export function pickTarget(target: SendTarget): void {
  set(sendPick, target)
}

export function cancelPick(): void {
  set(sendPick, null)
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

/** A workspace of this machine by its id, as named in the list. */
export function workspaceName(id: string): string {
  return read(agentTargets)?.workspaces.find((w) => w.id === id)?.name ?? id
}

/** The running agent a terminal belongs to, in the list. */
export function runningAgent(terminalId: string): RunningAgent | undefined {
  return read(agentTargets)?.running.find((agent) => agent.terminalId === terminalId)
}

/**
 * The confirming press: the only call that asks the worker to send. The worker asks Orca again
 * whether a running agent is still a target, and refuses if it is not; then the list is read again.
 */
export async function confirmSend(): Promise<void> {
  const open = read(note)
  const target = read(sendPick)
  if (!open || !target || read(sending) || read(sendFor) !== sendKey(open.path)) return
  const agent = target.kind === 'running' ? runningAgent(target.terminalId)?.agent : target.agent
  const where = workspaceName(target.workspaceId)
  set(sending, true)
  try {
    const answer = await plugin.request('agents.send', { vault: read(vault), path: open.path, target })
    set(sendPick, null)
    const name = agent || text('sendAnAgent')
    set(sendDone, target.kind === 'running' ? text('sentRunning', { agent: name, workspace: where }) : text(answer.whole ? 'sentNew' : 'sentNewPath', { agent: name, workspace: where }))
  } catch (error) {
    // What was on offer may have changed: nothing stays picked, and the list is read again.
    set(sendPick, null)
    if (read(sendFor) === sendKey(open.path)) await loadTargets(open.path).catch(() => undefined)
    throw error
  } finally {
    set(sending, false)
  }
}
