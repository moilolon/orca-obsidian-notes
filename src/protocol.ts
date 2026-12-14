/**
 * The contract between the panel and the worker, declared once.
 *
 * src/panel/ and src/worker/worker.ts both read it.
 *
 * @module
 */
import type { PluginPanelEvents, PluginRequestArgs, PluginRequestOutput, PluginRequests } from 'orca'

/**
 * One row of the vault's tree, as the worker lists it and the panel draws it. The shape is Orca's
 * `Tree` item, written here so the state and the actions, which import nothing of Orca, can name it.
 */
export type TreeItem = {
  key: string
  label: string
  description?: string
  icon?: string
  disabled?: boolean
  /** Children exist but are not loaded: expanding calls for them. */
  hasChildren?: boolean
  children?: readonly TreeItem[]
}

/** The names of the requests the panel can make of the worker, and what each takes and answers. */
export type RequestName = keyof PluginRequests
export type RequestArgs<K extends RequestName> = PluginRequestArgs<K>
export type RequestOutput<K extends RequestName> = PluginRequestOutput<K>
/** What the worker posts to an open panel, by event. */
export type PanelEvents = PluginPanelEvents

export type NoteFile = {
  path: string
  name: string
  /** For a search hit found in the text: the words around the match, on one line. */
  snippet?: string
}

export type NoteContent = {
  /** Vault-relative path with forward slashes, `.md` included. */
  path: string
  /** File name without `.md`. */
  title: string
  /** The raw Markdown, front matter included: the panel decides what to show. */
  text: string
}

/** A workspace of this machine, as Orca names it. */
export type AgentWorkspace = { id: string; name: string }

/** An agent running in a terminal of this machine that waits, is done or works: one line can be typed into its terminal. */
export type RunningAgent = {
  terminalId: string
  workspaceId: string
  /** The workspace's name, to name it in the confirmation. */
  workspace: string
  agent: string | null
  title: string | null
  state: 'waiting' | 'done' | 'working'
}

/** What a note can be sent to, on this machine only. */
export type AgentTargets = {
  workspaces: AgentWorkspace[]
  /** The workspace focused in Orca, only when `workspaces` holds it; otherwise null and the person picks one. */
  focused: string | null
  /** The kinds of agent a new one can be: those whose program is on the worker's PATH and those the list shows running (`claude` and those running when `claude` is not found there). */
  kinds: string[]
  running: RunningAgent[]
  /** The note's path holds a character a shell acts on, a control character or an invisible one, so no running agent is offered. */
  shellPath: boolean
  /** This Orca's host API is older than 1.10: `agents.list` cannot be asked per workspace, so no running agent is offered. */
  oldHost: boolean
}

/** One target of the list: a new agent of a kind in a workspace, or a running agent's terminal. */
export type SendTarget = { kind: 'new'; agent: string; workspaceId: string } | { kind: 'running'; terminalId: string; workspaceId: string }

