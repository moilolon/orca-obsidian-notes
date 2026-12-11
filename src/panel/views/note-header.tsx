/**
 * The head of the open note: where it is, its title, its tags and its properties.
 *
 * @module
 */
import { Badge, Box, Button, Callout, Heading, IconButton, Image, KeyValue, List, ListItem, read, Row, Select, Separator, Spinner, Stack, Text, type OrcaNode } from 'orca'
import { folderCrumbs, splitTitle } from '../../markdown/sections'
import { taskNotePressable } from '../../markdown/task-note-edit'
import type { TaskNote } from '../../markdown/task-note'
import type { Property } from '../../markdown/types'
import { chooseKind, chooseWorkspace, closeSend, dismissNoteNotSent, sendTo, shownKind, toggleSend } from '../actions/agents'
import { completeTaskNote, followLink, togglePropertiesOpen } from '../actions/note'
import { showInTree } from '../actions/navigation'
import { headerProperties, projectLink, runningAgentDescription, runningAgentTitle, taskNoteChips } from '../rules/note-header'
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

/**
 * A task note's fields as chips, in the order of its properties: status, priority, due and
 * scheduled day, recurrence, whether today is among the completed days, contexts and projects.
 * A project that is a link is a small button that opens its note. `day` is the panel's local day.
 */
function TaskChips(task: TaskNote, day: string, links: readonly ResolvedLink[]) {
  const chips: OrcaNode[] = taskNoteChips(task, day).map((chip) => (chip.tone ? <Badge tone={chip.tone}>{chip.label}</Badge> : <Badge>{chip.label}</Badge>))
  for (const project of task.projects) {
    const found = projectLink(project, links)
    chips.push(
      found ? (
        <Button
          variant="outline"
          size="xs"
          icon="link"
          disabled={found.missing}
          tooltip={found.missing ? text('linkMissing') : text('openProject', { name: project.target ?? '' })}
          onPress={() => guarded(() => followLink(found.link))}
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
                title={runningAgentTitle(agent)}
                description={runningAgentDescription(agent)}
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
  // A task note's fields are chips under the title, so they leave the list; a value too long for a row would be cut: it is drawn under the list, whole.
  const { tags, task, others, short, long, lists, attached } = headerProperties(open.properties)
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
                <Button variant="ghost" size="xs" icon={read(propertiesOpen) ? 'collapse' : 'expand'} onPress={togglePropertiesOpen}>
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
            <IconButton icon="close" label={text('sendClose')} variant="ghost" size="xs" onPress={dismissNoteNotSent} />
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
