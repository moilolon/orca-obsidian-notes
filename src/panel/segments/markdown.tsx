/**
 * A segment drawn by Orca's Markdown viewer.
 *
 * @module
 */
import { Markdown, read } from 'orca'
import { mapImages } from '../../markdown/images'
import type { Segment } from '../../markdown/types'
import { imageSources, note } from '../state'
import { alignedMarkdown } from '../rules/layout'

/**
 * Markdown with its vault images pointed at their copies in the plugin, the only files Orca's
 * Markdown shows; a web image, or one not ready yet, is left out rather than taken from the
 * plugin's own files. Lined up as its HTML block says.
 */
export function MarkdownView(segment: Extract<Segment, { kind: 'markdown' }>) {
  const images = read(imageSources)
  const content = segment.images ? mapImages(segment.text, read(note)?.path || '', (image) => (image.target ? images[image.target] ?? null : null)) : segment.text
  return <Markdown content={alignedMarkdown(content, segment.align)} />
}
