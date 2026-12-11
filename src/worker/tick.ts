/**
 * Ticks or unticks one task of a note, in the file itself, and the guarded write every change to a note goes through.
 *
 * It changes the task's line, the mark between the brackets and the `✅` day, and keeps every other
 * byte: line ends, a byte-order mark, the spaces that end a line. Ticking a task that recurs also
 * writes the line of its next occurrence above it, in the same write; in a numbered list it also adds one
 * to the number of the ticked line and of each line after it, but only in a shape the golden lines hold. It works on the bytes of the
 * file, never on a text decoded and encoded again, and writes only when the line is what the panel read.
 *
 * @module
 */
import { open, readFile, stat, type FileHandle } from 'node:fs/promises'
import { renumberRun, taskParts, tickable } from '../markdown/segments'
import { moveTaskDays, readTaskFields } from '../markdown/task-fields'
import { MAX_NOTE_BYTES } from './notes'
import { invalid } from './vault-list'

/** A tag, or a block id, ending a line: the same as the reader of fields takes them (`task-fields.ts`). */
const TAG_END = /(?:^|\s)#[^\s!@#$%^&*(),.;:?"'<>{}[\]\\|]+$/u
const BLOCK_ID = /(?:^|\s)\^[a-zA-Z0-9-]+$/
const DONE_DAY = /✅️? *\d{4}-\d{2}-\d{2}/gu

/** Writes the bytes at the position in the open file; all of them or it throws. */
async function writeAll(handle: FileHandle, bytes: Buffer, position: number): Promise<void> {
  let done = 0
  while (done < bytes.length) {
    const { bytesWritten } = await handle.write(bytes, done, bytes.length - done, position + done)
    if (bytesWritten === 0) throw new Error('nothing written')
    done += bytesWritten
  }
}

/** What the disk does, as an object the tests can replace to make a write fail or a file change under it. */
export const seams: {
  /** Runs once the bytes are read, before the second look at the file. */
  afterRead: (() => void | Promise<void>) | undefined
  /** Writes the rewritten bytes; the bytes put back after a failure never go through it. */
  write: typeof writeAll
} = { afterRead: undefined, write: writeAll }

/** Whether the fields read from a text hold any: the reader's answer is the text and, when there are, the fields. */
function hasFields(text: string): boolean {
  return Object.keys(readTaskFields(text)).some((key) => key !== 'text')
}

/** The same fields and text, with no regard for the done day. */
function withoutDay(text: string): string {
  const { done: _done, ...rest } = readTaskFields(text)
  return JSON.stringify(rest)
}

/**
 * A task's text and fields with `✅` and the day added: after the last field, or after the text on
 * a line with none, and before a block id that ends the line. A line that has its `✅` is as it was.
 */
function withDone(content: string, day: string): string {
  if (readTaskFields(content).done !== undefined) return content
  const body = content.trimEnd()
  const spaces = content.slice(body.length)
  const id = BLOCK_ID.exec(body)
  const head = id ? body.slice(0, id.index) : body
  const tail = id ? body.slice(id.index) : ''
  // The tags that end the line stay after the fields, as the Tasks plugin reads them.
  let before = head.length
  for (let tag = TAG_END.exec(head.slice(0, before)); tag; tag = TAG_END.exec(head.slice(0, before))) before = tag.index
  const at = hasFields(head.slice(0, before)) ? before : head.length
  const start = head.slice(0, at)
  let rest = head.slice(at) + tail
  if (rest && !/^\s/.test(rest)) rest = ` ${rest}`
  const written = `${start}${start ? ' ' : ''}✅ ${day}${rest}${spaces}`
  // The line must read back with the day; one that does not is left as it was.
  return readTaskFields(written).done === day ? written : content
}

