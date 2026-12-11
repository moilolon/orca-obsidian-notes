/**
 * A segment of tasks, each with its box and its fields as chips.
 *
 * @module
 */
import { Badge, Box, Button, Markdown, Row, Stack, Text } from 'orca'
import { repeatNotRead, taskTickable, tickable } from '../../markdown/segments'
import { dueState } from '../../markdown/task-fields'
import type { Segment, Task, TaskPriority, TaskStatus } from '../../markdown/types'
import { tickTask } from '../actions/note'
import { guarded, text } from '../state'
import { MarkdownView } from './markdown'
import { TASK_BOX_WIDTH } from './layout'
import { Runs } from './runs'

/** The box each task status shows. */
const TASK_BOXES: Record<TaskStatus, string> = { todo: '⬜', done: '✅', cancelled: '❌', doing: '🔄' }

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
function chips(task: Task, today: string): { label: string; tone: Tone }[] {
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

/**
 * Tasks a line each: the box in a column as wide as a list bullet's, the text beside it, nested
 * tasks one column further in, and the fields under the text as chips. Done and cancelled tasks
 * are struck through, as Obsidian shows them. A numbered task has its marker as written before the box,
 * as muted text, and an item of its list that is no task has the marker and its text and no box.
 * `today` is the panel's local day.
 */
export function TasksView(segment: Extract<Segment, { kind: 'tasks' }>, today: string) {
  return (
    <Stack gap="xs">
      {segment.items.map((task) => {
        const fields = task.plain ? [] : chips(task, today)
        return (
          <Box direction="row" align="start">
            {task.level ? <Box width={task.level * TASK_BOX_WIDTH} shrink={false} /> : null}
            {task.marker !== undefined ? (
              <Box shrink={false} align="center">
                <Text muted>{task.marker}</Text>
              </Box>
            ) : null}
            <Box width={TASK_BOX_WIDTH} shrink={false} align="center">
              {task.plain ? null : taskTickable(task) ? (
                <Button variant="ghost" size="xs" tooltip={text(task.status === 'done' ? 'untickTask' : 'tickTask')} onPress={() => guarded(() => tickTask(task, task.status !== 'done'))}>
                  {TASK_BOXES[task.status]}
                </Button>
              ) : (
                <Text>{TASK_BOXES[task.status]}</Text>
              )}
            </Box>
            <Box grow>
              <Stack gap="xs">
                {task.runs ? Runs(task.runs) : task.images ? MarkdownView({ kind: 'markdown', text: task.text, images: task.images }) : null}
                {task.runs || task.images ? null : task.text ? <Markdown content={task.status === 'done' || task.status === 'cancelled' ? `~~${task.text}~~` : task.text} /> : null}
                {fields.length ? (
                  <Row gap="xs" wrap>
                    {fields.map((field) => (
                      <Badge tone={field.tone}>{field.label}</Badge>
                    ))}
                  </Row>
                ) : null}
              </Stack>
            </Box>
          </Box>
        )
      })}
    </Stack>
  )
}
