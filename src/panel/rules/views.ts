/**
 * The rules of the views that read a note and search: how segments line up, results by folder, the tags to pick from, a task's chips and boxes, the open note's head, and how a link is found.
 *
 * @module
 */
import { LONG_PROPERTY_CHARS, splitTags } from '../../markdown/front-matter'
import { noteKey } from '../../markdown/links'
import { repeatNotRead, tickable } from '../../markdown/segments'
import { dueState } from '../../markdown/task-fields'
import { completedOn, taskDayText, taskDueState, taskNote, type Recurrence, type TaskNote } from '../../markdown/task-note'
import type { Align, Property, Task, TaskPriority, TaskStatus } from '../../markdown/types'
import type { NoteFile, RunningAgent } from '../../protocol'
import type { MessageKey } from '../i18n'
import { folderName, text, type ResolvedLink } from '../state'

/** Markdown lined up as its HTML block says: Orca's Markdown keeps a `<div align>`. */
export function alignedMarkdown(content: string, align: Align | undefined): string {
  return align ? `<div align="${align}">\n\n${content}\n\n</div>` : content
}

/**
 * Orca's image size closest to a width in CSS pixels (xs 48, sm 96, md 160, lg 256); the whole
 * panel when there is none or it is wider.
 */
export function imageSize(width: number | undefined): 'xs' | 'sm' | 'md' | 'lg' | 'full' {
  if (!width) return 'full'
  if (width <= 64) return 'xs'
  if (width <= 120) return 'sm'
  if (width <= 200) return 'md'
  if (width <= 320) return 'lg'
  return 'full'
}

/** The folder a note sits in, for a search hit; the vault's name for a note at its root. */
export function folderOf(path: string, vault: string): string {
  return path.split('/').slice(0, -1).join(' / ') || folderName(vault)
}

/** The search hits by the folder they sit in, folders in the order their first hit came. */
export function byFolder(hits: readonly NoteFile[], vault: string): { folder: string; hits: NoteFile[] }[] {
  const groups = new Map<string, NoteFile[]>()
  for (const hit of hits) {
    const folder = folderOf(hit.path, vault)
    groups.set(folder, [...(groups.get(folder) || []), hit])
  }
  return [...groups].map(([folder, list]) => ({ folder, hits: list }))
}

/** The notes read last, the open one left out: where a search often starts. */
export function recentNotes(recent: readonly string[], open: string | undefined): string[] {
  return recent.filter((path) => path !== open).slice(0, 5)
}

export type TagCount = { tag: string; count: number }

/**
 * The vault's tags to pick from, so one can be found among many: as the person types, only those
 * that hold what is typed, with or without its `#`. `initials` has them from A to Z, a row per
 * initial (in `locale`'s capitals).
 */
