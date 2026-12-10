/**
 * The fields at the end of a task line, as Obsidian's Tasks plugin reads them, and what a day does to a due one.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node. The day
 * is never read here: callers hand it in.
 *
 * @module
 */
import { nextDays, ruleRead, type RuleDays } from './recurrence'
import type { Task, TaskPriority, TaskStatus } from './types'

/** What the reader takes from a task's text: its fields, the fields it only knows of, and the text left. */
export type TaskFields = Pick<Task, 'priority' | 'due' | 'scheduled' | 'start' | 'done' | 'recurrence' | 'others'> & { text: string }

const DAY = '(\\d{4})-(\\d{2})-(\\d{2})'
/** The variation selector some editors add after a sign. */
const VS = '\\uFE0F?'

const PRIORITIES: Record<string, TaskPriority> = { '🔺': 'highest', '⏫': 'high', '🔼': 'medium', '🔽': 'low', '⏬': 'lowest' }
const PRIORITY = new RegExp(`([🔺⏫🔼🔽⏬])${VS}$`, 'u')
const DUE = new RegExp(`[📅📆🗓]${VS} *${DAY}$`, 'u')
const SCHEDULED = new RegExp(`[⏳⌛]${VS} *${DAY}$`, 'u')
const START = new RegExp(`🛫${VS} *${DAY}$`, 'u')
const DONE = new RegExp(`✅${VS} *${DAY}$`, 'u')
const RECURRENCE = new RegExp(`🔁${VS} *([a-zA-Z0-9, !]+)$`, 'u')
/** Fields with no chip: they do not stop the read, and they stay in the text. */
const OTHERS: [NonNullable<Task['others']>[number], RegExp][] = [
  ['created', new RegExp(`➕${VS} *${DAY}$`, 'u')],
  ['cancelled', new RegExp(`❌${VS} *${DAY}$`, 'u')],
  ['id', new RegExp(`🆔${VS} *[a-zA-Z0-9_-]+$`, 'u')],
  ['dependsOn', new RegExp(`⛔${VS} *[a-zA-Z0-9_-]+( *, *[a-zA-Z0-9_-]+)* *$`, 'u')],
  ['onCompletion', new RegExp(`🏁${VS} *[a-zA-Z]+$`, 'u')]
]
/** A tag, or a block id, ending the line: kept in the text, and the read goes on before it. */
const TAIL = /(?:^|\s)(?:#[^\s!@#$%^&*(),.;:?"'<>{}[\]\\|]+|\^[a-zA-Z0-9-]+)$/u

/** The most trailing pieces read, as the Tasks plugin's own limit. */
const MAX_PIECES = 20

/** `YYYY-MM-DD` when the three parts are a real day, else null. */
function day(parts: RegExpExecArray, at: number): string | null {
  const [year, month, date] = [Number(parts[at]), Number(parts[at + 1]), Number(parts[at + 2])]
  const real = new Date(Date.UTC(year, month - 1, date))
  if (real.getUTCFullYear() !== year || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== date) return null
  return `${parts[at]}-${parts[at + 1]}-${parts[at + 2]}`
}

/**
 * A task's text split into its fields and the text left, reading from the end of the line
 * backwards and stopping at the first thing that is neither a field nor a tag, as the Tasks
 * plugin does: a sign followed by words is text. Tags, a block id, the fields with no chip and a
 * sign followed by a day not on the calendar stay in the text, in their place at its end, and
 * the read goes on before them; the other fields leave it.
 */
export function readTaskFields(source: string): TaskFields {
  return scan(source).fields
}

/** What the read saw that a repeat rule cannot be trusted with: more than one of a field, a day off the calendar. */
interface Seen {
  rules: number
  days: Partial<Record<'start' | 'scheduled' | 'due', number>>
  badDay: boolean
}

/** Where each day field's `YYYY-MM-DD` starts in the source: what `moveTaskDays` rewrites. */
type DayAt = Partial<Record<'start' | 'scheduled' | 'due', number>>

function scan(source: string): { fields: TaskFields; at: DayAt; seen: Seen } {
  const lead = source.length - source.trimStart().length
  const at: DayAt = {}
  const seen: Seen = { rules: 0, days: {}, badDay: false }
  let rest = source.trim()
  const kept: string[] = []
  const fields: Omit<TaskFields, 'text'> = {}
  const others: NonNullable<Task['others']> = []
  outer: for (let pieces = 0; pieces < MAX_PIECES; pieces++) {
    const tail = TAIL.exec(rest)
    if (tail) {
      kept.unshift(tail[0].trim())
      rest = rest.slice(0, tail.index).trimEnd()
      continue
    }
    const priority = PRIORITY.exec(rest)
    const due = DUE.exec(rest)
    const scheduled = SCHEDULED.exec(rest)
    const start = START.exec(rest)
    const done = DONE.exec(rest)
    const recurrence = RECURRENCE.exec(rest)
    const dated: [string | null, RegExpExecArray | null, keyof TaskFields][] = [
      [due && day(due, 1), due, 'due'],
      [scheduled && day(scheduled, 1), scheduled, 'scheduled'],
      [start && day(start, 1), start, 'start'],
      [done && day(done, 1), done, 'done']
    ]
    let match: RegExpExecArray | null = null
    if (priority) {
      fields.priority = PRIORITIES[priority[1]]
      match = priority
    } else if (recurrence && recurrence[1].trim()) {
      fields.recurrence = recurrence[1].trim().replace(/\s+/g, ' ')
      seen.rules++
      match = recurrence
    } else {
      for (const [value, found, key] of dated) {
        if (!found) continue
        // A day not on the calendar does not end the read, as in the Tasks plugin, but it has no
        // chip: it stays in the text, so the person sees the typo.
        if (value === null) {
          seen.badDay = true
          kept.unshift(found[0].trim())
          rest = rest.slice(0, found.index).trimEnd()
          continue outer
        }
        ;(fields as Record<string, string>)[key] = value
        // The day is the last ten characters of the match, whatever sign and spaces come before it.
        if (key === 'due' || key === 'scheduled' || key === 'start') {
          at[key] = lead + found.index + found[0].length - 10
          seen.days[key] = (seen.days[key] ?? 0) + 1
        }
        match = found
        break
      }
    }
    if (match) {
      rest = rest.slice(0, match.index).trimEnd()
      continue
    }
    const other = OTHERS.find(([, pattern]) => pattern.test(rest))
    if (!other) break
    const found = other[1].exec(rest)!
    if (!others.includes(other[0])) others.push(other[0])
    kept.unshift(found[0].trim())
    rest = rest.slice(0, found.index).trimEnd()
  }
  return { fields: { ...fields, ...(others.length ? { others } : {}), text: [rest, ...kept].filter(Boolean).join(' ') }, at, seen }
}

/** The days of a task the repeat rule moves. */
function ruleDays(fields: Pick<TaskFields, 'start' | 'scheduled' | 'due'>): RuleDays {
  return { ...(fields.start ? { start: fields.start } : {}), ...(fields.scheduled ? { scheduled: fields.scheduled } : {}), ...(fields.due ? { due: fields.due } : {}) }
}

/**
 * Whether a line of a task has a `🔁` the read does not take as its rule, or a repeat the read cannot
 * trust: a `🔁` left in the text (a rule with a sign it does not read, text after the fields, a comment
 * in the way), several rules, a due, scheduled or start day twice, or a day off the calendar.
 */
export function repeatUnread(source: string): boolean {
  const { fields, seen } = scan(source)
  if (/🔁/u.test(fields.text)) return true
  if (fields.recurrence === undefined) return false
  return seen.rules > 1 || seen.badDay || Object.values(seen.days).some((count) => count > 1)
}

/**
 * Whether a task line allows ticking it: its `🔁`, if any, is its rule and the rule is read
 * (`recurrence.ts`), and a task that repeats has none of the fields the Tasks plugin clears or acts
 * on when it writes the next occurrence (`🆔`, `⛔`, `➕`, `❌`, `🏁`). The panel and the worker ask this
 * of the text after the mark.
 */
export function fieldsTickable(source: string): boolean {
  if (repeatUnread(source)) return false
  const fields = readTaskFields(source)
  if (fields.recurrence === undefined) return true
  return !fields.others?.length && ruleRead(fields.recurrence, ruleDays(fields))
}

/** Whether a task's repeat rule is one that is not read, so its chip says so. */
export function ruleNotRead(fields: Pick<TaskFields, 'start' | 'scheduled' | 'due' | 'recurrence'>): boolean {
  return fields.recurrence !== undefined && !ruleRead(fields.recurrence, ruleDays(fields))
}

/**
 * The text of a task that repeats, with its due, scheduled and start days moved to the next
 * occurrence, `today` being the day it is ticked; every other character stays. Null when the task
 * does not repeat or its rule is not read.
 */
export function moveTaskDays(source: string, today: string): string | null {
  const { fields, at } = scan(source)
  if (fields.recurrence === undefined || repeatUnread(source)) return null
  const next = nextDays(fields.recurrence, ruleDays(fields), today)
  if (!next) return null
  let out = source
  // From the end, so an earlier offset stays right.
  const keys: ('due' | 'scheduled' | 'start')[] = ['due', 'scheduled', 'start']
  for (const key of keys.sort((a, b) => (at[b] ?? 0) - (at[a] ?? 0))) {
    const place = at[key]
    const day = next[key]
    if (place === undefined || day === undefined) continue
    out = out.slice(0, place) + day + out.slice(place + 10)
  }
  return out
}

/** The day as a person's clock gives it: `YYYY-MM-DD` from the local date, not the UTC one. */
export function localDay(now: Pick<Date, 'getFullYear' | 'getMonth' | 'getDate'>): string {
  const pad = (value: number, width: number): string => String(value).padStart(width, '0')
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1, 2)}-${pad(now.getDate(), 2)}`
}

/** Whether an open task's due day has passed, is today or neither; a done or cancelled task is neither. */
export function dueState(task: { status: TaskStatus; due?: string }, today: string): 'overdue' | 'today' | null {
  if (!task.due || !today || task.status === 'done' || task.status === 'cancelled') return null
  if (task.due < today) return 'overdue'
  return task.due === today ? 'today' : null
}
