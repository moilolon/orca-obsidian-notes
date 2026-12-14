/**
 * A note that is itself a task: its front matter's properties read into the fields the header shows.
 *
 * Read as the TaskNotes plugin keeps a task note with its default settings: the tag `task`, and the
 * fields `status`, `priority`, `due`, `scheduled`, `recurrence` (an RRULE), `complete_instances`,
 * `contexts` and `projects`. Written here from that account, copying nothing of it. Nothing
 * here reads the clock: the day compared is an argument.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { splitTags } from './front-matter'
import { dueState } from './task-fields'
import type { Property } from './types'

/** A day as `YYYY-MM-DD`, with the time when the value carries one (`HH:MM`). */
export type TaskDay = { day: string; time?: string }

export type RecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
export type Weekday = 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU'

/**
 * A recurrence: `words` when every part of the rule is one the reader knows (`FREQ`, `INTERVAL`,
 * `BYDAY`, `BYMONTHDAY`); otherwise `raw`, the rule as written, which the panel shows beside "repeats".
 */
export type Recurrence =
  | { kind: 'words'; frequency: RecurrenceFrequency; interval: number; weekdays: Weekday[]; monthDays: number[] }
  | { kind: 'raw'; rule: string }

/** A project: its name as the note shows it, and the note it links to when the value is a `[[link]]`. */
export type TaskProject = { label: string; target?: string }

/** The fields of a task note, each there only when the note has it in a shape the reader knows. */
export type TaskNote = {
  status?: string
  priority?: string
  due?: TaskDay
  scheduled?: TaskDay
  recurrence?: Recurrence
  /** The days of `complete_instances`, `YYYY-MM-DD`. */
  completed: string[]
  contexts: string[]
  projects: TaskProject[]
  /** The properties (their labels, lower case) that the fields above replace in the list. */
  shown: string[]
}

