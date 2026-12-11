/**
 * Completing a task note and undoing it: whether the note's front matter can be changed, and its lines after the change.
 *
 * Written in the form the TaskNotes plugin leaves with its default settings: `status` in place,
 * `dateModified` moved to the moment of the write when the note has one, and `completedDate` added as
 * the last line of the front matter on a completion and deleted on an undo. Nothing here reads the
 * clock or the time zone: the moment and the day are arguments.
 *
 * The rule. This is not a YAML parser: it reads the block line by line, so it takes a note only when
 * every line of the block is one it reads as YAML does, and refuses the note otherwise, never guessing.
 * A line is complete on its own: a key (Unicode letters and digits, `_`, `-` and single spaces
 * between them, then `:` and a space or the end of the line) or a `- ` item, holding a plain value, a quoted one that closes on that line or
 * a flow collection (`[…]`, `{…}`) that closes on it, with at most a comment after; or a comment, or
 * blank. Only two things reach past a line: a key or item with no value, whose deeper lines (or `- `
 * items at column 0) are its own, and a block scalar (`|` or `>`, with a `+` or `-` at most), whose
 * text is the lines deeper than it, none less deep than the first. Refused, then: a line deeper than a
 * value that ended above it, a value that does not close on its line, an anchor, alias, tag, merge or
 * complex key, a document marker or directive, a top-level key there twice (byte for byte), a tab or
 * a control character anywhere, a key with any other character (a space before the colon, a quote, a
 * no-break or other space, a byte-order mark or another invisible one), and a top-level key that
 * could pass for `status`, `dateModified`, `completedDate` or `recurrence` without being it
 * (`lookAlike`). So a line at column 0 is a key of the top-level mapping, and nothing above it can
 * make it part of another value. The nested lines are not checked against each other (their
 * indentation, a nested key twice): a block that is not YAML for that alone is not YAML before the
 * write or after it, since the write changes top-level lines only.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { frontMatterProperties } from './front-matter'
import { taskNote } from './task-note'

/** Whether a note's whole text has no line end but a line feed: no `\r` in the front matter or in the body. */
export function onlyLineFeeds(text: string): boolean {
  return !text.includes('\r')
}

/** The statuses a task can be completed from (the owner's choice); `cancelled` and `done` are not among them. */
export const COMPLETABLE_STATUSES: readonly string[] = ['open', 'in-progress', 'on-hold', 'planned', 'deferred', 'blocked', 'someday', 'ready']

/** Why a note is refused, as the worker's error code: each has its own. */
export type TaskNoteRefusal =
  | 'tasknote_front_matter'
  | 'tasknote_line_ends'
  | 'tasknote_not_task'
  | 'tasknote_recurs'
  | 'tasknote_key_shape'
  | 'tasknote_status'
  | 'tasknote_completed_there'

const KEYS = ['status', 'dateModified', 'completedDate'] as const
type Key = (typeof KEYS)[number]

/** `key: value` with a plain value after one or more spaces: no quote, list, block, anchor, tag or comment sign leads it. */
const KEY_LINE = /^[A-Za-z]+: +(\S(?:.*\S)?)[ \t]*$/
/**
 * A key the reader takes, and what follows it: a letter, a digit or `_` first, then letters, digits,
 * marks (an accent written apart), `_`, `-` and single spaces between them, then `:` and a space or
 * the end of the line. Letters, digits and marks are Unicode's; none of them is a space, a quote, a
 * sign of YAML or a control or format character.
 */
const KEY_NAME = /^[\p{L}\p{N}_](?:[\p{L}\p{N}\p{M}_-]| (?=[\p{L}\p{N}_-]))*:(?= |$)/u
/** Characters Unicode lets a reader draw as nothing (the Hangul fillers are letters, the variation selectors marks): never in a key. */
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/u
/** The four names the module acts on, as the file must hold them. */
const NAMES = ['status', 'dateModified', 'completedDate', 'recurrence'] as const

/**
 * Whether a key that is not one of the four names could pass for one: the same once its compatibility
 * forms (full-width, mathematical letters) and accents are taken off and the case is folded, or the
 * same length once so taken apart, some of its letters in place and every one that differs written
 * outside ASCII (`сompletedDate` with a Cyrillic `с`, `ѕ` and a full-width `tatus`). To YAML it is
 * another key, so a write would leave the person two that read as one.
 */
