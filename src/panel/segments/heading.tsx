/**
 * A heading segment, with the line in its section's color.
 *
 * @module
 */
import { Box, env, Heading, Image, Markdown, read, Row, Text } from 'orca'
import { sectionColor } from '../../markdown/sections'
import type { Segment } from '../../markdown/types'
import { ruleSources, sectionLines, swatchSources } from '../state'
import { alignedMarkdown } from '../rules/views'
import { Runs } from './runs'

/**
 * A heading's text at its level. Plain, it is Orca's Heading (a `####` the small semibold text), so it
 * can be copied and follows Orca's font. With marks it keeps them: as runs when it links to a note or a
 * file (those can be pressed; Orca's Text has no italics, so those read as plain, as in a paragraph), else
 * as Orca's Markdown, which shows emphasis, strikethrough, code and web links. Either way it is as wide as
 * its text and nothing more, so the line under it still is.
 */
function HeadingText(segment: Extract<Segment, { kind: 'heading' }>) {
  if (segment.runs) return Runs(segment.runs, segment.level)
  if (segment.styled) return <Markdown content={segment.markdown} />
  return segment.level === 4 ? <Text size="sm" weight="semibold">{segment.text}</Text> : <Heading level={segment.level}>{segment.text}</Heading>
}

/**
 * A heading, drawn by the Markdown viewer (its sizes read best), with room around it; a `##`
 * section also opens with a rule, so each section stands apart from the one before.
 */
export function HeadingView(segment: Extract<Segment, { kind: 'heading' }>, section: number) {
  if (segment.level === 1) {
    if (!segment.runs) return <Markdown content={alignedMarkdown(segment.markdown, segment.align)} />
    return <Row justify={segment.align === 'center' ? 'center' : segment.align === 'right' ? 'end' : 'start'}>{HeadingText(segment)}</Row>
  }
  const color = sectionColor(section, env.theme.colorScheme === 'light' ? 'light' : 'dark')
  // With the lines turned off, the headings keep their room and the band, in no color.
  const lines = read(sectionLines)
  // Subsections carry their section's color as a line under them, as long as their text, so
  // they stand apart from the lists around them and still read as its. The text is Orca's own,
  // in the font Orca is set to, and nothing measures it: a box in a row is as wide as what it
  // holds, the heading, and the line fills that box. The line is one pixel of the color,
  // stretched; its box is 3 pixels tall and Orca's Image clips to it, round at the ends.
  if (segment.level === 3 || segment.level === 4) {
    const swatch = lines ? read(swatchSources)[color] : undefined
    return (
      <Box paddingY={segment.level === 3 ? 'sm' : 'xs'}>
        <Row justify={segment.align === 'center' ? 'center' : segment.align === 'right' ? 'end' : 'start'}>
          <Box gap="xs">
            {HeadingText(segment)}
            {swatch ? (
              <Box height={segment.level === 3 ? 3 : 2}>
                <Image src={swatch} alt="" size="full" fit="cover" rounded />
              </Box>
            ) : null}
          </Box>
        </Row>
      </Box>
    )
  }
  // A `##` section opens on a band, with clear room after the section before; inside the band,
  // under the title, a line in the section's own color: Orca's tones are four, so they would
  // repeat from the fifth section on. Orca's Heading carries no margins of its own, so the
  // band's padding spaces the title.
  const rule = lines ? read(ruleSources)[color] : undefined
  return (
    <Box paddingY="lg">
      {/* The line is the band's own bottom edge: no padding around it, and it is drawn with the band's round corners. */}
      <Box background="muted" radius="md">
        <Box paddingX="sm">
          <Box height={6} />
          <Row align="center" justify={segment.align === 'center' ? 'center' : segment.align === 'right' ? 'end' : 'start'}>
            {HeadingText(segment)}
          </Row>
          <Box height={rule ? 4 : 6} />
        </Box>
        {rule ? <Image src={rule} alt="" size="full" fit="contain" /> : null}
      </Box>
    </Box>
  )
}
