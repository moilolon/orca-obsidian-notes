/**
 * A segment drawn by Orca's Markdown viewer.
 *
 * @module
 */
import { Markdown, read } from 'orca'
import { mapImages } from '../../markdown/images'
import { codeLines } from '../../markdown/segments'
import type { InlineImage, Segment } from '../../markdown/types'
import { imageSources, note } from '../state'
import { alignedMarkdown } from '../rules/views'

/** What stands for an image that cannot be drawn: its alt text, in italics and parentheses as an embed of a note is, or nothing. */
function shownInstead(image: InlineImage): string {
  return image.alt.trim() ? `*(${image.alt.trim().replace(/[*_`\\[\]]/g, '\\$&')})*` : ''
}

/**
 * Markdown with its vault images under the names Orca gave them (`orca-image:`), the only
 * images of the note Orca's Markdown shows; a web image, or one not ready yet, is not taken from
 * the plugin's own files: its alt text stands for it, so that the person knows a picture is there.
 * Lined up as its HTML block says.
 */
export function MarkdownView(segment: Extract<Segment, { kind: 'markdown' }>) {
  const images = read(imageSources)
  // An image in code is text: the lines `noteSegments` read as code when it found the images.
  const content = segment.images
    ? mapImages(segment.text, read(note)?.path || '', (image) => (image.target ? images[image.target] ?? null : null), shownInstead, codeLines(segment.text.split('\n')))
    : segment.text
  return <Markdown content={alignedMarkdown(content, segment.align)} />
}
