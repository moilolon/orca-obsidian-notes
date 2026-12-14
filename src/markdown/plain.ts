/**
 * Markdown as plain text, its marks dropped: a heading's text, a search hit.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { ADDRESS_MAX, AUTOLINK, INNER_DESTINATION, LINK_TEXT_MAX, mapOutsideCode, UNESCAPED, WIKI_ALIAS_MAX, WIKI_HEADING_MAX, WIKI_TARGET_MAX, WIKI_WHOLE_MAX } from './code'

/** Inline Markdown a plain-text heading cannot show: emphasis, code and link brackets, and a link's destination (`INNER_DESTINATION`: a title, spaces and parentheses that pair). */
const INLINE_MARKS = new RegExp(String.raw`\*\*|__|~~|\*|\x60|\[|\]\(${INNER_DESTINATION}\)|\]`, 'g')

/** `\[[text]]`, an escaped wikilink (its backslash not itself escaped), read as far as a wikilink is. */
const ESCAPED_WIKILINK = new RegExp(UNESCAPED + String.raw`\\\[\[([^\]\n]{0,${WIKI_WHOLE_MAX}})\]\]`, 'g')
/** An escaped ASCII punctuation character, as CommonMark has them: the character itself (`\#` is a `#`). */
const ESCAPE = /\\([!-/:-@[-`{-~])/g
/** A character of the private use area stands for an escaped one while the marks go: no pass takes it. */
const aside = (char: string): string => String.fromCharCode(0xf000 + char.charCodeAt(0))
const ASIDE = /[\uF021-\uF07E]/g

/** A wikilink's target and heading, `target#heading`, as far as a wikilink reads them. */
const SNIPPET_TARGET = WIKI_TARGET_MAX + 1 + WIKI_HEADING_MAX
/** A wikilink or an embed in a piece of a note, its alias as group 1 or, when it has none, its target as group 2: the whole at most `WIKI_WHOLE_MAX`. */
const SNIPPET_WIKILINK = new RegExp(String.raw`!?\[\[(?:[^\]|]{0,${SNIPPET_TARGET}}\|([^\]]{0,${WIKI_ALIAS_MAX}})|([^\]|]{0,${SNIPPET_TARGET}}))\]\]`, 'g')
/** What is left of a link's destination in a piece of a note, to its `)` or to the piece's end, within an address's bound: past it the text stays whole. */
const SNIPPET_DESTINATION = String.raw`\]\([^)]{0,${ADDRESS_MAX}}(?:\)|$)`
/** A link or an image in a piece of a note, its text as group 1 (read as far as a link's is), then its destination. */
const SNIPPET_LINK = new RegExp(String.raw`!?\[([^\]]{0,${LINK_TEXT_MAX}})${SNIPPET_DESTINATION}`, 'g')

/** A Markdown heading as plain text, its inline marks dropped. */
export function headingText(raw: string): string {
  // An escaped character outside code is text, as `inline.ts` reads it: set aside while the marks go, then put back without its backslash.
  return mapOutsideCode(raw, (prose) =>
    prose
      .replace(AUTOLINK, '$1')
      .replace(ESCAPED_WIKILINK, (_whole, inner: string) => `${aside('[')}${aside('[')}${inner}${aside(']')}${aside(']')}`)
      .replace(ESCAPE, (_whole, char: string) => aside(char))
  )
    .replace(INLINE_MARKS, '')
    .replace(ASIDE, (char) => String.fromCharCode(char.charCodeAt(0) - 0xf000))
    .trim()
}

/**
 * A piece of a note as plain text, for a search hit: its Markdown marks dropped, links and
 * wikilinks as their text. The piece may start or end mid-mark, so half a link goes too.
 */
export function plainSnippet(snippet: string): string {
  return snippet
    .replace(SNIPPET_WIKILINK, '$1$2')
    .replace(SNIPPET_LINK, '$1')
    .replace(new RegExp(SNIPPET_DESTINATION, 'g'), '')
    .replace(/(^|\s)#{1,6}\s/g, '$1')
    .replace(/(^|\s)[-*+]\s\[.\]\s/g, '$1')
    .replace(/\*\*|__|~~|`|\[\[|\]\]|[[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
