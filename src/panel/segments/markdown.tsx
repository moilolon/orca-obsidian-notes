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

/** Orca's Markdown refuses a text over 16 KiB; the images inside it count. */
const MAX_MARKDOWN_BYTES = 16 * 1024

const bytes = (text: string): number => new TextEncoder().encode(text).length

/**
 * Markdown with its vault images as `data:` addresses; a web image, one not ready yet, or one
 * that would take the text past Orca's limit is left out. Lined up as its HTML block says.
 */
export function MarkdownView(segment: Extract<Segment, { kind: 'markdown' }>) {
  const images = read(imageSources)
  let room = MAX_MARKDOWN_BYTES - bytes(segment.text)
  const content = segment.images
    ? mapImages(segment.text, read(note)?.path || '', (image) => {
        const src = image.target ? images[image.target] ?? null : null
        if (src === null || src.length > room) return null
        room -= src.length
        return src
      })
    : segment.text
  return <Markdown content={alignedMarkdown(content, segment.align)} />
}
