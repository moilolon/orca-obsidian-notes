/**
 * The head of the open note: where it is, its title, its tags and its properties.
 *
 * @module
 */
import { Badge, Box, Button, Callout, Heading, IconButton, Image, KeyValue, List, ListItem, read, Row, Select, Separator, set, Spinner, Stack, Text, type OrcaNode } from 'orca'
import { LONG_PROPERTY_CHARS, splitTags } from '../../markdown/front-matter'
import { folderCrumbs, splitTitle } from '../../markdown/sections'
import { taskNotePressable } from '../../markdown/task-note-edit'
import { completedOn, taskDayText, taskDueState, taskNote, type Recurrence, type TaskNote } from '../../markdown/task-note'
import type { Property } from '../../markdown/types'
import { chooseKind, chooseWorkspace, closeSend, sendTo, shownKind, toggleSend } from '../actions/agents'
import { completeTaskNote, followLink } from '../actions/note'
import { showInTree } from '../actions/navigation'
import type { MessageKey } from '../i18n'
import { FilesView } from '../segments/files'
import { agentTargets, folderName, guarded, imageSources, noteNotSent, propertiesOpen, sendError, sendFor, sendKey, sendWorkspace, sending, text, today, vault, type OpenNote, type ResolvedLink } from '../state'
import { SectionHeader, TagChip } from '../ui'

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

/**
 * A task note's fields as chips, in the order of its properties: status, priority, due and
 * scheduled day, recurrence, whether today is among the completed days, contexts and projects.
 * A project that is a link is a small button that opens its note. `day` is the panel's local day.
 */