declare module 'orca' {
  interface PluginRequests {
    /** The vault folders the person added, in the order they were added. */
    'vaults.list': { output: { vaults: string[] } }
    /** Adds an existing folder as a vault; refuses a path that is not a folder. */
    'vaults.add': { input: { path: string }; output: { vaults: string[]; added: string } }
    /** Opens the system folder dialog and adds the chosen folder; `added` is null on cancel. */
    'vaults.pick': { output: { vaults: string[]; added: string | null } }
    /** Removes a vault from the list. Never touches its files. */
    'vaults.remove': { input: { path: string }; output: { vaults: string[] } }
    /**
     * Every folder and `.md` note of a vault, folders first, up to `limit` entries. `refresh`
     * reads the disk again instead of the worker's copy.
     */
    'notes.tree': { input: { vault: string; refresh?: boolean }; output: { items: TreeItem[]; truncated: boolean; limit: number } }
    /** One note's Markdown. */
    'notes.read': { input: { vault: string; path: string }; output: NoteContent }
    /**
     * Notes whose name or text contains the query, case-insensitive; `#tag` finds the notes
     * with that tag in their `tags` property. `truncated` past the limit.
     */
    'notes.search': { input: { vault: string; query: string }; output: { results: NoteFile[]; truncated: boolean } }
    /** Every tag of the vault's notes and how many notes have it, the most used first. */
    'notes.tags': { input: { vault: string }; output: { tags: { tag: string; count: number }[] } }
    /** The note each link target points to (a `[[wikilink]]` target or a vault path), or null. */
    'notes.resolve': { input: { vault: string; targets: string[] }; output: { paths: (string | null)[] } }
    /** The notes that link to this one. */
    'notes.backlinks': { input: { vault: string; path: string }; output: { results: NoteFile[] } }
    /**
     * An image of the vault under the name Orca gave it (`orca-image:<sha256>`), for Orca's
     * `Image` and `Markdown`. `src` is null when there is no such image or Orca does not take
     * it: not a static PNG, JPEG or WebP, over 8 MiB, or over 4096 pixels a side.
     */
    'notes.image': { input: { vault: string; target: string }; output: { src: string | null } }
    /**
     * A Mermaid flowchart drawn as a PNG, in the colors of Orca's scheme; `src` is its name in
     * Orca, as for every drawing below, or null for another kind of diagram, or with no system
     * font to draw with. `width` is its size in CSS pixels.
     */
    'notes.diagram': { input: { code: string; scheme: 'light' | 'dark' }; output: { src: string | null; width: number } }
    /**
     * README badges in a row, drawn as a PNG from their addresses: nothing is downloaded.
     * `centre` centres each row; `src` is null with no system font.
     */
    'notes.badges': { input: { items: { alt: string; url: string }[]; centre?: boolean }; output: { src: string | null; width: number } }
    /**
     * The line under a section heading in each color (`#rrggbb`), drawn as a PNG: the panel
     * gives every section its own color, which Orca's tones cannot.
     */
    'notes.rules': { input: { colors: string[] }; output: { srcs: (string | null)[] } }
    /**
     * One pixel of each color (`#rrggbb`), drawn as a PNG: the panel stretches it into the
     * line under a subsection heading, in its section's color.
     */
    'notes.swatches': { input: { colors: string[] }; output: { srcs: (string | null)[] } }
    /** The vault file other than a note each target names (a `[[file]]` target or a vault path), or null. */
    'notes.resolveFiles': { input: { vault: string; targets: string[] }; output: { paths: (string | null)[] } }
    /** Opens a vault file other than a note in the system's app for it; a file that could run code is refused. */
    'notes.openFile': { input: { vault: string; path: string }; output: { opened: boolean } }
    /**
     * Ticks (`done`) or unticks the task on line `line` (from 1) of a note: the one write the
     * worker makes to a vault. `raw` is the line as the panel read it; the worker writes only when
     * the file still has that line, and answers an error code, writing nothing, when it does not.
     * It changes the mark and the `✅` day of that line and nothing else of the note.
     */
    'notes.tick': { input: { vault: string; path: string; line: number; raw: string; done: boolean }; output: { done: boolean } }
    /**
     * Completes (`done` true) or undoes (`done` false) a task note that does not recur: it changes up
     * to three lines of the front matter (`status`, `dateModified` when the note has it, `completedDate`)
     * and nothing else. `frontMatter` is the whole block the panel was shown, as the file has it, or
     * null when the note has none; the worker writes only when the file still starts with it, and
     * answers an error code, writing nothing, for each shape it refuses.
     */
    'notes.completeTask': { input: { vault: string; path: string; frontMatter: string | null; done: boolean }; output: { done: boolean } }
    /**
     * The agents of this machine the note can be sent to. It sends nothing and reads no text of
     * the note: it checks the note is one of the vault's and has its full path.
     */
    'agents.targets': { input: { vault: string; path: string }; output: AgentTargets }
    /**
     * Sends the note to a target of `agents.targets`, never a text: the worker reads the note
     * itself. A new agent gets the opening lines, the path and the note's text as its prompt (over
     * 4,096 characters, the lines and the path only: `whole` is false); a running agent, asked
     * again first, gets one line with the path typed into its terminal and sent.
     */
    'agents.send': { input: { vault: string; path: string; target: SendTarget }; output: { terminalId: string; whole: boolean } }
    /** Opens the note in Obsidian through an `obsidian://` URL. */
    'notes.openInObsidian': { input: { vault: string; path: string }; output: { opened: boolean } }
    /**
     * Whether the "Search notes" command arrived while no panel heard it (the command had to open
     * the panel). The panel asks once it has mounted; the answer clears the flag, so a panel
     * opened later does not jump to the search.
     */
    'notes.searchPending': { output: { pending: boolean } }
  }
  interface PluginPanelEvents {
    /** The "Search notes" command arrived: an open panel shows its search view. */
    'notes.searchCommand': Record<string, never>
    /** Something in the vault changed on disk; `vault` is spelled as the vault list stores it. */
    'notes.changed': { vault: string }
    /** A new agent started but the note never reached it: it did not show as ready in time, or the line failed. */
    'agents.noteNotSent': { vault: string; path: string }
  }
}
