/**
 * Markdown as plain text, its marks dropped: a heading's text, a search hit.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { ADDRESS_MAX, AUTOLINK, bareAddress, mapOutsideCode, TITLE_MAX, WIKI_WHOLE_MAX } from './code'

/** Inline Markdown a plain-text heading cannot show: emphasis, code and link brackets, and a link's destination (parentheses that pair, a title, or else up to the first `)`). */
const INLINE_MARKS = new RegExp(String.raw`\*\*|__|~~|\*|\x60|\[|\]\(\s*(?:<[^>]{0,${ADDRESS_MAX}}>|${bareAddress(0)})(?:\s+"[^"]{0,${TITLE_MAX}}")?\s*\)|\]\([^)]*\)|\]`, 'g')

/** `\[[text]]`, an escaped wikilink, read as far as a wikilink is. */
const ESCAPED_WIKILINK = new RegExp(String.raw`\\\[\[([^\]\n]{0,${WIKI_WHOLE_MAX}})\]\]`, 'g')

/** A Markdown heading as plain text, its inline marks dropped. */
export function headingText(raw: string): string {
  // An escaped bracket outside code is text, as `inline.ts` reads it: set aside while the marks go, then put back without its backslash.
  return mapOutsideCode(raw, (prose) =>
    prose
      .replace(AUTOLINK, '$1')
      .replace(ESCAPED_WIKILINK, '\uE002\uE002$1\uE003\uE003')
      .replace(/\\([[\]])/g, (_whole, bracket: string) => (bracket === '[' ? '\uE002' : '\uE003'))
  )
    .replace(INLINE_MARKS, '')
    .replace(/\uE002/g, '[')
    .replace(/\uE003/g, ']')
    .trim()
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
