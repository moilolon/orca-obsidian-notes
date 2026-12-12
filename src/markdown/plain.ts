/**
 * Markdown as plain text, its marks dropped: a heading's text, a search hit.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { AUTOLINK, INNER_DESTINATION, LINK_TEXT_MAX, mapOutsideCode, WIKI_WHOLE_MAX } from './code'

/** Inline Markdown a plain-text heading cannot show: emphasis, code and link brackets, and a link's destination (`INNER_DESTINATION`: a title, spaces and parentheses that pair). */
const INLINE_MARKS = new RegExp(String.raw`\*\*|__|~~|\*|\x60|\[|\]\(${INNER_DESTINATION}\)|\]`, 'g')

/** `\[[text]]`, an escaped wikilink, read as far as a wikilink is. */
const ESCAPED_WIKILINK = new RegExp(String.raw`\\\[\[([^\]\n]{0,${WIKI_WHOLE_MAX}})\]\]`, 'g')

/** A wikilink or an embed in a piece of a note, its alias as group 2 (or its target, when it has none): each part read as far as a wikilink is. */
const SNIPPET_WIKILINK = new RegExp(String.raw`!?\[\[([^\]|]{0,${WIKI_WHOLE_MAX}}\|)?([^\]]{0,${WIKI_WHOLE_MAX}})\]\]`, 'g')
/** A link or an image in a piece of a note, its text as group 1 (read as far as a link's is), its destination to the `)` or to the end. */
const SNIPPET_LINK = new RegExp(String.raw`!?\[([^\]]{0,${LINK_TEXT_MAX}})\]\([^)]*\)?`, 'g')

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
    .replace(SNIPPET_WIKILINK, '$2')
    .replace(SNIPPET_LINK, '$1')
    .replace(/\]\([^)]*\)?/g, '')
    .replace(/(^|\s)#{1,6}\s/g, '$1')
    .replace(/(^|\s)[-*+]\s\[.\]\s/g, '$1')
    .replace(/\*\*|__|~~|`|\[\[|\]\]|[[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
