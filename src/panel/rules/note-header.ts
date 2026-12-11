/**
 * The rules of the open note's head: its tones, lists and chips, how a recurrence reads in words, and which properties go where.
 *
 * @module
 */
import { LONG_PROPERTY_CHARS, splitTags } from '../../markdown/front-matter'
import { completedOn, taskDayText, taskDueState, taskNote, type Recurrence, type TaskNote } from '../../markdown/task-note'
import type { Property } from '../../markdown/types'
import type { RunningAgent } from '../../protocol'
import type { MessageKey } from '../i18n'
import { text, type ResolvedLink } from '../state'

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

/** A status's tone: the four Orca-like ones have their own, any other the plain one. */
const STATUS_TONES: Record<string, Tone> = { open: 'accent', 'in-progress': 'warning', done: 'success', cancelled: 'danger' }
/** A priority's tone: one for `highest` and `high`, one for `low` and `lowest`, the plain one for the rest. */
const PRIORITY_TONES: Record<string, Tone> = { highest: 'danger', high: 'danger', low: 'accent', lowest: 'accent' }

const EVERY: Record<'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY', [MessageKey, MessageKey]> = {
  DAILY: ['everyDay', 'everyDays'],
  WEEKLY: ['everyWeek', 'everyWeeks'],
  MONTHLY: ['everyMonth', 'everyMonths'],
  YEARLY: ['everyYear', 'everyYears']
}

/** A tone by a name as written: only a name the table has, never one `Object.prototype` has (`constructor`). */
function toneOf(tones: Record<string, Tone>, name: string): Tone {
  const key = name.toLowerCase()
  return Object.hasOwn(tones, key) ? tones[key] : 'neutral'
}

/** Words as a list: `a`, `a and b`, `a, b and c`, with the "and" of the person's language. */
function listOf(items: readonly string[]): string {
  return items.length < 2 ? items.join('') : text('listAnd', { list: items.slice(0, -1).join(', '), last: items[items.length - 1] })
}

/** A recurrence in words, in the person's language; a rule the reader does not know, as written. */
function recurrenceText(recurrence: Recurrence): string {
  if (recurrence.kind === 'raw') return text('repeats', { rule: recurrence.rule })
  const [one, many] = EVERY[recurrence.frequency]
  const parts = [recurrence.interval === 1 ? text(one) : text(many, { count: recurrence.interval })]
  if (recurrence.weekdays.length) parts.push(text('onWeekdays', { days: listOf(recurrence.weekdays.map((day) => text(`day${day}` as MessageKey))) }))
  if (recurrence.monthDays.length) parts.push(text(recurrence.monthDays.length === 1 ? 'onMonthDay' : 'onMonthDays', { days: listOf(recurrence.monthDays.map(String)) }))
  return text('repeatsWords', { parts: parts.join(', ') })
}

/** One chip of a task note's head; a chip with no tone is the plain one. */
export type TaskNoteChip = { label: string; tone?: Tone }

/**
 * A task note's fields as chips, in the order of its properties: status, priority, due and
 * scheduled day, recurrence, whether today is among the completed days, and contexts. Its projects
 * follow as links (`projectLink`). `day` is the panel's local day.
 */
export function taskNoteChips(task: TaskNote, day: string): TaskNoteChip[] {
  const chips: TaskNoteChip[] = []
  if (task.status) chips.push({ label: task.status, tone: toneOf(STATUS_TONES, task.status) })
  if (task.priority) chips.push({ label: task.priority, tone: toneOf(PRIORITY_TONES, task.priority) })
  if (task.due) {
    const state = taskDueState(task, day)
    const when = taskDayText(task.due)
    if (state === 'overdue') chips.push({ label: text('dueOverdue', { day: when }), tone: 'danger' })
    else if (state === 'today') chips.push({ label: task.due.time ? text('dueTodayAt', { time: task.due.time }) : text('dueToday'), tone: 'warning' })
    else chips.push({ label: text('dueOn', { day: when }) })
  }
  if (task.scheduled) chips.push({ label: text('scheduledOn', { day: taskDayText(task.scheduled) }) })
  if (task.recurrence) {
    chips.push({ label: recurrenceText(task.recurrence) })
    chips.push(completedOn(task, day) ? { label: text('doneToday'), tone: 'success' } : { label: text('notDoneToday') })
  }
  for (const context of task.contexts) chips.push({ label: context })
  return chips
}

/**
 * A project of a task note as a link in the text: resolved when the note was read, and drawn but
 * not pressable (`missing`) when it leads to no note. `link` is what following it takes.
 */
export function projectLink(project: TaskNote['projects'][number], links: readonly ResolvedLink[]): { link: ResolvedLink; missing: boolean } | null {
  const { target } = project
  if (!target) return null
  const found = links.find((candidate) => candidate.target.toLowerCase() === target.toLowerCase())
  return { link: found || { label: project.label, target }, missing: found?.path === null }
}

/** What a running agent's row says under its title: its kind and workspace, and that it works when it does. */
export function runningAgentDescription(agent: RunningAgent): string {
  return `${text('sendRunningAgent', { agent: agent.agent || text('sendAnAgent'), workspace: agent.workspace })}${agent.state === 'working' ? ` · ${text('sendWorkingMark')}` : ''}`
}

/** A running agent's row title. */
export function runningAgentTitle(agent: RunningAgent): string {
  return agent.title || agent.agent || text('sendAnAgent')
}

/** How the open note's properties are shown in its head. */
export type HeaderProperties = {
  tags: string[]
  /** The note as a task note, or null. Its fields are chips, so they leave the list. */
  task: TaskNote | null
  others: Property[]
  /** A value that fits a row of the list. */
  short: Property[]
  /** A value too long for a row of the list would be cut: it is drawn under the list, whole. */
  long: Property[]
  /** The long ones that are lists of values. */
  lists: Property[]
  /** A property that links to files (attachments): rows that open them, under the list. */
  attached: Property[]
}

/** Which of the open note's properties go in the head's list, which under it, and which are its tags or its task's chips. */
export function headerProperties(properties: Property[]): HeaderProperties {
  const split = splitTags(properties)
  const task = taskNote(properties)
  const others = task ? split.others.filter((property) => !task.shown.includes(property.label.trim().toLowerCase())) : split.others
  const long = others.filter((property) => !property.files && property.value.length > LONG_PROPERTY_CHARS)
  return {
    tags: split.tags,
    task,
    others,
    short: others.filter((property) => !property.files && property.value.length <= LONG_PROPERTY_CHARS),
    long,
    lists: long.filter((property) => property.values.length > 1),
    attached: others.filter((property) => property.files)
  }
}
