/**
 * The HTML a note may hold, as READMEs do: its tags, their attributes and their alignment.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { mapOutsideFences, replaceInProse } from './code'
import type { Align } from './types'

export const HTML_IMAGE = /<img\b[^>]*>/gi
export const HTML_TAG = /<\/?[a-z][^>]*>/gi

/**
 * The text with `change` run over what a tag can be found in: up to its last `>`. A tag that opens
 * and has a `>` after it always closes at the first one, so past the last `>` there is none, and a
 * line of tags that never close is not scanned to its end from each of them.
 */
export function throughTags(text: string, change: (head: string) => string): string {
  const end = text.lastIndexOf('>') + 1
  return end === text.length ? change(text) : change(text.slice(0, end)) + text.slice(end)
}

/** The part of a text a tag can be found in (`throughTags`), to search and not to change. */
export function tagRegion(text: string): string {
  return text.slice(0, text.lastIndexOf('>') + 1)
}
/** HTML that lays a block out: from such a tag to its closing one the lines stay together. */
export const HTML_BLOCK_OPEN = /^\s*<(div|p|center|details|table|picture|section)\b[^>]*>/i

/** HTML around badges or an image that does not change how it shows. */
export const INLINE_WRAPPER = /<\/?(?:p|a|span|picture|source)\b[^>]*>|<br\s*\/?>/gi

/** An HTML attribute's value, quoted or not; undefined when the tag has none. */
export function htmlAttribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return match ? (match[1] ?? match[2] ?? match[3]) : undefined
}

/** How a block's opening tag lines up its content: its `align`, or its style's `text-align`. */
export function alignOf(tag: string): Align | undefined {
  const value = (htmlAttribute(tag, 'align') || /text-align\s*:\s*(\w+)/i.exec(htmlAttribute(tag, 'style') || '')?.[1] || '').toLowerCase()
  return value === 'center' || value === 'right' ? value : undefined
}

/**
 * A `<summary>` line of a details block as a bold line of its own: Orca's Markdown cannot fold it, so
 * the title heads what was folded. Its tags go, but an `<img>`, which stays whole. The blank lines
 * after it go and the line after them keeps its indentation (the block ended: it may be code); a line
 * right after it, still the block's, loses it, since the blank line the bold one brings would make it code.
 */
export function summaryAsBold(text: string): string {
  return mapOutsideFences(text, (outside) =>
    outside.replace(/<summary\b[^>]{0,1000}>([\s\S]{0,2000}?)<\/summary\s*>[ \t]*(?:(?:\r?\n[ \t]*(?=\r?\n))+\r?\n|\r?\n[ \t]*)?/gi, (_whole, title: string) => {
      const shown = title.replace(HTML_TAG, (tag) => (/^<img\b/i.test(tag) ? tag : '')).replace(/\s+/g, ' ').trim()
      return shown ? `**${shown}**\n\n` : ''
    })
  )
}

/** The tags a table's cell may hold and keep: inline HTML that Orca's Markdown draws within a line. */
const CELL_TAGS = new Set(['a', 'abbr', 'b', 'br', 'code', 'del', 'em', 'i', 'kbd', 'mark', 's', 'span', 'strong', 'sub', 'sup', 'u'])

/**
 * An HTML `<table>` block as a Markdown table, when it is one: rows of `th` or `td` cells with no
 * `colspan` or `rowspan`, the first row all `th` (the header), no row longer than it, and cells that
 * hold only text and inline tags (a picture, a list or another table is not one). Null otherwise,
 * and the block is handed on as written.
 */
export function tableMarkdown(block: string): string | null {
  const open = /^\s*<table\b[^>]*>/i.exec(block)
  const close = block.toLowerCase().lastIndexOf('</table')
  if (!open || close < open[0].length) return null
  const rows: { head: boolean; cells: string[] }[] = []
  let readable = true
  const rest = block
    .slice(open[0].length, close)
    .replace(/<\/?(?:thead|tbody|tfoot)\b[^>]{0,1000}>/gi, '')
    .replace(/<tr\b[^>]{0,1000}>([\s\S]{0,20000}?)<\/tr\s*>/gi, (_whole, row: string) => {
      const cells: string[] = []
      let head = true
      const left = row.replace(/<(th|td)\b([^>]{0,1000})>([\s\S]{0,5000}?)<\/\1\s*>/gi, (_cell, kind: string, attrs: string, content: string) => {
        if (/\b(?:colspan|rowspan)\s*=/i.test(attrs) || !tagsAllowed(content)) readable = false
        if (kind.toLowerCase() === 'td') head = false
        cells.push(content.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'))
        return ''
      })
      if (left.trim() || !cells.length) readable = false
      rows.push({ head, cells })
      return ''
    })
  if (!readable || rest.trim() || !rows.length) return null
  if (!rows[0].head || rows.some((row) => row.cells.length > rows[0].cells.length)) return null
  const width = rows[0].cells.length
  const line = (cells: string[]): string => `| ${[...cells, ...Array<string>(width - cells.length).fill('')].join(' | ')} |`
  return [line(rows[0].cells), line(Array<string>(width).fill('---')), ...rows.slice(1).map((row) => line(row.cells))].join('\n')
}

/** Whether a cell's content holds only text and the inline tags a Markdown table cell keeps. */
function tagsAllowed(content: string): boolean {
  return [...content.matchAll(/<\/?([a-z][a-z0-9]*)\b[^>]{0,1000}>/gi)].every((tag) => CELL_TAGS.has(tag[1].toLowerCase()))
}

/**
 * Inline marks Orca's Markdown shows as written, made what they mean in a line: a highlight
 * (`==text==` or `<mark>`) as bold text. Never inside code, a tag, an image or an address
 * (`replaceInProse`): a `<mark>` may hold them whole, a `==` nothing.
 */
export function readInlineMarks(line: string): string {
  const marked = replaceInProse(line, /<mark\b[^>]{0,1000}>((?:(?!<\/?mark\b)[\s\S])*)<\/mark\s*>/gi, (match) => `**${match[1]}**`, () => true)
  return replaceInProse(marked, /==(?=\S)([^=\n]+?)(?<=\S)==/g, (match) => `**${match[1]}**`)
}