function TaskChips(task: TaskNote, day: string, links: readonly ResolvedLink[]) {
  const chips: OrcaNode[] = []
  if (task.status) chips.push(<Badge tone={toneOf(STATUS_TONES, task.status)}>{task.status}</Badge>)
  if (task.priority) chips.push(<Badge tone={toneOf(PRIORITY_TONES, task.priority)}>{task.priority}</Badge>)
  if (task.due) {
    const state = taskDueState(task, day)
    const when = taskDayText(task.due)
    if (state === 'overdue') chips.push(<Badge tone="danger">{text('dueOverdue', { day: when })}</Badge>)
    else if (state === 'today') chips.push(<Badge tone="warning">{task.due.time ? text('dueTodayAt', { time: task.due.time }) : text('dueToday')}</Badge>)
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
    // As a link in the text: resolved when the note was read, and drawn but not pressable when it leads to no note.
    const link = target ? links.find((found) => found.target.toLowerCase() === target.toLowerCase()) : undefined
    const missing = link?.path === null
    chips.push(
      target ? (
        <Button
          variant="outline"
          size="xs"
          icon="link"
          disabled={missing}
          tooltip={missing ? text('linkMissing') : text('openProject', { name: target })}
          onPress={() => guarded(() => followLink(link || { label: project.label, target }))}
        >
          {project.label}
        </Button>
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
 * The control that completes a task note, or undoes that: only for a note whose front matter the
 * worker can change (`taskNotePressable`, the same answer it checks). The undo says it sets the
 * status to open, since the note no longer says what it was before.
 */
function TaskControl(open: OpenNote) {
  const press = taskNotePressable(open.frontMatter, open.onlyLf)
  if (!press) return null
  const label = text(press === 'complete' ? 'completeTaskNote' : 'reopenTaskNote')
  return (
    <Row gap="xs">
      <Button variant="outline" size="xs" icon={press === 'complete' ? 'check' : 'refresh'} tooltip={label} onPress={() => guarded(() => completeTaskNote(press === 'complete'))}>
        {label}
      </Button>
    </Row>
  )
}

/**
 * The send to an agent, under the title while it is open: two groups under small heads, the
 * running agents of this machine as rows and the new agent's selectors and button. A press on a
 * row or on the button sends at once; picking a kind or a workspace sends nothing.
 */
function SendPanel() {
  const targets = read(agentTargets)
  const busy = read(sending)
  const header = (
    <Row gap="sm" align="center" justify="between">
      {/* Below the note's title: plain weight, the small size. */}
      <Text size="sm">{text('sendTitle')}</Text>
      <IconButton icon="close" label={text('sendClose')} variant="ghost" size="xs" onPress={closeSend} />
    </Row>
  )
  if (!targets) {
    return (
      <Stack gap="sm">
        <Separator />
        {Card(
          <Stack gap="sm">
            {header}
            <Spinner label={text('sendLooking')} />
          </Stack>
        )}
      </Stack>
    )
  }
  const workspace = read(sendWorkspace)
  const kind = shownKind(targets.kinds)
  return (
    // A rule under the note's title, then the menu as a card of its own with its padding, so it
    // does not read as part of the title. Inside, a larger gap between the groups (round their
    // rule) and between the fields and the button than the small one between a head and its content.
    <Stack gap="sm">
      <Separator />
      {Card(
    <Stack gap="md">
      {header}
      {read(sendError) ? <Callout tone="danger">{read(sendError)}</Callout> : null}
      {busy ? <Spinner label={text('sendSending')} /> : null}
      {/* Each group is a small-capital head over what belongs to it, and a rule sets the two apart. */}
      <Stack gap="xs">
        {SectionHeader(text('sendRunningHead'), targets.running.length)}
        {targets.shellPath ? <Text muted size="xs">{text('sendShellPath')}</Text> : null}
        {targets.oldHost ? <Text muted size="xs">{text('sendOldHost')}</Text> : null}
        {!targets.shellPath && !targets.oldHost && !targets.running.length ? <Text muted size="xs">{text('sendNoRunning')}</Text> : null}
        {targets.running.length ? (
          // A hairline on the card's own surface, so the rows read as pressable, and secondary to Start.
          <Box border radius="md" background="card">
          <List label={text('sendRunningHead')}>
            {/* The row is the button: the agent's title, then its kind and workspace, and that it works when it does. */}
            {targets.running.map((agent) => (
              <ListItem
                icon="terminal"
                title={agent.title || agent.agent || text('sendAnAgent')}
                description={`${text('sendRunningAgent', { agent: agent.agent || text('sendAnAgent'), workspace: agent.workspace })}${agent.state === 'working' ? ` · ${text('sendWorkingMark')}` : ''}`}
                disabled={busy}
                onPress={() => guarded(() => sendTo({ kind: 'running', terminalId: agent.terminalId, workspaceId: agent.workspaceId }))}
              />
            ))}
          </List>
          </Box>
        ) : null}
      </Stack>
      <Separator />
      <Stack gap="md">
        <Stack gap="xs">
        {SectionHeader(text('sendNewHead'))}
        {targets.workspaces.length ? (
          // The kind first, the workspace beside it: in a narrow panel the second goes under. Each
          // has a small muted label of ours, lighter than the group's head; the Select's own (larger)
          // one is not drawn and stays for screen readers.
          <Box direction="row" gap="xs" wrap>
            <Box grow minWidth={120}>
              <Text muted size="xs">{text('sendKind')}</Text>
              <Select
                label={text('sendKind')}
                labelHidden
                value={kind ?? undefined}
                options={targets.kinds.map((name) => ({ value: name, label: name }))}
                disabled={busy}
                onChange={chooseKind}
              />
            </Box>
            <Box grow minWidth={120}>
              <Text muted size="xs">{text('sendWorkspace')}</Text>
              <Select
                label={text('sendWorkspace')}
                labelHidden
                value={workspace ?? undefined}
                placeholder={text('sendWorkspace')}
                options={targets.workspaces.map((w) => ({ value: w.id, label: w.name }))}
                disabled={busy}
                onChange={chooseWorkspace}
              />
            </Box>
          </Box>
        ) : (
          <Text muted size="xs">{text('sendNoWorkspace')}</Text>
        )}
        </Stack>
        <Row gap="xs">
          {/* The menu's one primary action: filled and in the accent, so it stands out on the card. */}
          <Button
            variant="solid"
            tone="accent"
            size="xs"
            icon="agent"
            disabled={busy || workspace === null || kind === null}
            onPress={() => {
              if (workspace !== null && kind !== null) guarded(() => sendTo({ kind: 'new', agent: kind, workspaceId: workspace }))
            }}
          >
            {text('sendNewAgent', { agent: kind ?? '' })}
          </Button>
        </Row>
      </Stack>
    </Stack>
      )}
    </Stack>
  )
}

/** The menu's own block: a muted card with a hairline and its padding, apart from the note's title above. */
function Card(children: OrcaNode) {
  return (
    <Box border radius="md" background="muted" padding="sm">
      {children}
    </Box>
  )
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
            <Row gap="xs" align="center" wrap>
              <IconButton icon="agent" label={text('sendToAgent')} tooltip={text('sendToAgent')} variant="ghost" size="xs" onPress={() => guarded(toggleSend)} />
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
          {task ? TaskChips(task, read(today), open.links) : null}
          {task ? TaskControl(open) : null}
        </Stack>
        {read(noteNotSent) === sendKey(open.path) ? (
          // A new agent started and never got the note: said here, since the menu closed on the send.
          <Row gap="xs" align="start">
            <Box grow minWidth={0}><Callout tone="danger">{text('agentStartedWithoutNote')}</Callout></Box>
            <IconButton icon="close" label={text('sendClose')} variant="ghost" size="xs" onPress={() => set(noteNotSent, '')} />
          </Row>
        ) : null}
        {read(sendFor) === sendKey(open.path) ? SendPanel() : null}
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