/** A task's text and fields without its `✅` and day, and the space before it. */
function withoutDone(content: string): string {
  let current = content
  for (let pass = 0; pass < 5 && readTaskFields(current).done !== undefined; pass++) {
    const wanted = withoutDay(current)
    const found = [...current.matchAll(DONE_DAY)].reverse().find((match) => {
      const start = current.slice(0, match.index).trimEnd().length
      return withoutDay(current.slice(0, start) + current.slice(match.index + match[0].length)) === wanted
    })
    if (!found) break
    const start = current.slice(0, found.index).trimEnd().length
    const after = current.slice(found.index + found[0].length)
    current = current.slice(0, start) + (start === 0 ? after.trimStart() : after)
  }
  return current
}

/**
 * The line of the next occurrence of a task that recurs, written as the task's own: from its
 * indentation and list marker on, open, with its due, scheduled and start days moved by the rule, no
 * `✅` and no block id (that stays with the ticked line). Null when the rule is not read.
 */
export function nextOccurrence(raw: string, day: string): string | null {
  const parts = taskParts(raw)
  const moved = parts && moveTaskDays(parts.content, day)
  if (!parts || moved === null) return null
  const open = withoutDone(moved)
  const body = open.trimEnd()
  const id = BLOCK_ID.exec(body)
  return `${parts.head} ${parts.gap}${id ? body.slice(0, id.index) + open.slice(body.length) : open}`
}

/** The line with its mark and its `✅` as `done` says. */
export function tickedLine(raw: string, done: boolean, day: string): string {
  const parts = taskParts(raw)
  if (!parts) return raw
  return `${parts.head}${done ? 'x' : ' '}${parts.gap}${done ? withDone(parts.content, day) : withoutDone(parts.content)}`
}

/** A line with the number of its numbered marker one more. */
function bumped(line: string): string {
  return line.replace(/^([ \t]*)(\d+)/, (_, indent: string, digits: string) => `${indent}${Number(digits) + 1}`)
}

/**
 * The line end a new line takes: that of the line before it. The last line of a note has none, so it is
 * the first line end of the note, or a line feed when it has none.
 */
function lineEnd(bytes: Buffer, end: number, newline: number): Buffer {
  const at = newline < 0 ? bytes.indexOf(10) : newline
  if (at < 0) return Buffer.from('\n')
  return Buffer.from(at > 0 && bytes[at - 1] === 13 ? '\r\n' : '\n')
}

/** An error from the disk as the code the panel words. */
function diskError(error: unknown, fallback: string): Error {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  return invalid(code === 'ENOENT' ? 'note_missing' : fallback)
}

/** The writes waiting their turn: one runs at a time, so a second reads the file after the first has written it. */
let queue: Promise<unknown> = Promise.resolve()

/** What a write changes: the bytes from `start` to the end of the file become `rewritten`. */
export type Rewrite = { start: number; rewritten: Buffer }

/**
 * The guarded write every change to a note goes through: the size and time, the bytes, the check
 * that they are UTF-8, then `plan` (which throws the refusals of the change and answers what to
 * write), the size and time again, and the write in place, the bytes put back if it fails.
 * Writes run one after another, whatever note they are for; one that fails does not hold back the next.
 */
export function guardedWrite(file: string, plan: (bytes: Buffer, text: string) => Rewrite): Promise<void> {
  const turn = queue.then(() => writeOne(file, plan))
  queue = turn.catch(() => undefined)
  return turn
}

/**
 * Ticks (`done`) or unticks the task on line `line` (from 1) of the note at `file`, a real path the
 * guard of `vault-list.ts` has passed. `raw` is the line as the panel read it, `day` the local day.
 * Writes only when the line is still `raw` and the file did not change under the worker; otherwise
 * it answers an error code and leaves the file as it was.
 */
export function tickNote(file: string, line: number, raw: string, done: boolean, day: string): Promise<void> {
  return guardedWrite(file, (bytes) => planTick(bytes, line, raw, done, day))
}

