/**
 * A segment of tasks, each with its box and its fields as chips.
 *
 * @module
 */
import { Badge, Box, Button, Markdown, Row, Stack, Text } from 'orca'
import { taskTickable } from '../../markdown/segments'
import type { Segment } from '../../markdown/types'
import { tickTask } from '../actions/note'
import { TASK_BOXES, taskChips } from '../rules/task-line'
import { guarded, text } from '../state'
import { MarkdownView } from './markdown'
import { TASK_BOX_WIDTH } from './layout'
import { Runs } from './runs'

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
        const fields = task.plain ? [] : taskChips(task, today)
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
