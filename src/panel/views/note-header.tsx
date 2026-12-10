/**
 * The head of the open note: where it is, its title, its tags and its properties.
 *
 * @module
 */
import { Badge, Box, Button, Heading, IconButton, Image, KeyValue, read, Row, Separator, set, Stack, Text, type OrcaNode } from 'orca'
import { LONG_PROPERTY_CHARS, splitTags } from '../../markdown/front-matter'
import { folderCrumbs, splitTitle } from '../../markdown/sections'
import { completedOn, taskDayText, taskDueState, taskNote, type Recurrence, type TaskNote } from '../../markdown/task-note'
import type { Property } from '../../markdown/types'
import { followLink } from '../actions/note'
import { showInTree } from '../actions/navigation'
import type { MessageKey } from '../i18n'
import { FilesView } from '../segments/files'
import { folderName, guarded, imageSources, propertiesOpen, text, today, vault, type OpenNote } from '../state'
import { TagChip } from '../ui'

/**
 * The files a property links to, a row each that opens it, under the list of properties: its
 * row there holds how many they are. `named` says whose they are, when several groups follow.
 */
function FileProperty(property: Property, named: boolean) {
  return (
    <Stack gap="none">
      {named ? <Text muted size="sm">{property.label}</Text> : null}
      {FilesView({ kind: 'files', items: property.files || [] })}
    </Stack>
  )
}

/**
 * A long list's values, as badges that wrap, under the list of properties: its row there
 * holds how many they are. `named` says whose they are, when several long lists follow.
 */
function LongList(property: Property, named: boolean) {
  return (
    <Stack gap="xs">
      {named ? <Text muted size="sm">{property.label}</Text> : null}
      <Row gap="xs" wrap>
        {property.values.map((value) => (
          <Badge>{value}</Badge>
        ))}
      </Row>
    </Stack>
  )
}

/** A single text too long for a row: its name, then all of it. */
function LongText(property: Property) {
  return (
    <Stack gap="xs">
      <Text muted size="sm">{property.label}</Text>
      <Text size="sm">{property.value}</Text>
    </Stack>
  )
}

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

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

/** A recurrence in words, in the person's language; a rule the reader does not know, as written. */
function recurrenceText(recurrence: Recurrence): string {
  if (recurrence.kind === 'raw') return text('repeats', { rule: recurrence.rule })
  const [one, many] = EVERY[recurrence.frequency]
  const parts = [recurrence.interval === 1 ? text(one) : text(many, { count: recurrence.interval })]
  if (recurrence.weekdays.length) parts.push(text('onWeekdays', { days: recurrence.weekdays.map((day) => text(`day${day}` as MessageKey)).join(', ') }))
  if (recurrence.monthDays.length) parts.push(text('onMonthDays', { days: recurrence.monthDays.join(', ') }))
  return text('repeatsWords', { parts: parts.join(', ') })
}

/**
 * A task note's fields as chips, in the order of its properties: status, priority, due and
 * scheduled day, recurrence, whether today is among the completed days, contexts and projects.
 * A project that is a link is a small button that opens its note. `day` is the panel's local day.
 */
function TaskChips(task: TaskNote, day: string) {
  const chips: OrcaNode[] = []
  if (task.status) chips.push(<Badge tone={STATUS_TONES[task.status.toLowerCase()] || 'neutral'}>{task.status}</Badge>)
  if (task.priority) chips.push(<Badge tone={PRIORITY_TONES[task.priority.toLowerCase()] || 'neutral'}>{task.priority}</Badge>)
  if (task.due) {
    const state = taskDueState(task, day)
    const when = taskDayText(task.due)
    if (state === 'overdue') chips.push(<Badge tone="danger">{text('dueOverdue', { day: when })}</Badge>)
    else if (state === 'today') chips.push(<Badge tone="warning">{task.due.time ? `${text('dueToday')} ${task.due.time}` : text('dueToday')}</Badge>)
    else chips.push(<Badge>{text('dueOn', { day: when })}</Badge>)
  }
  if (task.scheduled) chips.push(<Badge>{text('scheduledOn', { day: taskDayText(task.scheduled) })}</Badge>)
  if (task.recurrence) {
    chips.push(<Badge>{recurrenceText(task.recurrence)}</Badge>)
    chips.push(completedOn(task, day) ? <Badge tone="success">{text('doneToday')}</Badge> : <Badge>{text('notDoneToday')}</Badge>)
  }
  for (const context of task.contexts) chips.push(<Badge>{context}</Badge>)
  for (const project of task.projects) {
    const { target } = project
    chips.push(
      target ? (
        <Button variant="outline" size="xs" tooltip={text('openProject', { name: target })} onPress={() => guarded(() => followLink({ label: project.label, target }))}>{project.label}</Button>
      ) : (
        <Badge>{project.label}</Badge>
      )
    )
  }
  return chips.length ? (
    <Row gap="xs" align="center" wrap>
      {chips}
    </Row>
  ) : null
}

