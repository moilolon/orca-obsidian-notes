/**
 * The reading view: the open note, then what it links to and what links to it.
 *
 * @module
 */
import { Box, EmptyState, env, List, ListItem, read, Separator, Stack } from 'orca'
import { layoutOf, sectionColor, splitTitle } from '../../markdown/sections'
import { allSegments } from '../../markdown/segments'
import { loadRules, loadSwatches } from '../actions/note'
import { openNote } from '../actions/note'
import { FileItem, LinkItem } from '../segments/files'
import { SegmentView } from '../segments/segment'
import { backlinks, guarded, note, sectionLines, text } from '../state'
import { SectionHeader } from '../ui'
import { NoteHeader } from './note-header'

export function ReadingView() {
  const open = read(note)
  if (!open) return <EmptyState icon="file-text" title={text('chooseNoteTitle')} description={text('chooseNoteDescription')} />
  const linkedFrom = read(backlinks) || []
  return (
    <Stack gap="sm">
      {NoteHeader(open)}
      {(() => {
        const { body } = splitTitle(open.segments, open.title)
        const layout = layoutOf(body)
        const tones = body.map((segment) => layout.sections.get(segment)!)
        // Every section's line, in this theme's colors, asked for at once.
        const scheme = env.theme.colorScheme === 'light' ? 'light' : 'dark'
        if (read(sectionLines)) {
          void loadRules([...new Set(layout.sections.values())].map((section) => sectionColor(section, scheme)))
          void loadSwatches([...new Set(allSegments(body).flatMap((inner) => (inner.kind === 'heading' && inner.level > 2 ? [sectionColor(layout.sections.get(inner)!, scheme)] : [])))])
        }
        return body.map((segment, index) => SegmentView(segment, tones[index], layout))
      })()}
      {open.links.length || open.files.length || linkedFrom.length ? (
        // Apart from the note: a rule and room above, then a section each, as Orca's sidebars list.
        <Box paddingY="md">
          <Stack gap="sm">
            <Separator />
            {open.links.length ? (
              <Stack gap="none">
                {SectionHeader(text('links'), open.links.length)}
                <List label={text('links')}>{open.links.map(LinkItem)}</List>
              </Stack>
            ) : null}
            {open.files.length ? (
              <Stack gap="none">
                {SectionHeader(text('files'), open.files.length)}
                <List label={text('files')}>{open.files.map(FileItem)}</List>
              </Stack>
            ) : null}
            {linkedFrom.length ? (
              <Stack gap="none">
                {SectionHeader(text('backlinks'), linkedFrom.length)}
                <List label={text('backlinks')}>
                  {linkedFrom.map((hit) => (
                    <ListItem title={hit.name} description={hit.path} icon="file-text" onPress={() => guarded(() => openNote(hit.path))} />
                  ))}
                </List>
              </Stack>
            ) : null}
          </Stack>
        </Box>
      ) : null}
    </Stack>
  )
}
