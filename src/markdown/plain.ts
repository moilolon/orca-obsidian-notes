/**
 * Markdown as plain text, its marks dropped: a heading's text, a search hit.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */

import { ADDRESS_MAX, AUTOLINK, bareAddress, TITLE_MAX } from './code'

/** Inline Markdown a plain-text heading cannot show: emphasis, code and link brackets, and a link's destination (parentheses that pair, a title, or else up to the first `)`). */
const INLINE_MARKS = new RegExp(String.raw`\*\*|__|~~|\*|\x60|\[|\]\(\s*(?:<[^>]{0,${ADDRESS_MAX}}>|${bareAddress(0)})(?:\s+"[^"]{0,${TITLE_MAX}}")?\s*\)|\]\([^)]*\)|\]`, 'g')

/** A Markdown heading as plain text, its inline marks dropped. */
export function headingText(raw: string): string {
  return raw.replace(AUTOLINK, '$1').replace(INLINE_MARKS, '').trim()
}

/**
 * A piece of a note as plain text, for a search hit: its Markdown marks dropped, links and
 * wikilinks as their text. The piece may start or end mid-mark, so half a link goes too.
 */
export function plainSnippet(snippet: string): string {
  return snippet
    .replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/!?\[([^\]]*)\]\([^)]*\)?/g, '$1')
    .replace(/\]\([^)]*\)?/g, '')
    .replace(/(^|\s)#{1,6}\s/g, '$1')
    .replace(/(^|\s)[-*+]\s\[.\]\s/g, '$1')
    .replace(/\*\*|__|~~|`|\[\[|\]\]|[[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
