/**
 * The rules of how segments line up: the markdown an alignment wraps, and the size an image is given.
 *
 * @module
 */
import type { Align } from '../../markdown/types'

/** Markdown lined up as its HTML block says: Orca's Markdown keeps a `<div align>`. */
export function alignedMarkdown(content: string, align: Align | undefined): string {
  return align ? `<div align="${align}">\n\n${content}\n\n</div>` : content
}

/**
 * Orca's image size closest to a width in CSS pixels (xs 48, sm 96, md 160, lg 256); the whole
 * panel when there is none or it is wider.
 */
export function imageSize(width: number | undefined): 'xs' | 'sm' | 'md' | 'lg' | 'full' {
  if (!width) return 'full'
  if (width <= 64) return 'xs'
  if (width <= 120) return 'sm'
  if (width <= 200) return 'md'
  if (width <= 320) return 'lg'
  return 'full'
}