/**
 * The note's head: the folders it sits in, each opening the notes tree there; the title, the
 * opening `#` heading or the file name; the tags as badges; the other properties folded away.
 * A rule sets it apart from the note.
 */
export function NoteHeader(open: OpenNote) {
  const { title, icon, align } = splitTitle(open.segments, open.title)
  const iconSrc = icon ? read(imageSources)[icon] : null
  const split = splitTags(open.properties)
  const { tags } = split
  // A task note's fields are chips under the title, so they leave the list; any other property stays.
  const task = taskNote(open.properties)
  const others = task ? split.others.filter((property) => !task.shown.includes(property.label.trim().toLowerCase())) : split.others
  // A value too long for a row of the list would be cut: it is drawn under the list, whole.
  const short = others.filter((property) => !property.files && property.value.length <= LONG_PROPERTY_CHARS)
  const long = others.filter((property) => !property.files && property.value.length > LONG_PROPERTY_CHARS)
  const lists = long.filter((property) => property.values.length > 1)
  // A property that links to files (attachments): rows that open them, under the list.
  const attached = others.filter((property) => property.files)
  // The folders the note sits in; the vault itself is the icon before them.
  const folders = folderCrumbs(open.path)
  return (
    // A card, as Orca's own sidebars frame an item's details: where the note is, small and
    // muted, over its title and tags; its properties fold away under a rule.
    <Box border radius="md" background="card" paddingX="sm" paddingY="sm">
      <Stack gap="sm">
        <Stack gap="xs">
          {/* Where the note is and, at the right, its tags and the small toggle of its properties
              (not Orca's Collapsible, whose bold title made them look like more): all that matters
              less than the title, small, in one row over it. In a narrow panel they wrap. */}
          <Box direction="row" align="center" gap="sm" wrap>
            <Box grow minWidth={0}>
              {/* One folder icon for the whole path: the vault itself, which opens the tree from the top. After it, each folder a quiet button, like the ones beside it, that opens the tree there. */}
              <Row gap="none" align="center" wrap>
                <IconButton icon="folder" label={folderName(read(vault))} tooltip={folderName(read(vault))} variant="ghost" size="xs" onPress={() => showInTree('')} />
                {folders.map((crumb, index) => [
                  index > 0 ? <Text muted size="xs">›</Text> : null,
                  <Button variant="ghost" size="xs" tooltip={text('showInTree')} onPress={() => showInTree(crumb.path)}>{crumb.label}</Button>
                ])}
              </Row>
            </Box>
            {tags.length || others.length ? (
              <Row gap="xs" align="center" wrap>
                {/* A tag searches for the notes that share it: a button, at the smallest size Orca has, since its Badge cannot be pressed. */}
                {tags.map((tag) => (
                  TagChip(tag, `#${tag}`)
                ))}
                {others.length ? (
                  <Button variant="ghost" size="xs" icon={read(propertiesOpen) ? 'collapse' : 'expand'} onPress={() => set(propertiesOpen, !read(propertiesOpen))}>
                    {text('propertiesCount', { count: others.length })}
                  </Button>
                ) : null}
              </Row>
            ) : null}
          </Box>
          {/* The title, after its icon when it has one, lined up as the note's HTML says. The
              spacer starts it where the folder icon above is drawn, 6 pixels inside its button. */}
          <Box direction="row">
            {align ? null : <Box width={6} shrink={false} />}
            <Box grow minWidth={0}>
              <Row gap="sm" align="center" justify={align === 'center' ? 'center' : align === 'right' ? 'end' : 'start'}>
                {iconSrc ? <Image src={iconSrc} alt="" size="xs" fit="contain" rounded /> : null}
                <Heading level={1}>{title}</Heading>
              </Row>
            </Box>
          </Box>
          {task ? TaskChips(task, read(today)) : null}
        </Stack>
        {others.length && read(propertiesOpen) ? <Separator /> : null}
      {others.length && read(propertiesOpen) ? (
          <Stack gap="sm">
            {/* A long list, or a list of files, keeps its row, last in the list and spaced and lined up like the rest: how many values it has; the values go right under. */}
            {short.length || lists.length || attached.length ? (
              <KeyValue
                label={text('properties')}
                items={[
                  ...short.map(({ label, value }) => ({ label, value })),
                  ...lists.map(({ label, values }) => ({ label, value: String(values.length) })),
                  ...attached.map(({ label, files }) => ({ label, value: String((files || []).length) }))
                ]}
              />
            ) : null}
            {lists.map((property) => LongList(property, lists.length + attached.length > 1))}
            {attached.map((property) => FileProperty(property, lists.length + attached.length > 1))}
            {long.filter((property) => property.values.length <= 1).map(LongText)}
          </Stack>
      ) : null}
      </Stack>
    </Box>
  )
}