function planTick(bytes: Buffer, line: number, raw: string, done: boolean, day: string): Rewrite {
  if (!Number.isSafeInteger(line) || line < 1) throw invalid('task_line_missing')
  if (typeof raw !== 'string') throw invalid('task_line_changed')
  // The line, as `\r?\n` ends it: the last one has no end, and a `\r` alone is text.
  let start = 0
  for (let at = 1; at < line; at++) {
    const end = bytes.indexOf(10, start)
    if (end < 0) throw invalid('task_line_missing')
    start = end + 1
  }
  const newline = bytes.indexOf(10, start)
  let end = newline < 0 ? bytes.length : newline
  if (newline > start && bytes[newline - 1] === 13) end = newline - 1
  if (Buffer.compare(bytes.subarray(start, end), Buffer.from(raw, 'utf8')) !== 0) throw invalid('task_line_changed')
  const parts = taskParts(raw)
  if (!parts) throw invalid('task_not_a_task')
  if (!' xX'.includes(parts.mark)) throw invalid('task_other_mark')
  if (!tickable(raw)) throw invalid('task_recurs')
  if ((parts.mark !== ' ') === done) throw invalid('task_already')
  // Ticking a task that recurs writes its next occurrence on the line above, with the line end of this one.
  const lines: Buffer[] = []
  if (done && readTaskFields(parts.content).recurrence !== undefined) {
    const next = nextOccurrence(raw, day)
    if (next === null) throw invalid('task_recurs')
    lines.push(Buffer.from(next, 'utf8'), lineEnd(bytes, end, newline))
    if (/\d/.test(parts.head)) {
      // A numbered task: the new line keeps the number, and the ticked line and the list after it get one more.
      // The lines are worked out again from the file, as the reader worked them out when it read the note.
      const tail = bytes.subarray(start).toString('utf8').split('\n')
      const run = renumberRun(tail, 0)
      if (run === null) throw invalid('task_renumber')
      tail[0] = bumped(tickedLine(raw, done, day)) + tail[0].slice(raw.length)
      for (let at = 1; at < run; at++) tail[at] = bumped(tail[at])
      lines.push(Buffer.from(tail.join('\n'), 'utf8'))
      return { start, rewritten: Buffer.concat(lines) }
    }
  }
  lines.push(Buffer.from(tickedLine(raw, done, day), 'utf8'), bytes.subarray(end))
  return { start, rewritten: Buffer.concat(lines) }
}

async function writeOne(file: string, plan: (bytes: Buffer, text: string) => Rewrite): Promise<void> {
  let before
  try {
    before = await stat(file)
  } catch (error) {
    throw diskError(error, 'note_unreadable')
  }
  if (before.size > MAX_NOTE_BYTES) throw invalid('note_too_large')
  let bytes: Buffer
  try {
    bytes = await readFile(file)
  } catch (error) {
    throw diskError(error, 'note_unreadable')
  }
  if (bytes.length > MAX_NOTE_BYTES) throw invalid('note_too_large')
  await seams.afterRead?.()
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    throw invalid('note_not_utf8')
  }
  const { start, rewritten } = plan(bytes, text)
  // A note the change makes too large to read again is not written.
  if (start + rewritten.length > MAX_NOTE_BYTES) throw invalid('note_too_large')
  let handle: FileHandle
  try {
    handle = await open(file, 'r+')
  } catch (error) {
    throw diskError(error, 'note_cannot_write')
  }
  try {
    const now = await handle.stat()
    if (now.size !== before.size || now.mtimeMs !== before.mtimeMs) throw invalid('note_changed')
    try {
      await seams.write(handle, rewritten, start)
      await handle.truncate(start + rewritten.length)
    } catch {
      // A write that fails leaves the file part written, or cut short: the bytes read go back.
      try {
        await writeAll(handle, bytes.subarray(start), start)
        await handle.truncate(bytes.length)
      } catch {
        throw invalid('note_restore_failed')
      }
      throw invalid('note_write_failed')
    }
  } finally {
    await handle.close().catch(() => undefined)
  }
}
