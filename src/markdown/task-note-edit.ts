/**
 * Completing a task note and undoing it: whether the note's front matter can be changed, and its lines after the change.
 *
 * Written in the form the TaskNotes plugin leaves with its default settings: `status` in place,
 * `dateModified` moved to the moment of the write when the note has one, and `completedDate` added as
 * the last line of the front matter on a completion and deleted on an undo. Only a note in a shape
 * known to be read the same everywhere is pressable; any other is refused, never guessed. Nothing
 * here reads the clock or the time zone: the moment and the day are arguments.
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
 * A top-level line that is a plain key: a name with no quote, no space before the colon and no
 * leading sign, then `:` and a space or the end of the line. The rule is strict on purpose: the writer
 * finds `status`, `dateModified`, `completedDate` and `recurrence` only in this form, so a block with
 * a top-level line in any other form (`key :`, `"key":`, `? key`, a flow collection, a continued
 * quoted text) might hold one of them unseen, and is refused.
 */
const PLAIN_KEY = /^[A-Za-z0-9_\u0080-\uffff][^\s:]*(?: [^\s:]+)*:(?: |$)/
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

type Analysis = { refusal: TaskNoteRefusal } | { parts: Parts; at: Partial<Record<Key, number>>; status: string | undefined }

/** Reads the block into the lines of the three keys, or says why it cannot be read. The checks run in the order of the plan's contract. */
function analyse(block: string | null | undefined, onlyLf: boolean): Analysis {
  if (typeof block !== 'string') return { refusal: 'tasknote_front_matter' }
  // A line end that is not a line feed anywhere in the note, the body too, is refused: `onlyLf` is the answer of `onlyLineFeeds` for the whole text.
  if (!onlyLf || block.startsWith('﻿') || block.includes('\r')) return { refusal: 'tasknote_line_ends' }
  const trail = block.endsWith('\n')
  const lines = (trail ? block.slice(0, -1) : block).split('\n')
  if (lines.length < 2 || lines[0] !== '---' || !/^---[ \t]*$/.test(lines[lines.length - 1])) return { refusal: 'tasknote_front_matter' }
  if (!taskNote(frontMatterProperties(block))) return { refusal: 'tasknote_not_task' }
  // The keys are read at the start of a line only: a key nested under another is neither counted nor written.
  const content = lines.slice(1, -1)
  if (content.some((line) => RECURRENCE_LINE.test(line))) return { refusal: 'tasknote_recurs' }
  // Every top-level line is a plain key, a list item, a comment, or blank; an indented line belongs to the line above.
  if (content.some((line) => line.trim() !== '' && !/^[ \t#]/.test(line) && !/^- /.test(line) && line !== '-' && !PLAIN_KEY.test(line))) return { refusal: 'tasknote_key_shape' }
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