export function pickableTags(tags: readonly TagCount[], typed: string, locale: string): { matching: TagCount[]; initials: Map<string, TagCount[]> } {
  const wanted = typed.trim().toLowerCase().replace(/^#/, '')
  const matching = wanted ? tags.filter(({ tag }) => tag.includes(wanted)) : [...tags]
  const initials = new Map<string, TagCount[]>()
  for (const item of [...matching].sort((a, b) => a.tag.localeCompare(b.tag))) {
    const initial = (item.tag[0] || '').toLocaleUpperCase(locale)
    initials.set(initial, [...(initials.get(initial) || []), item])
  }
  return { matching, initials }
}

/** The box each task status shows. */
export const TASK_BOXES: Record<TaskStatus, string> = { todo: '⬜', done: '✅', cancelled: '❌', doing: '🔄' }

/** A priority's words, and its tone: Orca's four tones cannot tell five levels apart, so the chip names it. */
const PRIORITIES: Record<TaskPriority, { label: 'priorityHighest' | 'priorityHigh' | 'priorityMedium' | 'priorityLow' | 'priorityLowest'; tone: Tone }> = {
  highest: { label: 'priorityHighest', tone: 'danger' },
  high: { label: 'priorityHigh', tone: 'warning' },
  medium: { label: 'priorityMedium', tone: 'accent' },
  low: { label: 'priorityLow', tone: 'neutral' },
  lowest: { label: 'priorityLowest', tone: 'neutral' }
}

/** The chips of a task's fields, in the order the Tasks plugin writes them; `today` marks the due one. */
export function taskChips(task: Task, today: string): { label: string; tone: Tone }[] {
  const out: { label: string; tone: Tone }[] = []
  if (task.priority) out.push({ label: text(PRIORITIES[task.priority].label), tone: PRIORITIES[task.priority].tone })
  const unread = repeatNotRead(task)
  if (task.recurrence) out.push({ label: text(unread ? 'repeatsNotRead' : 'repeats', { rule: task.recurrence }), tone: 'neutral' })
  else if (unread) out.push({ label: text('repeatsUnread'), tone: 'neutral' })
  // A numbered task that recurs, in a list that cannot be renumbered: why its box cannot be pressed, when the list is the only reason (its fields and rule would let it).
  if (task.renumber === false && task.recurrence !== undefined && task.status === 'todo' && task.raw !== undefined && tickable(task.raw)) out.push({ label: text('renumberHeld'), tone: 'neutral' })
  if (task.start) out.push({ label: text('startsOn', { day: task.start }), tone: 'neutral' })
  if (task.scheduled) out.push({ label: text('scheduledOn', { day: task.scheduled }), tone: 'neutral' })
  if (task.due) {
    const state = dueState(task, today)
    if (state === 'overdue') out.push({ label: text('dueOverdue', { day: task.due }), tone: 'danger' })
    else if (state === 'today') out.push({ label: text('dueToday'), tone: 'warning' })
    else out.push({ label: text('dueOn', { day: task.due }), tone: 'neutral' })
  }
  // A done task's box is already a ✅: the chip gives the day, once.
  if (task.done) out.push({ label: text('doneOn', { day: task.done }), tone: 'success' })
  return out
}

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

/** Words as a list: `a`, `a and b`, `a, b and c`, with the separator and the "and" of the person's language. */
function listOf(items: readonly string[]): string {
  return items.length < 2 ? items.join('') : text('listAnd', { list: items.slice(0, -1).join(text('listSeparator')), last: items[items.length - 1] })
}

/** A recurrence in words, in the person's language; a rule the reader does not know, as written. */
function recurrenceText(recurrence: Recurrence): string {
  if (recurrence.kind === 'raw') return text('repeats', { rule: recurrence.rule })
  const [one, many] = EVERY[recurrence.frequency]
  const parts = [recurrence.interval === 1 ? text(one) : text(many, { count: recurrence.interval })]
  if (recurrence.weekdays.length) parts.push(text('onWeekdays', { days: listOf(recurrence.weekdays.map((day) => text(`day${day}` as MessageKey))) }))
  if (recurrence.monthDays.length) parts.push(text(recurrence.monthDays.length === 1 ? 'onMonthDay' : 'onMonthDays', { days: listOf(recurrence.monthDays.map(String)) }))
  return text('repeatsWords', { parts: parts.join(text('partsSeparator')) })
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
  const found = findLink(links, target, true)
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

/**
 * The link of a note whose target is `target`, however its case; undefined when the note has none. A
 * note linked as `Note`, `Note.md` or both is listed once (`noteKey`), so a run finds its link by that key:
 * `notes` is true for notes, and false for files, which are found by their whole name.
 */
export function findLink(links: readonly ResolvedLink[] | undefined, target: string, notes: boolean = false): ResolvedLink | undefined {
  const key = notes ? noteKey : (name: string) => name.toLowerCase()
  return links?.find((link) => key(link.target) === key(target))
}

/** The link a file on a line of its own resolved to, as the note was read; the item itself, keyed by its place, when it has none. */
export function placedLink<T extends { target: string }>(placed: readonly ResolvedLink[], item: T, index: number): ResolvedLink | (T & { key: number }) {
  return placed.find((link) => link.target === item.target) || { ...item, key: index }
}
