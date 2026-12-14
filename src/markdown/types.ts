/**
 * What a note is read into: the segments the panel draws, and the pieces they are made of.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */

export type CalloutTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

export type HeadingLevel = 1 | 2 | 3 | 4

/** How an HTML block (`<div align="center">`) lines up what it holds; left when unset. */
export type Align = 'center' | 'right'

/**
 * An Obsidian callout. `fold` is there when the title says it folds: `closed` for `[!note]-`, `open` for
 * `[!note]+` (starts open, and can be closed); a callout with neither has none and is never folded.
 * `nested` holds the callouts inside it, each with the text that follows it in
 * the body (the text before the first is `text`): a callout with none is as it ever was.
 */
export type CalloutSegment = {
  kind: 'callout'
  tone: CalloutTone
  title: string
  text: string
  fold?: 'closed' | 'open'
  nested?: { callout: CalloutSegment; text: string }[]
}

export type Segment =
  /** `images`: the vault images it shows, which the panel points at the names Orca gave them. */
  | { kind: 'markdown'; text: string; images?: InlineImage[]; align?: Align }
  /**
   * `text` is the heading without its marks: what a heading with no `runs` draws, and the note's title when it is the `#` one that opens the note. A section's color comes from its place among the note's `##` headings (`sections.ts`), not from the text. `runs`: set on a
   * `##` or deeper heading whose text has marks, a link or an image, which the panel draws as pieces of a Heading
   * so the links can be pressed; a `#` one has none, and is `markdown`. `icon`: a vault image before the text,
   * as READMEs open (`# <img src="icon.png"> Name`).
   */
  | { kind: 'heading'; level: HeadingLevel; text: string; markdown: string; runs?: Inline[]; icon?: string; align?: Align }
  | CalloutSegment
  /**
   * A `<details>` block: `title` is its summary as plain text (empty when it has none: the panel says
   * "Details"), `open` whether it has the `open` attribute, `segments` what it folds, read like the rest of a note.
   */
  | { kind: 'fold'; title: string; open: boolean; segments: Segment[] }
  /** An image on a line of its own: `target` is a file name or a vault path, for the worker. */
  | { kind: 'image'; target: string; alt: string; width?: number; align?: Align }
  /** Links to files on lines of their own, which the panel draws as rows that open them. */
  | { kind: 'files'; items: NoteLink[] }
  /**
   * A paragraph that links to notes or files, as runs the panel draws itself: Orca's Markdown
   * opens web addresses only, so a link to a note in it would be text that does nothing.
   */
  | { kind: 'rich'; runs: Inline[] }
  /** A list with such links in it, each item as runs; `marker` is its bullet or its number. */
  | { kind: 'list'; items: ListLine[] }
  /** README badges on lines of their own, web images the worker draws from their addresses. */
  | { kind: 'badges'; items: BadgeImage[]; align?: Align }
  /** A ```mermaid block: `code` for the worker to draw, `markdown` the block as written, shown when it cannot. */
  | { kind: 'diagram'; code: string; markdown: string }
  /** Task lines in a row, which the panel draws itself: Orca's Markdown adds a bullet to each. */
  | { kind: 'tasks'; items: Task[] }

/** Obsidian's task statuses: `[ ]`, `[x]`, `[-]` and `[/]`; any other mark is still to do. */
export type TaskStatus = 'todo' | 'done' | 'cancelled' | 'doing'

/**
 * An image inside Markdown text, as written in `src`: a vault image (`target` its vault path),
 * or a web image (the panel leaves it out: Orca shows none).
 */
export type InlineImage = { src: string; alt: string; target?: string }

/** A badge: a web image on a line of badges. */
export type BadgeImage = { alt: string; url: string }

/** A piece of a line of text: plain, bold or code text, or a link to the web, an issue or pull request, a note or a file. */
export type Inline =
  | { kind: 'text'; text: string; bold?: boolean; code?: boolean }
  | { kind: 'link'; text: string; href: string }
  /** An issue or pull request: `label` its short name (`acme/widgets#12`), `href` where it opens. */
  | { kind: 'ref'; label: string; href: string; bold?: boolean }
  /** `target`: what the worker resolves, a wikilink's target or a vault path. `embed`: written `![[…]]`, shown as a link marked so. */
  | { kind: 'note'; text: string; target: string; embed?: boolean }
  | { kind: 'file'; text: string; target: string }

/** A list item: how deep it is nested (0 at the left), its bullet or number, and its text. */
export type ListLine = { level: number; marker: string; runs: Inline[] }

/** The priority signs of Obsidian's Tasks plugin: 🔺 ⏫ 🔼 🔽 ⏬. */
export type TaskPriority = 'highest' | 'high' | 'medium' | 'low' | 'lowest'

/**
 * A task line: how deep it is nested (0 at the left), its status and its text as Markdown, without
 * the fields the Tasks plugin writes at the end of the line. Each field is there only when the line
 * has it; days are `YYYY-MM-DD`. `others` names the fields that have no chip (created, cancelled,
 * id, depends on, on completion): they stay in `text`. `line` and `raw` are there when the reader can
 * say where the task is in the file; inside an HTML block, only when its line is a whole line of the file.
 */
export type Task = {
  level: number
  status: TaskStatus
  text: string
  priority?: TaskPriority
  due?: string
  scheduled?: string
  start?: string
  done?: string
  recurrence?: string
  others?: ('created' | 'cancelled' | 'id' | 'dependsOn' | 'onCompletion')[]
  /** The number of the task's line in the file, counted from 1 over the front matter and the comments left out, and that line as the file has it (without its line end): both or neither. */
  line?: number
  raw?: string
  /** A numbered task's marker as written (`1.`, `1)`); a bullet task has none. */
  marker?: string
  /**
   * Set on a numbered task: whether ticking it may renumber its list, as `renumberable` works it out
   * from the lines after it. Only a task that recurs needs it; any other ticks wherever it is.
   */
  renumber?: boolean
  /**
   * Set on an item of a numbered list that holds a task, which is no task itself: `text` is all it
   * has, and the panel draws it with its `marker` and no box, so Orca's Markdown numbers none of the list again.
   */
  plain?: true
  /** On a `plain` item that links to a note or a file: its text as runs the panel draws, so the links can be pressed. */
  runs?: Inline[]
  /** On a `plain` item with vault images in its text: the panel points them at the names Orca gave them. */
  images?: InlineImage[]
}

/** A note the text links to: what the button reads and the target the worker resolves. */
export type NoteLink = { label: string; target: string }

/** A front matter property: `value` as the panel lists it, lists joined with commas; `values` one by one. */
export type Property = {
  label: string
  value: string
  values: string[]
  /** Set when every value links to a file other than a note (`attachments: "[[plan.docx]]"`): the panel draws them as rows that open them. */
  files?: NoteLink[]
  /** Set when the value is a list in the YAML (`[a]` or `- a` lines), even of one item. */
  list?: true
  /** One per value, set when any value is one `[[link]]` to a note: the note it names (no `#part`, no alias), null for a value that is not. */
  notes?: (string | null)[]
}

/** A folder on the way to a note: its name and its vault path. */
export type Crumb = { label: string; path: string }
