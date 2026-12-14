/**
 * One segment of a note, drawn by the module of its kind.
 *
 * A new kind of segment is a new file beside this one and a line here.
 *
 * @module
 */
import { Box, Callout, Collapsible, IconButton, Markdown, read, Stack, type OrcaNode } from 'orca'
import { layoutOf, type Layout } from '../../markdown/sections'
import type { CalloutSegment, Segment } from '../../markdown/types'
import { setFold } from '../actions/note'
import { folds, text, today } from '../state'
import { BadgesView } from './badges'
import { DiagramView } from './diagram'
import { FilesView } from './files'
import { HeadingView } from './heading'
import { ImageView } from './image'
import { MarkdownView } from './markdown'
import { ListView, Runs } from './runs'
import { TasksView } from './tasks'

/**
 * What a `<details>` block folds with: Orca's Collapsible, open as the person left it under `key` (`layoutOf`) or else as the note has it. The
 * panel keeps the state (`folds`), so a redraw of the note, a task ticked in it, leaves it as it was.
 */
function Fold(key: string, title: string, startsOpen: boolean, children: OrcaNode) {
  return (
    <Collapsible title={title} open={read(folds)[key] ?? startsOpen} onChange={(open) => setFold(key, open)}>
      <Stack gap="sm">{children}</Stack>
    </Collapsible>
  )
}

/**
 * A callout: its text, then each callout inside it with the text that follows that one. One that folds
 * (`[!note]-`, `[!note]+`) is a row (Box, direction row) of the plain Callout (its own icon, tone and title, and its
 * body only when open) that grows and shrinks, and beside it a ghost IconButton at the right of the title row. Orca's
 * Callout draws a string title and holds no control on its row, and one given no title draws a title of its own, so
 * neither a Collapsible in it nor a title-less Callout gives the plain row. The button shows whether it is open
 * (`collapse` open, `expand` closed), carries "Hide" or "Show" for screen readers and presses `setFold`.
 */
function CalloutView(segment: CalloutSegment, layout: Layout) {
  const body = [
    segment.text ? <Markdown content={segment.text} /> : null,
    (segment.nested || []).map((inner) => [CalloutView(inner.callout, layout), inner.text ? <Markdown content={inner.text} /> : null])
  ]
  if (!segment.fold) return <Callout tone={segment.tone} title={segment.title}>{body}</Callout>
  const key = layout.keys.get(segment)!
  const open = read(folds)[key] ?? segment.fold === 'open'
  const label = text(open ? 'foldHide' : 'foldShow')
  return (
    <Box direction="row" gap="xs" align="start">
      <Box grow shrink>
        <Callout tone={segment.tone} title={segment.title}>{open ? body : null}</Callout>
      </Box>
      <IconButton icon={open ? 'collapse' : 'expand'} label={label} tooltip={label} variant="ghost" size="xs" onPress={() => setFold(key, !open)} />
    </Box>
  )
}

/** `layout` is the note's (`layoutOf` its body): the section of what a fold holds and what each fold is remembered by. Without it, the segment is read alone. */
export function SegmentView(segment: Segment, section: number, layout: Layout = layoutOf([segment])): OrcaNode {
  if (segment.kind === 'fold') return Fold(layout.keys.get(segment)!, segment.title || text('details'), segment.open, segment.segments.map((inner) => SegmentView(inner, layout.sections.get(inner) ?? section, layout)))
  if (segment.kind === 'rich') return Runs(segment.runs)
  if (segment.kind === 'list') return ListView(segment)
  if (segment.kind === 'markdown') return MarkdownView(segment)
  if (segment.kind === 'badges') return BadgesView(segment)
  if (segment.kind === 'files') return FilesView(segment)
  if (segment.kind === 'image') return ImageView(segment)
  if (segment.kind === 'diagram') return DiagramView(segment)
  if (segment.kind === 'tasks') return TasksView(segment, read(today))
  if (segment.kind === 'heading') return HeadingView(segment, section)
  return CalloutView(segment, layout)
}
