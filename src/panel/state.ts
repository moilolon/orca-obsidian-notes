/**
 * What the panel knows: its atoms and the few helpers every module of the panel uses.
 *
 * The atoms kept from one session to the next are here too. It asks the worker nothing:
 * src/panel/actions/ does.
 *
 * @module
 */
import { localDay } from '../markdown/task-fields'
import type { NoteLink, Property, Segment } from '../markdown/types'
import type { AgentTargets, NoteFile, TreeItem } from '../protocol'
import { atom, derived, env, read, set } from './host'
import { format, messagesFor, WORKER_ERRORS, type MessageKey } from './i18n'

export type View = 'notes' | 'search' | 'vaults' | 'reading'
/** A link of the open note: `path` is the note it leads to, null when there is none, undefined when unknown. */
export type ResolvedLink = NoteLink & { path?: string | null }
/** `files`: the files the text mentions, listed below it; `placed`: those on lines of their own, drawn where they are. */
export type OpenNote = {
  path: string
  title: string
  segments: Segment[]
  links: ResolvedLink[]
  files: ResolvedLink[]
  placed: ResolvedLink[]
  properties: Property[]
  /** The front matter's lines exactly as the file has them, or null when the note has none: what completing a task note sends back, so the worker refuses when the file no longer starts with it. */
  frontMatter: string | null
  /** The whole note has no line end but a line feed (`onlyLineFeeds`): a note with another is not completed here. */
  onlyLf: boolean
}

export const vaults = atom<string[]>([])
/** False until the worker has answered with the vault list: until then, no "add a vault". */
export const vaultsLoaded = atom(false)
export const vault = atom('vault', '', { persist: 'storage' })
export const lastNote = atom('lastNote', '', { persist: 'storage' })
/**
 * Where the person has been in the panel, oldest first, and which step is shown: back and
 * forward walk it, as in a browser. A step is a view (`notes`, `search`, `vaults`) or a note
 * (`note:` and its path).
 */
export const steps = atom('steps', [] as string[], { persist: 'storage' })
export const stepsAt = atom('stepsAt', -1, { persist: 'storage' })

/** The notes read last, newest first and each once: the search view lists them, and the person can clear them. Apart from the trail, so clearing them leaves back and forward as they were. */
export const recent = atom('recent', [] as string[], { persist: 'storage' })

export const view = atom<View>('notes')
export const tree = atom<TreeItem[] | null>(null)
export const truncated = atom(false)
/** How many entries the worker lists at most, as it answered with the tree. */
export const treeLimit = atom(0)
/**
 * The folders that could not open at the person's last press (one folder, or those Expand all left
 * closed), with the filter and the open folders as they were then. The note above the tree says
 * why only while those are unchanged and one of the folders still cannot open, so nothing has to
 * clear it (not persisted).
 */
export const treeRefused = atom<{ keys: string[]; filter: string; open: string[] } | null>(null)
export const expanded = atom('expanded', [] as string[], { persist: 'storage' })
export const note = atom<OpenNote | null>(null)
/** The folds the person pressed in the open note, by its key in `layoutOf` (kind, title and a count): true is open. One not here is as the note has it; another note set clears them, the same note read again keeps them (not persisted). */
export const folds = atom<Record<string, boolean>>({})
/**
 * The panel's local day (`YYYY-MM-DD`), worked out again each time a note is read, since the open
 * note is set then: the drawer of tasks marks the ones due by it. The reader never reads the clock.
 */