const WEEKDAYS: readonly string[] = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']
const FREQUENCIES: readonly string[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']
const DAY = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/

/** A day with or without a time; null for any other shape. */
export function parseTaskDay(value: string): TaskDay | null {
  const found = DAY.exec(value.trim())
  if (!found) return null
  // A day the calendar has: 2026-02-30 is no day, and nor is a month 13 or a time past 23:59.
  const [year, month, day] = found[1].split('-').map(Number)
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null
  if (found[2] !== undefined && (Number(found[2]) > 23 || Number(found[3]) > 59)) return null
  return found[2] === undefined ? { day: found[1] } : { day: found[1], time: `${found[2].padStart(2, '0')}:${found[3]}` }
}

/** A day as the chip says it: the day, then its time when it has one. */
export function taskDayText(day: TaskDay): string {
  return day.time ? `${day.day} ${day.time}` : day.day
}

/**
 * An RRULE (`FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE`), with or without a `DTSTART` before it, which
 * is read past, and with or without `RRULE:`. A rule with a part other than the four it reads, a
 * value it does not know or no `FREQ` stays as written.
 */
export function parseRecurrence(rule: string): Recurrence {
  const raw = rule.trim()
  // A DTSTART, with or without a parameter (`DTSTART;TZID=Europe/Madrid:20260301T090000`), is read past.
  const parts = raw
    .replace(/(^|[;\r\n])\s*DTSTART(?:;[^:\r\n]*)?:[^;\r\n]*/gi, '$1')
    .split(/[;\r\n]+/)
    .map((part) => part.trim().replace(/^RRULE:/i, ''))
    .filter(Boolean)
  let frequency: RecurrenceFrequency | undefined
  let interval = 1
  const weekdays: Weekday[] = []
  const monthDays: number[] = []
  const seen = new Set<string>()
  for (const part of parts) {
    const pair = /^([A-Za-z]+)=(.+)$/.exec(part)
    if (!pair) return { kind: 'raw', rule: raw }
    const key = pair[1].toUpperCase()
    const value = pair[2].trim().toUpperCase()
    // A part given twice is a rule this reader does not read.
    if (seen.has(key)) return { kind: 'raw', rule: raw }
    seen.add(key)
    if (key === 'FREQ') {
      if (!FREQUENCIES.includes(value)) return { kind: 'raw', rule: raw }
      frequency = value as RecurrenceFrequency
    } else if (key === 'INTERVAL') {
      if (!/^[1-9]\d{0,3}$/.test(value)) return { kind: 'raw', rule: raw }
      interval = Number(value)
    } else if (key === 'BYDAY') {
      for (const day of value.split(',')) {
        if (!WEEKDAYS.includes(day)) return { kind: 'raw', rule: raw }
        weekdays.push(day as Weekday)
      }
    } else if (key === 'BYMONTHDAY') {
      for (const day of value.split(',')) {
        if (!/^\d{1,2}$/.test(day) || Number(day) < 1 || Number(day) > 31) return { kind: 'raw', rule: raw }
        monthDays.push(Number(day))
      }
    } else return { kind: 'raw', rule: raw }
  }
  if (!frequency) return { kind: 'raw', rule: raw }
  return { kind: 'words', frequency, interval, weekdays, monthDays }
}

/**
 * The one value of a property that is one text: undefined for none, a list (of one too) or a
 * number. `YYYY-MM-DD` is no number; `3` or `2.5` is, and no status, priority or rule.
 */
function single(property: Property | undefined): string | undefined {
  if (!property || property.list || property.values.length !== 1) return undefined
  const value = property.values[0].trim()
  return !value || /^[+-]?\d+(?:\.\d+)?$/.test(value) ? undefined : value
}

/**
 * The fields of a task note, or null when the note is not one: its `tags` do not hold `task`, in
 * any case. A field that is missing, empty or of another shape is left out and breaks nothing.
 */
export function taskNote(properties: readonly Property[]): TaskNote | null {
  if (!splitTags(properties).tags.some((tag) => tag.toLowerCase() === 'task')) return null
  const find = (name: string): Property | undefined => properties.find((property) => property.label.trim().toLowerCase() === name)
  const task: TaskNote = { completed: [], contexts: [], projects: [], shown: [] }
  const keep = (name: string): void => {
    task.shown.push(name)
  }

  const status = single(find('status'))
  if (status) {
    task.status = status
    keep('status')
  }
  const priority = single(find('priority'))
  if (priority && priority.toLowerCase() !== 'none') {
    task.priority = priority
    keep('priority')
  }
  for (const name of ['due', 'scheduled'] as const) {
    const value = single(find(name))
    const day = value ? parseTaskDay(value) : null
    if (day) {
      task[name] = day
      keep(name)
    }
  }
  const recurrence = single(find('recurrence'))
  if (recurrence) {
    task.recurrence = parseRecurrence(recurrence)
    keep('recurrence')
  }

  const completed = find('complete_instances')
  if (completed) {
    task.completed = completed.values.map(parseTaskDay).flatMap((day) => (day ? [day.day] : []))
    // Only a task that recurs has its completed days drawn: the property stays for any other.
    if (task.recurrence) keep('complete_instances')
  }
  const contexts = find('contexts')
  if (contexts) {
    task.contexts = contexts.values.map((value) => value.trim()).filter(Boolean)
    if (task.contexts.length) keep('contexts')
  }
  const projects = find('projects')
  if (projects) {
    task.projects = projects.values.flatMap((label, index): TaskProject[] => {
      if (!label.trim()) return []
      const target = projects.notes?.[index]
      return [target ? { label: label.trim(), target } : { label: label.trim() }]
    })
    if (task.projects.length) keep('projects')
  }
  return task
}

/** Whether `today` is among a task's completed days. */
export function completedOn(task: Pick<TaskNote, 'completed'>, today: string): boolean {
  return task.completed.includes(today)
}

/**
 * How the due day is marked. A task is done for the mark when its status is `done` or `cancelled`,
 * or, for one that recurs, when today is among its completed days; a done one is never marked.
 */
export function taskDueState(task: TaskNote, today: string): 'overdue' | 'today' | null {
  if (!task.due) return null
  const status = (task.status || '').toLowerCase()
  const finished = status === 'done' || status === 'cancelled' || (task.recurrence !== undefined && completedOn(task, today))
  return dueState({ status: finished ? 'done' : 'todo', due: task.due.day }, today)
}
