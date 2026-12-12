/**
 * The HTML a note may hold, as READMEs do: its tags, their attributes and their alignment.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { inlineMathAsCode, mapOutsideFences, replaceInProse } from './code'
import type { Align } from './types'

export const HTML_IMAGE = /<img\b[^>]*>/gi
export const HTML_TAG = /<\/?[a-z][^>]*>/gi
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

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ',
  mdash: '—', ndash: '–', hellip: '…', copy: '©', reg: '®', trade: '™', laquo: '«', raquo: '»',
  lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', bull: '•', middot: '·',
  times: '×', divide: '÷', plusmn: '±', deg: '°', micro: 'µ', para: '¶', sect: '§', dagger: '†',
  euro: '€', pound: '£', yen: '¥', cent: '¢', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔',
  hearts: '♥', infin: '∞', ne: '≠', le: '≤', ge: '≥', check: '✓'
}

/** A summary as the plain text of a title: every tag and inline mark reads as its text, code as it is written, entities as the characters they stand for, spaces folded. An image is its alt, a wikilink its alias or its name, a link its words, math (`inlineMathAsCode` says what is math: a price is not) and code without their marks. */
export function summaryText(summary: string): string {
  // Code stays whole, whatever marks are in it: set aside, put back at the end.
  const code: string[] = []
  const keep = (text: string): string => `\uE000${code.push(text) - 1}\uE001`
  const plain = inlineMathAsCode(summary)
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code\s*>/gi, (_whole, text: string) => keep(text.replace(HTML_TAG, '')))
    .replace(/`([^`]+)`/g, (_whole, text: string) => keep(text))
    .replace(/<img\b[^>]*>/gi, (tag) => htmlAttribute(tag, 'alt') || '')
    .replace(HTML_TAG, '')
    .replace(/!\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_whole, _target: string, alias?: string) => (alias && !/^\d+(?:x\d+)?$/.test(alias) ? alias : ''))
    .replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_whole, target: string, alias?: string) => alias || target)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|~~|==/g, '')
    .replace(/(^|\W)__([^_]+)__(?!\w)/g, '$1$2')
    .replace(/(^|[^\w*])\*([^*]+)\*(?![\w*])/g, '$1$2')
    .replace(/(^|\W)_([^_]+)_(?!\w)/g, '$1$2')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (whole, dec?: string, hex?: string, name?: string) => {
      const point = dec ? Number(dec) : hex ? parseInt(hex, 16) : NaN
      if (!Number.isNaN(point)) return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole
      return ENTITIES[name!.toLowerCase()] ?? whole
    })
  return plain.replace(/\uE000(\d+)\uE001/g, (_whole, at: string) => code[Number(at)]).replace(/\s+/g, ' ').trim()
}

/**
 * Whether a details block's body has a `<summary>` of its own that does not lead it: one outside the
 * details blocks it holds, whose summaries are theirs.
 */
export function straySummary(inner: string): boolean {
  let depth = 0
  for (const [, closing, name] of inner.matchAll(/<(\/?)(details|summary)\b[^>]*>/gi)) {
    if (name.toLowerCase() === 'summary') {
      if (depth === 0) return true
    } else depth = Math.max(0, depth + (closing ? -1 : 1))
  }
  return false
}

/**
 * A `<summary>` line of a details block as a bold line of its own, for a block that is not folded: its
 * tags go, but an `<img>`, which stays whole. The blank lines after it go and the line after them keeps
 * its indentation (the block ended: it may be code); a line right after it, still the block's, loses it,
 * since the bold line's blank line would make it code.
 */
export function summaryAsBold(text: string): string {
  return mapOutsideFences(text, (outside) =>
    outside.replace(/<summary\b[^>]*>([\s\S]*?)<\/summary\s*>[ \t]*(?:(?:\r?\n[ \t]*(?=\r?\n))+\r?\n|\r?\n[ \t]*)?/gi, (_whole, title: string) => {
      const shown = title.replace(HTML_TAG, (tag) => (/^<img\b/i.test(tag) ? tag : '')).replace(/\s+/g, ' ').trim()
      return shown ? `**${shown}**\n\n` : ''
    })
  )
}

/**
 * Whether an opening tag has a boolean attribute (`<details open>`), a quoted value never counting
 * as one.
 */
export function htmlFlag(tag: string, name: string): boolean {
  const bare = tag.replace(/"[^"]*"|'[^']*'/g, '""')
  return new RegExp(`\\s${name}(?=[\\s=/>]|$)`, 'i').test(bare)
}

/**
 * What a details block holds, split at its summary: the `<summary>` that opens it as plain text (its
 * tags and Markdown marks dropped, an image with them; null when the block has none), and the rest.
 * The blank lines after the summary go and the line after them keeps its indentation (the summary
 * ended: it may be code); a line right after it, still the block's, loses it, since a blank line
 * between would make it code.
 */
export function detailsParts(inner: string): { title: string | null; body: string } {
  const match = /^\s*<summary\b[^>]*>([\s\S]*?)<\/summary\s*>[ \t]*(?:(?:\r?\n[ \t]*(?=\r?\n))+\r?\n|\r?\n[ \t]*)?/i.exec(inner)
  if (!match) return { title: null, body: inner }
  return { title: summaryText(match[1]), body: inner.slice(match[0].length) }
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
    .replace(/<\/?(?:thead|tbody|tfoot)\b[^>]*>/gi, '')
    .replace(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi, (_whole, row: string) => {
      const cells: string[] = []
      let head = true
      const left = row.replace(/<(th|td)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi, (_cell, kind: string, attrs: string, content: string) => {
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
  return [...content.matchAll(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi)].every((tag) => CELL_TAGS.has(tag[1].toLowerCase()))
}

/**
 * Inline marks Orca's Markdown shows as written, made what they mean in a line: a highlight
 * (`==text==` or `<mark>`) as bold text. Never inside code, a tag, an image or an address
 * (`replaceInProse`): a `<mark>` may hold them whole, a `==` nothing.
 */
export function readInlineMarks(line: string): string {
  const marked = replaceInProse(line, /<mark\b[^>]*>((?:(?!<\/?mark\b)[\s\S])*)<\/mark\s*>/gi, (match) => `**${match[1]}**`, () => true)
  return replaceInProse(marked, /==(?=\S)([^=\n]+?)(?<=\S)==/g, (match) => `**${match[1]}**`)
}