export const today = derived(() => {
  read(note)
  return localDay(new Date())
})
export const query = atom('')
/** What the notes tree is narrowed to, by name. */
export const treeFilter = atom('')
export const results = atom<NoteFile[] | null>(null)
export const resultsTruncated = atom(false)
/** While the tree is filtered, the folders the person folded: the rest, on the way to a match, are open. Emptied when the filter changes. */
export const filterFolded = atom<string[]>([])
/** The folders of the search results the person folded. Emptied by a new search. */
export const foldedGroups = atom<string[]>([])
/** How the search view orders the tags: the most used first, or from A to Z. Remembered. */
export const tagOrder = atom('tagOrder', 'used' as 'used' | 'az', { persist: 'storage' })
/** The vault's tags and how many notes have each; null until asked for, and again when the vault changes. */
export const vaultTags = atom<{ tag: string; count: number }[] | null>(null)
/** The notes linking to the open one; null while they are being looked for. */
export const backlinks = atom<NoteFile[] | null>(null)
/** Each image target of the vault by the name Orca gave it (`orca-image:`), or null when it cannot be shown. */
export const imageSources = atom<Record<string, string | null>>({})
/** A drawing the worker made (a diagram, a row of badges): its PNG's name in Orca and its width in CSS pixels. */
export type Drawing = { src: string; width: number }
/** Each Mermaid diagram, by its colors and code, as the name of its PNG in Orca, or null when it cannot be drawn. */
export const diagramSources = atom<Record<string, Drawing | null>>({})
/** Each row of README badges, by their addresses and alignment, as the name of its PNG in Orca, or null when it cannot be drawn. */
export const badgeSources = atom<Record<string, Drawing | null>>({})
/** The line under a section heading, by its color, as the name of its PNG in Orca, or null when it cannot be drawn. */
export const ruleSources = atom<Record<string, string | null>>({})
/** One pixel of each section color, as the name of its PNG in Orca, or null when it cannot be drawn: stretched into the line under a subsection. */
export const swatchSources = atom<Record<string, string | null>>({})
/** Whether a section's heading carries the line in its section's color. On unless the person turns it off; remembered. */
export const sectionLines = atom('sectionLines', true, { persist: 'storage' })
/** Whether the open note's properties are unfolded; remembered from one note to the next. */
export const propertiesOpen = atom('propertiesOpen', false, { persist: 'storage' })
/**
 * Counts the times the box below the head must be drawn again, at its top: "back to top", a view
 * switched to, a note opened from another view or note, a vault switched to, a tag searched. The
 * views scroll in a box keyed by it: Orca gives a panel no way to scroll, so a new key does it.
 */
export const toTop = atom(0)
/**
 * Sending the open note to an agent (not persisted). `sendFor` is the note (`sendKey`: vault and path) the send was opened
 * for, '' when closed: the panel shows it only while that note is the one open. `agentTargets`
 * is what the worker listed, null while it looks. A press on a running agent or on the new agent's
 * button sends at once; `sending` is true meanwhile and another press does nothing.
 * `sendWorkspace` is the workspace a new agent starts in, null until chosen when Orca's focused
 * one is not on this machine. `sendError` words why a send failed: the menu stays open with it.
 * A send that went well closes the menu and says nothing.
 */
export const sendFor = atom('')
/** What `sendFor` holds for a note: its vault and its path, so a note of another vault with the same path is another note. */
export function sendKey(path: string): string {
  return `${read(vault)}\n${path}`
}
export const agentTargets = atom<AgentTargets | null>(null)
export const sendWorkspace = atom<string | null>(null)
/** The kind of agent last picked for a new one, remembered; used when the list still offers it. */
export const sendKind = atom('sendKind', '', { persist: 'storage' })
export const sending = atom(false)
export const sendError = atom('')
/** The note (`vault` and path, as `sendKey` spells it) a new agent started without: its header says so until dismissed or a send is pressed again. */
export const noteNotSent = atom('')
export const newVault = atom('')
export const problem = atom('')

/** The texts in Orca's language; reading it while rendering follows a language change. */
export function text(key: MessageKey, values?: Record<string, string | number>): string {
  return format(messagesFor(env.locale)[key], values)
}

export function folderName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() || path
}

/** A worker error by its code, in the person's language; anything else as it came. */
export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  const key = WORKER_ERRORS[message]
  return key ? text(key) : message
}

export async function guarded(action: () => Promise<void>): Promise<void> {
  set(problem, '')
  try {
    await action()
  } catch (error) {
    set(problem, errorText(error))
  }
}
