/**
 * The rules of a task line: the box each status shows and the chips of its fields.
 *
 * @module
 */
import { repeatNotRead, tickable } from '../../markdown/segments'
import { dueState } from '../../markdown/task-fields'
import type { Task, TaskPriority, TaskStatus } from '../../markdown/types'
import { text } from '../state'

/** The box each task status shows. */
export const TASK_BOXES: Record<TaskStatus, string> = { todo: '⬜', done: '✅', cancelled: '❌', doing: '🔄' }

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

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