function lookAlike(name: string): boolean {
  if ((NAMES as readonly string[]).includes(name)) return false
  const skeleton = Array.from(name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase())
  return NAMES.some((known) => {
    const target = Array.from(known.toLowerCase())
    if (skeleton.join('') === target.join('')) return true
    // On the skeleton too, so compatibility letters count as the ASCII ones they stand for (`ѕ` and a
    // mathematical `tatus`). A name of another script (`статус`) keeps none of them in place, and is its own.
    const kept = skeleton.filter((char, at) => char === target[at]).length
    return skeleton.length === target.length && kept > 0 && skeleton.every((char, at) => char === target[at] || char > '\u007f')
  })
}
/** A tab, or a control or format character no front matter of TaskNotes holds: refused anywhere in the block. */
const ODD_CHARACTER = /[\u0000-\u0008\u0009\u000b-\u001f\u007f-\u0084\u0086-\u009f\ufeff]/
/** A line end to a YAML 1.1 reader (next line, line and paragraph separators), which this reader does not split on. */
const OTHER_LINE_END = /[\u0085\u2028\u2029]/
/** What may follow a quoted value or a flow collection on its line: spaces, then a comment after one at least. */
const AFTER_VALUE = /^(?: *| +#.*)$/
/** The escapes of a double-quoted value: any other is not YAML. */
const ESCAPE = /^\\(?:[0abtnvfre "/\\N_LP]|x[0-9A-Fa-f]{2}|u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8})/
/** A top-level line that could be the `recurrence` key in any YAML form: plain, spaced, quoted or complex. */
const RECURRENCE_LINE = /^(?:\?[ \t]*)?["']?recurrence["']?[ \t]*(?::|$)/i
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{2}:\d{2}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** The block taken apart: its lines (the opening and the closing fence included) and whether a line end follows the closing one. */
type Parts = { lines: string[]; trail: boolean }

/** Whether a front matter line holds a value that is one plain scalar, with nothing after it and nothing that continues it. */
function plain(lines: readonly string[], at: number): boolean {
  const found = KEY_LINE.exec(lines[at])
  if (!found) return false
  const value = found[1]
  if (/^["'[{|>&*!%@`#]/.test(value) || /^[-?:](\s|$)/.test(value)) return false
  if (/\s#/.test(value) || /:(\s|$)/.test(value)) return false
  // A line that continues it: the next one that is not blank begins with a space or a tab.
  for (let next = at + 1; next < lines.length - 1; next++) {
    if (!lines[next].trim()) continue
    return !/^[ \t]/.test(lines[next])
  }
  return true
}

/** The index just past a quoted value that opens at `from`, or -1 when it does not close on the line or holds an escape YAML has not. */
function quotedEnd(text: string, from: number): number {
  const quote = text[from]
  for (let at = from + 1; at < text.length; at++) {
    if (quote === '"' && text[at] === '\\') {
      const escape = ESCAPE.exec(text.slice(at))
      if (!escape) return -1
      at += escape[0].length - 1
    } else if (text[at] === quote) {
      // In single quotes, two of them are one quote of the text.
      if (quote === "'" && text[at + 1] === "'") at++
      else return at + 1
    }
  }
  return -1
}

/**
 * The index just past a flow collection that opens at `from`, or -1 when it does not close on the line
 * or holds what this reader does not follow there: a quote that does not open an entry, a comment
 * sign, an anchor, an alias, a tag or a complex key.
 */
function flowEnd(text: string, from: number): number {
  const open: string[] = []
  let entry = true
  for (let at = from; at < text.length; at++) {
    const char = text[at]
    if (char === '[' || char === '{') {
      if (!entry) return -1
      open.push(char === '[' ? ']' : '}')
    } else if (char === ']' || char === '}') {
      if (open.pop() !== char) return -1
      if (open.length === 0) return at + 1
      entry = false
      continue
    } else if (char === '"' || char === "'") {
      if (!entry) return -1
      const end = quotedEnd(text, at)
      if (end < 0) return -1
      at = end - 1
      entry = false
      continue
    } else if (char === ',' || char === ':') {
      entry = true
      continue
    } else if (char === ' ') {
      continue
    } else if (char === '#' || (entry && /[&*!|>%@`?]/.test(char))) {
      return -1
    } else {
      entry = false
      continue
    }
    entry = true
  }
  return -1
}

/**
 * What a value is, given the text after a key's `:` or an item's `-`: `empty` (nothing, or only a
 * comment: its lines follow), `block` (a block scalar's header), `closed` (a value that ends on this
 * line), or null for any value this reader is not sure of.
 */
function valueKind(rest: string): 'empty' | 'block' | 'closed' | null {
  if (rest !== '' && !rest.startsWith(' ')) return null
  const value = rest.replace(/^ +/, '')
  if (value === '' || (value.startsWith('#') && rest !== value)) return 'empty'
  if (/^[|>][+-]?$/.test(value)) return 'block'
  const start = rest.length - value.length
  if (value[0] === '"' || value[0] === "'" || value[0] === '[' || value[0] === '{') {
    const end = value[0] === '"' || value[0] === "'" ? quotedEnd(rest, start) : flowEnd(rest, start)
    return end >= 0 && AFTER_VALUE.test(rest.slice(end)) ? 'closed' : null
  }
  // A plain value: no sign of YAML leads it, and up to its comment it holds no `: ` and does not end with `:`.
  if (/^(?:[?:,\]}#&*!|>%@`]|-(?: |$))/.test(value)) return null
  const text = value.split(' #')[0].replace(/ +$/, '')
  return text.includes(': ') || text.endsWith(':') ? null : 'closed'
}

/**
 * Whether every line between the fences is one this reader is sure of, as the module's comment says.
 * `content` has no tab and no control character: the caller refused those.
 */
function sureLines(content: readonly string[]): boolean {
  // The column a line must stay at or above: after a value that ended, a deeper line would continue it.
  let ended: number | null = null
  // The block scalar being read: the column it hangs from, its text's indentation and the most spaces of a blank line before its text.
  let scalar: { owner: number; indent: number | null; blank: number } | null = null
  // The last line at column 0: a key with no value, an item, or anything else; and whether a deeper line came after it.
  let top: 'open' | 'item' | 'other' | null = null
  let deeper = false
  // The top-level keys seen: one there twice is not YAML.
  const keys = new Set<string>()
  for (const line of content) {
    // Only spaces indent a line in YAML: a no-break space is text.
    const indent = line.length - line.replace(/^ +/, '').length
    const rest = line.slice(indent)
    if (scalar) {
      if (rest === '') {
        if (scalar.indent === null) scalar.blank = Math.max(scalar.blank, indent)
        continue
      }
      if (indent > scalar.owner) {
        if (scalar.indent === null) {
          if (scalar.blank > indent) return false
          scalar.indent = indent
        } else if (indent < scalar.indent) return false
        continue
      }
      // Its text ended: a deeper line after it, past a comment, would hang from nothing.
      ended = scalar.owner
      scalar = null
    }
    if (rest === '' || rest.startsWith('#')) continue
    if (ended !== null && indent > ended) return false
    ended = null
    if (top === null && indent > 0) return false
    // An item: `-` alone or followed by a space, and what it holds after.
    const item = rest === '-' || rest.startsWith('- ')
    const body = item ? rest.slice(1).replace(/^ +/, '') : rest
    const column = item ? line.length - body.length : indent
    const key = KEY_NAME.exec(body)
    if (key && INVISIBLE.test(key[0])) return false
    let kind: 'empty' | 'block' | 'closed' | null
    let owner: number
    if (key) {
      kind = valueKind(body.slice(key[0].length))
      owner = column
    } else if (item) {
      kind = valueKind(body === '' ? '' : ` ${body}`)
      owner = indent
    } else return false
    if (kind === null) return false
    if (indent === 0) {
      // An item at column 0 belongs to the key with no value just above it, or follows another item.
      if (item && !(top === 'item' || (top === 'open' && !deeper))) return false
      if (key) {
        if (!item && (keys.has(key[0]) || lookAlike(key[0].slice(0, -1)))) return false
        if (!item) keys.add(key[0])
      }
      top = item ? 'item' : kind === 'empty' ? 'open' : 'other'
      deeper = false
    } else deeper = true
    if (kind === 'block') scalar = { owner, indent: null, blank: 0 }
    if (kind === 'closed') ended = owner
  }
  return true
}

type Analysis = { refusal: TaskNoteRefusal } | { parts: Parts; at: Partial<Record<Key, number>>; status: string | undefined }

/** Reads the block into the lines of the three keys, or says why it cannot be read. The checks run in the order of the plan's contract. */
function analyse(block: string | null | undefined, onlyLf: boolean): Analysis {
  if (typeof block !== 'string') return { refusal: 'tasknote_front_matter' }
  // A line end that is not a line feed anywhere in the note, the body too, is refused: `onlyLf` is the answer of `onlyLineFeeds` for the whole text.
  if (!onlyLf || block.startsWith('\ufeff') || block.includes('\r') || OTHER_LINE_END.test(block)) return { refusal: 'tasknote_line_ends' }
  const trail = block.endsWith('\n')
  const lines = (trail ? block.slice(0, -1) : block).split('\n')
  if (lines.length < 2 || lines[0] !== '---' || !/^---[ \t]*$/.test(lines[lines.length - 1])) return { refusal: 'tasknote_front_matter' }
  if (!taskNote(frontMatterProperties(block))) return { refusal: 'tasknote_not_task' }
  // The keys are read at the start of a line only: a key nested under another is neither counted nor written.
  const content = lines.slice(1, -1)
  if (content.some((line) => RECURRENCE_LINE.test(line))) return { refusal: 'tasknote_recurs' }
  // Every line is one the reader is sure of (the module's comment says which), so a line at column 0 is a top-level key.
  if (content.some((line) => ODD_CHARACTER.test(line)) || !sureLines(content)) return { refusal: 'tasknote_key_shape' }
  const at: Partial<Record<Key, number>> = {}
  for (const key of KEYS) {
    // The name in another case counts too: two keys that read as one to a person are refused.
    const found = lines.flatMap((line, index) => (index > 0 && index < lines.length - 1 && line.slice(0, key.length + 1).toLowerCase() === `${key.toLowerCase()}:` ? [index] : []))
    if (found.some((index) => !lines[index].startsWith(`${key}:`))) return { refusal: 'tasknote_key_shape' }
    if (found.length > 1 || (found.length === 1 && !plain(lines, found[0]))) return { refusal: 'tasknote_key_shape' }
    if (found.length === 1) at[key] = found[0]
  }
  const status = at.status === undefined ? undefined : (KEY_LINE.exec(lines[at.status]) as RegExpExecArray)[1]
  return { parts: { lines, trail }, at, status }
}

/** Why a note cannot be completed (`done` true) or undone (`done` false) from this front matter, or null when it can. */
export function taskNoteRefusal(block: string | null | undefined, done: boolean, onlyLf: boolean = true): TaskNoteRefusal | null {
  const found = analyse(block, onlyLf)
  if ('refusal' in found) return found.refusal
  if (done ? found.status === undefined || !COMPLETABLE_STATUSES.includes(found.status) : found.status !== 'done') return 'tasknote_status'
  if (done && found.at.completedDate !== undefined) return 'tasknote_completed_there'
  return null
}

/** What the header offers for this front matter: to complete the task, to undo that, or nothing. */
export function taskNotePressable(block: string | null | undefined, onlyLf: boolean = true): 'complete' | 'undo' | null {
  if (taskNoteRefusal(block, true, onlyLf) === null) return 'complete'
  return taskNoteRefusal(block, false, onlyLf) === null ? 'undo' : null
}

/**
 * The front matter after a completion (`done` true) or an undo (`done` false), every line but the
 * changed ones as it was. `moment` is `YYYY-MM-DDTHH:mm:ss.SSS±HH:MM` and `day` `YYYY-MM-DD`,
 * both worked out by the caller from the clock and the zone; they are written as given. `onlyLf` is
 * `onlyLineFeeds` of the whole note.
 */
export function editTaskNote(block: string, done: boolean, moment: string, day: string, onlyLf: boolean = true): { block: string } | { refusal: TaskNoteRefusal } {
  if (!MOMENT.test(moment) || !DAY.test(day)) throw new RangeError('the moment and the day are written as given and must have the form the note keeps')
  const refusal = taskNoteRefusal(block, done, onlyLf)
  if (refusal) return { refusal }
  const found = analyse(block, onlyLf) as Extract<Analysis, { parts: Parts }>
  const { lines, trail } = found.parts
  const { status, dateModified, completedDate } = found.at
  lines[status as number] = `status: ${done ? 'done' : 'open'}`
  if (dateModified !== undefined) lines[dateModified] = `dateModified: ${moment}`
  // The last line of the front matter is the one before the closing fence.
  if (done) lines.splice(lines.length - 1, 0, `completedDate: ${day}`)
  else if (completedDate !== undefined) lines.splice(completedDate, 1)
  return { block: lines.join('\n') + (trail ? '\n' : '') }
}
