/**
 * The HTML a note may hold, as READMEs do: its tags, their attributes and their alignment.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { AUTOLINK, AUTOLINK_TEXT, CELL_MAX, fenceAfter, HIGHLIGHT, IMG_TAG_MAX, inlineMathAsCode, replaceInProse, ROW_MAX, SUMMARY_MAX, TAG_MAX, TAG_NAME, UNESCAPED } from './code'
import type { Align } from './types'

export const HTML_IMAGE = /<img\b[^>]*>/gi
/** An HTML tag, its name as CommonMark has it (`TAG_NAME`: `<a:b>` is text): not an autolink (`<https://e.com>`), which is a link and is shown as its address. */
export const HTML_TAG = new RegExp(String.raw`<(?!(?:${AUTOLINK_TEXT})>)\/?${TAG_NAME}[^>]*>`, 'gi')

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
/**
 * HTML that lays a block out: from such a tag to its closing one the lines stay together. Its name ends at a space, `/` or
 * `>`, as CommonMark has it (`<div</div>` opens none).
 */
export const HTML_BLOCK_OPEN = /^\s*<(div|p|center|details|table|picture|section)(?=[\s/>])[^>]*>/i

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
    .replace(new RegExp(String.raw`<code\b[^>]{0,${TAG_MAX}}>([\s\S]{0,${SUMMARY_MAX}}?)<\/code\s*>`, 'gi'), (_whole, text: string) => keep(text.replace(HTML_TAG, '')))
    .replace(/`([^`]+)`/g, (_whole, text: string) => keep(text))
    .replace(new RegExp(String.raw`<img\b[^>]{0,${IMG_TAG_MAX}}>`, 'gi'), (tag) => htmlAttribute(tag, 'alt') || '')
    .replace(AUTOLINK, '$1')
    .replace(HTML_TAG, '')
    .replace(new RegExp(UNESCAPED + String.raw`!\[\[([^\]|]*)(?:\|([^\]]*))?\]\]`, 'g'), (_whole, _target: string, alias?: string) => (alias && !/^\d+(?:x\d+)?$/.test(alias) ? alias : ''))
    .replace(new RegExp(UNESCAPED + String.raw`\[\[([^\]|]*)(?:\|([^\]]*))?\]\]`, 'g'), (_whole, target: string, alias?: string) => alias || target)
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
  return plain
    .replace(/\\([[\]])/g, '$1')
    .replace(/\uE000(\d+)\uE001/g, (_whole, at: string) => code[Number(at)]).replace(/\s+/g, ' ').trim()
}

/**
 * Whether an opening tag has a boolean attribute (`<details open>`), a quoted value never counting
 * as one.
 */
export function htmlFlag(tag: string, name: string): boolean {
  const bare = tag.replace(/"[^"]*"|'[^']*'/g, '""')
  return new RegExp(`\\s${name}(?=[\\s=/>]|$)`, 'i').test(bare)
}

/** A `<summary>` element and the blank lines after it, which go with it. */
const SUMMARY = String.raw`<summary\b[^>]{0,${TAG_MAX}}>([\s\S]{0,${SUMMARY_MAX}}?)<\/summary\s*>[ \t]*(?:(?:\r?\n[ \t]*(?=\r?\n))+\r?\n|\r?\n[ \t]*)?`
/** A summary that leads what a details block holds: nothing but white space before it. */
const LEADING_SUMMARY = new RegExp(String.raw`^\s*` + SUMMARY, 'i')
/** A `<summary>` open tag no `</summary>` follows within the bound: a summary too long to read, which leaves the block as written. */
const UNREAD_SUMMARY = String.raw`(<summary\b)`
/** A details tag, which opens or closes a block inside, a summary, or one too long to read. */
const DETAILS_OR_SUMMARY = new RegExp(String.raw`<(\/?)details(?=[\s/>])[^>]{0,${TAG_MAX}}>|` + SUMMARY + '|' + UNREAD_SUMMARY, 'gi')

/**
 * How a details block is drawn: a fold titled by its summary as plain text, or its body read like the rest. `lines` says, for each
 * line of the body, the line of the block's text it is whole (`wholeLinesOf`), or undefined for one made or cut.
 */
export type DetailsReading = ({ fold: true; title: string; body: string; afterBlank: boolean } | { fold: false; body: string }) & { lines: (number | undefined)[] }

/** A stretch of a text copied from another: at `at` in it, from `from` in the other, `length` characters. */
export type Copied = { at: number; from: number; length: number }

/**
 * For each line of `out`, the line of `source` it is whole: every character from the line's start to its end comes from one
 * stretch `copied` (in order, from `source` in order), and that stretch holds the whole of a line of `source`. Undefined for a
 * line made, cut out of a longer one, or empty. Linear in both texts.
 */
export function wholeLinesOf(out: string, copied: readonly Copied[], source: string): (number | undefined)[] {
  const lines: (number | undefined)[] = []
  let stretch = 0
  // A place in `source` and how many line ends come before it: the places asked only grow.
  let place = 0
  let line = 0
  for (let start = 0; ; ) {
    const newline = out.indexOf('\n', start)
    const end = newline < 0 ? out.length : newline
    while (stretch < copied.length && copied[stretch].at + copied[stretch].length < end) stretch++
    const span = copied[stretch]
    let found: number | undefined
    if (end > start && span && span.at <= start) {
      const from = span.from + start - span.at
      const to = span.from + end - span.at
      if ((from === 0 || source[from - 1] === '\n') && (to === source.length || source[to] === '\n')) {
        if (from < place) [place, line] = [0, 0]
        for (; place < from; place++) if (source[place] === '\n') line++
        found = line
      }
    }
    lines.push(found)
    if (newline < 0) return lines
    start = newline + 1
  }
}

/**
 * A details block, read by one rule. Its own summaries are the `<summary>` elements it holds outside the
 * details blocks inside it (whose summaries are theirs, read when they are) and outside fenced code. It
 * folds when it closes and its first own summary leads it, or it has none: that summary is the title, as
 * plain text (`summaryText`), and leaves the body. Every other own summary, and every one of a block that
 * does not fold, is a bold line of its own where it stands: its Markdown kept, its tags dropped but an
 * `<img>`, which stays whole. The blank lines after a summary go and the line after them keeps its
 * indentation (the summary ended: it may be code); a line right after it, still the block's, loses it,
 * since a blank line between would make it code. A block with an own summary too long to read (past
 * `SUMMARY_MAX`) is left as written, not a fold with no title and a tag in its body. A fold says whether its
 * body follows a blank line (`afterBlank`): then it is Markdown from its first line, which may be indented code.
 */
export function readDetails(inner: string, closes: boolean): DetailsReading {
  const asWritten = (): DetailsReading => ({ fold: false, body: inner, lines: wholeLinesOf(inner, [{ at: 0, from: 0, length: inner.length }], inner) })
  const leading = LEADING_SUMMARY.exec(inner)
  if (closes && leading) {
    const cut = leading[0].length
    const rest = ownSummariesAsBold(inner.slice(cut))
    if (rest.unread) return asWritten()
    const lines = wholeLinesOf(rest.text, rest.copied.map((span) => ({ ...span, from: span.from + cut })), inner)
    // A blank line after the summary ends the block's HTML: its body is read as Markdown from its first line.
    return { fold: true, title: summaryText(leading[1]), body: rest.text, afterBlank: /<\/summary\s*>[ \t]*\r?\n[ \t]*\r?\n/i.test(leading[0]), lines }
  }
  const { text, found, unread, copied } = ownSummariesAsBold(inner)
  if (unread) return asWritten()
  const lines = wholeLinesOf(text, copied, inner)
  return closes && !found ? { fold: true, title: '', body: text, afterBlank: false, lines } : { fold: false, body: text, lines }
}

/**
 * A text's own summaries (outside the details blocks it holds and outside fences, read a run of lines outside a fence at a
 * time, as `mapOutsideFences` reads them) as bold lines, whether it had one, and the stretches of the text kept as written (`copied`).
 */
function ownSummariesAsBold(text: string): { text: string; found: boolean; unread: boolean; copied: Copied[] } {
  let depth = 0
  let found = false
  let unread = false
  let out = ''
  const copied: Copied[] = []
  // Where the run of lines read now starts in `out`, and where the white space that ends what it has made so far starts.
  let base = 0
  let tail = 0
  const append = (piece: string): void => {
    let last = piece.length
    while (last > 0 && /\s/.test(piece[last - 1])) last--
    if (last > 0) tail = out.length + last
    out += piece
  }
  const copy = (from: number, to: number): void => {
    if (to <= from) return
    const last = copied[copied.length - 1]
    if (last && last.at + last.length === out.length && last.from + last.length === from) last.length += to - from
    else copied.push({ at: out.length, from, length: to - from })
    append(text.slice(from, to))
  }
  const bold = (start: number, end: number): void => {
    base = tail = out.length
    const outside = text.slice(start, end)
    let at = 0
    for (const match of outside.matchAll(DETAILS_OR_SUMMARY)) {
      const [whole, closing, summary, tooLong] = match
      if (tooLong !== undefined) {
        if (depth === 0) unread = true
        continue
      }
      if (summary === undefined) depth = Math.max(0, depth + (closing ? -1 : 1))
      if (summary === undefined || depth > 0) continue
      found = true
      copy(start + at, start + match.index)
      at = match.index + whole.length
      const shown = summary.replace(HTML_TAG, (tag) => (/^<img\b/i.test(tag) ? tag : '')).replace(/\s+/g, ' ').trim()
      // A line of its own: text before it, on its line or on the line above, is set apart by a blank line.
      const ending = out.slice(tail)
      const apart = tail === base || /\n[ \t]*\n[ \t]*$/.test(ending) ? '' : /\n[ \t]*$/.test(ending) ? '\n' : '\n\n'
      if (shown) append(`${apart}**${shown}**\n\n`)
    }
    copy(start + at, end)
  }
  // Each run of lines outside a fence is read alone; the fences and the line ends between the runs stay as written.
  let fence: string | null = null
  let kept = 0
  let run = -1
  let start = 0
  for (const line of text.split('\n')) {
    const next = fenceAfter(line.replace(/\r$/, ''), fence)
    if (fence !== null || next !== null) {
      if (run >= 0) {
        copy(kept, run)
        bold(run, start - 1)
        kept = start - 1
        run = -1
      }
    } else if (run < 0) run = start
    fence = next
    start += line.length + 1
  }
  if (run >= 0) {
    copy(kept, run)
    bold(run, text.length)
    kept = text.length
  }
  copy(kept, text.length)
  return { text: out, found, unread, copied }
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
    .replace(new RegExp(String.raw`<\/?(?:thead|tbody|tfoot)\b[^>]{0,${TAG_MAX}}>`, 'gi'), '')
    .replace(new RegExp(String.raw`<tr\b[^>]{0,${TAG_MAX}}>([\s\S]{0,${ROW_MAX}}?)<\/tr\s*>`, 'gi'), (_whole, row: string) => {
      const cells: string[] = []
      let head = true
      const left = row.replace(new RegExp(String.raw`<(th|td)\b([^>]{0,${TAG_MAX}})>([\s\S]{0,${CELL_MAX}}?)<\/\1\s*>`, 'gi'), (_cell, kind: string, attrs: string, content: string) => {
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
  return [...content.matchAll(new RegExp(String.raw`<\/?([a-z][a-z0-9]*)\b[^>]{0,${TAG_MAX}}>`, 'gi'))].every((tag) => CELL_TAGS.has(tag[1].toLowerCase()))
}

/**
 * Inline marks Orca's Markdown shows as written, made what they mean in a line: a highlight
 * (`==text==` or `<mark>`) as bold text. Never inside code, a tag, an image or an address
 * (`replaceInProse`), which either may hold whole (`HIGHLIGHT`).
 */
export function readInlineMarks(line: string): string {
  const marked = replaceInProse(line, new RegExp(String.raw`<mark\b[^>]{0,${TAG_MAX}}>((?:(?!<\/?mark\b)[\s\S])*)<\/mark\s*>`, 'gi'), (match) => `**${match[1]}**`, () => true)
  return replaceInProse(marked, new RegExp(HIGHLIGHT, 'g'), (match) => `**${match[1]}**`, () => true)
}
