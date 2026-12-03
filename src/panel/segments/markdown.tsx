/**
 * A segment drawn by Orca's Markdown viewer.
 *
 * @module
 */
import { Markdown, read } from 'orca'
import { mapImages } from '../../markdown/images'
import type { Segment } from '../../markdown/types'
import { imageSources, note } from '../state'
import { alignedMarkdown } from './layout'

/**
 * Markdown with its vault images under the names Orca gave them (`orca-image:`), the only
 * images of the note Orca's Markdown shows; a web image, or one not ready yet, is left out.
 * Lined up as its HTML block says.
 */
export function MarkdownView(segment: Extract<Segment, { kind: 'markdown' }>) {
  const images = read(imageSources)
  const content = segment.images ? mapImages(segment.text, read(note)?.path || '', (image) => (image.target ? images[image.target] ?? null : null)) : segment.text
  return <Markdown content={alignedMarkdown(content, segment.align)} />
}
