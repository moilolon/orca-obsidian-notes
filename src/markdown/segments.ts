/**
 * A note's body as the segments the panel draws, in order.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { chunkMarkdown, TABLE_LINE } from './chunks'
import { ADDRESS_MAX, FOOTNOTE_MAX, LABEL_MAX, LINK_TEXT_MAX, TAG_MAX, eachProse, fenceAfter, inlineMathAsCode, mapOutsideCode, mathBlocksAsCode, replaceInProse, stripBlockIds, stripComments } from './code'
import { stripFrontMatter } from './front-matter'
import { alignOf, HTML_BLOCK_OPEN, HTML_IMAGE, HTML_TAG, htmlAttribute, htmlFlag, readDetails, readInlineMarks, tableMarkdown, tagRegion, throughTags } from './html'
import { badgesOnLine, htmlImageOnLine, imageOnLine, inlineImages, vaultImage } from './images'
import { inlineRuns, LIST_ITEM, listLine, needsRuns } from './inline'
import { definitionTitleOnNextLine, fileLineLinks, fileLinksIn, imageEmbedsAsMarkdown, isReferenceDefinition, isTitleLine, markdownNoteAddress, MARKDOWN_LINK, noteKey, plainLabel, replaceNoteLinks, resolveReferenceLinks, WIKILINK } from './links'
import { isAttachmentName, joinNotePath, noteTitleOf } from './paths'
import { headingText } from './plain'
import { fieldsTickable, readTaskFields, repeatUnread, ruleNotRead } from './task-fields'
import type { CalloutSegment, CalloutTone, HeadingLevel, NoteLink, Segment, Task, TaskStatus } from './types'

/** How many HTML blocks are read one inside another: a README's are two or three deep. */
const MAX_NESTING = 8

const CALLOUT_START = /^>\s*\[!([A-Za-z-]+)\]([+-]?)\s*(.*)$/
const QUOTE_LINE = /^>\s?/

/** An inline footnote, `^[text]`: its text may hold a link, an image or code whole, never start or end inside one; at most `FOOTNOTE_MAX` pieces. */
const FOOTNOTE = new RegExp(String.raw`\^\[((?:[^[\]\n]|\[[^[\]\n]{0,${LINK_TEXT_MAX}}\](?:\([^)\n]{0,${ADDRESS_MAX}}\)|(?!\([^)\n]{0,${ADDRESS_MAX}}\)))){1,${FOOTNOTE_MAX}})\]`, 'g')

const MERMAID_FENCE = /^\s*(`{3,}|~{3,})\s*mermaid\s*$/i
const HEADING_OPEN = /^(#{1,6})\s+/
/**
 * A heading line as its hashes and its text, or null. Its closing sequence of `#` needs a space before it (`## C#`
 * ends in the hash of C#, `## Head ##` has a closing one), and the text has no space at its ends. Not a pattern
 * over the whole line, which a long run of spaces would make cost its square.
 */
function headingOf(line: string): [string, string, string] | null {
  const open = HEADING_OPEN.exec(line)
  if (!open) return null
  const rest = line.slice(open[0].length).trimEnd()
  let at = rest.length
  while (at > 0 && rest[at - 1] === '#') at--
  const closed = at < rest.length && (at === 0 || /\s/.test(rest[at - 1]))
  return [line, open[1], closed ? rest.slice(0, at).trimEnd() : rest]
}
/**
 * `- [ ] task` or `1. [ ] task`, any bullet or number (`1.` or `1)`) and indent: the line up to the mark,
 * the indent, the marker, the mark, what follows it up to the text, and the text.
 */
const TASK = /^(([ \t]*)([-*+]|\d{1,9}[.)])\s+\[)(.)(\]\s+)(.*)$/
/** A numbered item: the indent, its number and its delimiter, and what follows. */
const NUMBERED = /^([ \t]*)(\d{1,9})([.)])(?=\s|$)/
const BULLET = /^([ \t]*)[-*+](?=\s|$)/
/** A thematic break, which ends a list. */
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/
const TASK_STATUSES: Record<string, TaskStatus> = { x: 'done', X: 'done', '-': 'cancelled', '/': 'doing' }

/** A task line's level (a tab or two spaces each), status, fields and text, and its marker when it is numbered; null for any other line. */
export function taskOnLine(line: string): Task | null {
  const task = TASK.exec(line)
  if (!task) return null
  return {
    level: Math.floor(task[2].replace(/\t/g, '  ').length / 2),
    status: TASK_STATUSES[task[4]] || 'todo',
    ...readTaskFields(task[6]),
    ...(/\d/.test(task[3]) ? { marker: task[3] } : {})
  }
}

/** A task line cut where the mark is: `head` ends with `[`, `gap` starts with `]`, `content` is the text and its fields. */
export function taskParts(line: string): { head: string; mark: string; gap: string; content: string } | null {
  const task = TASK.exec(line)
  return task ? { head: task[1], mark: task[4], gap: task[5], content: task[6] } : null
}

/** The width of a line's indentation, a tab counting four columns. */
function indentWidth(indent: string): number {
  return indent.replace(/\t/g, '    ').length
}

/**
 * The lines of the list a numbered task renumbers when it is ticked, as the Tasks plugin leaves it:
 * how many lines from `lines[at]` on, the task's own first, or null when the shape is not held, so
 * that the panel and the worker, each reading the lines of the file, give one answer. The list after
 * the task runs to the first line that is blank, less indented, or of the same indentation with a
 * bullet marker, or to the end. It can be renumbered when every line of that run has the task's own
 * indentation, character for character, and a numbered marker with the task's delimiter; the numbers
 * go up by one from the task's own; and no number gains a digit by the change. A line of the same
 * indentation with neither marker, or a deeper one, is a shape not held. `lines` may keep their `\r`.
 */
export function renumberRun(lines: readonly string[], at: number): number | null {
  const head = (lines[at] ?? '').replace(/\r$/, '')
  const own = NUMBERED.exec(head)
  if (!own || !TASK.test(head)) return null
  const [, indent, digits, delimiter] = own
  if (String(Number(digits)) !== digits) return null
  let expected = Number(digits)
  const gains = (n: number): boolean => String(n + 1).length !== String(n).length
  if (gains(expected)) return null
  let next = at + 1
  for (; next < lines.length; next++) {
    const line = lines[next].replace(/\r$/, '')
    if (!line.trim()) break
    const lead = /^[ \t]*/.exec(line)![0]
    if (lead !== indent && indentWidth(lead) < indentWidth(indent)) break
    if (lead === indent && BULLET.test(line)) break
    const item = NUMBERED.exec(line)
    if (lead !== indent || !item || item[3] !== delimiter) return null
    expected++
    if (item[2] !== String(expected) || gains(expected)) return null
  }
  return next - at
}

/** Whether the numbered task on `lines[at]` can be ticked with its list renumbered: `renumberRun` holds its shape. */
export function renumberable(lines: readonly string[], at: number): boolean {
  return renumberRun(lines, at) !== null
}

/**
 * Whether the box of a task line can be pressed: its mark is `[ ]`, `[x]` or `[X]`, and, when the
 * line holds a `🔁`, it is the rule and it is one that is read, and the task has no field the Tasks
 * plugin acts on (`fieldsTickable`, which asks `recurrence.ts`). The panel asks it of a task's `raw` line and the
 * worker of the line it reads in the file, so they give one answer.
 */
export function tickable(raw: string): boolean {
  const parts = taskParts(raw)
  return parts !== null && ' xX'.includes(parts.mark) && fieldsTickable(parts.content)
}

/**
 * Whether the box of a task the panel draws can be pressed: it has its line, `tickable` says so of its
 * `raw`, and the rule that line gives is the one the panel shows (a comment can hide it from the line).
 */
export function taskTickable(task: Task): boolean {
  if (task.line === undefined || task.raw === undefined || !tickable(task.raw)) return false
  const parts = taskParts(task.raw)
  if (parts === null || readTaskFields(parts.content).recurrence !== task.recurrence) return false
  // A numbered task that recurs is ticked only in a list that can be renumbered; unticking changes no number.
  return !(task.marker !== undefined && task.recurrence !== undefined && task.status !== 'done' && !task.renumber)
}

/** Whether a task the panel draws repeats by something that is not read: its chip then says so. */
export function repeatNotRead(task: Task): boolean {
  const parts = task.raw === undefined ? null : taskParts(task.raw)
  if (parts && repeatUnread(parts.content)) return true
  return task.recurrence === undefined ? task.text.includes('🔁') : ruleNotRead(task)
}

const CALLOUT_TONES: Record<string, CalloutTone> = {
  note: 'accent',
  info: 'accent',
  abstract: 'accent',
  summary: 'accent',
  todo: 'accent',
  question: 'accent',
  tip: 'success',
  hint: 'success',
  success: 'success',
  check: 'success',
  done: 'success',
  warning: 'warning',
  caution: 'warning',
  attention: 'warning',
  danger: 'danger',
  error: 'danger',
  failure: 'danger',
  bug: 'danger',
  quote: 'neutral',
  example: 'neutral'
}

function calloutTone(type: string): CalloutTone {
  return CALLOUT_TONES[type.toLowerCase()] || 'neutral'
}

function capitalized(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
}

/** `#` to `###` keep their level; `####` and deeper are level 4: Orca text has no smaller step. */
function headingLevel(hashes: string): HeadingLevel {
  return Math.min(hashes.length, 4) as HeadingLevel
}

/**
 * A prose line as Orca's Markdown shows it rightly: its note links as bold text, embedded images as
 * images (`images`: only where the line goes to a `Markdown` that has the images mapped), math as code, highlights as bold text; inline code and HTML stay as written.
 * Each pass but the links' rewrites only through `replaceInProse`, which leaves whole code, HTML tags,
 * images, wikilinks, link destinations and addresses, what an earlier pass made of them included.
 */
function proseLine(line: string, images: boolean = false, escape: boolean = true): string {
  // Embeds first, so that an image's caption is whole for the rest; math next, so that what it became (code) is too.
  const embeds = images ? imageEmbedsAsMarkdown(line) : line
  const math = inlineMathAsCode(replaceInProse(embeds, /<(www\.[^\s<>]+)>/gi, (match) => match[1], (part) => /^www\./i.test(part)))
  return mapOutsideCode(readInlineMarks(math), (prose) => replaceNoteLinks(prose, escape))
}

/**
 * A line as `proseLine` makes it but for the brackets a note link leaves open, not escaped: what a heading's or a
 * callout's title is read from as plain text (`headingText`), which drops them as it drops every link's.
 */
function plainLine(line: string): string {
  return proseLine(line, false, false)
}

/** The lines without the blank ones at either end. */
function trimmedLines(lines: readonly string[]): string[] {
  let from = 0
  let to = lines.length
  while (from < to && !lines[from].trim()) from++
  while (to > from && !lines[to - 1].trim()) to--
  return lines.slice(from, to)
}

/**
 * A callout from the lines of its body, the quote mark of its own level taken off: a callout in
 * it (a line of `> [!type]` and the quoted lines after it) is one of `nested`, with the text that
 * follows it. With none, the body is its text, as it always was.
 */
function calloutOf(type: string, fold: string, title: string, body: readonly string[], written: readonly string[]): CalloutSegment {
  // A callout's title is plain text: the bold of a link would show as asterisks.
  const head = { kind: 'callout' as const, tone: calloutTone(type), title: headingText(title) || capitalized(type), ...(fold ? { fold: fold === '-' ? ('closed' as const) : ('open' as const) } : {}) }
  const first = body.findIndex((line) => CALLOUT_START.test(line))
  if (first < 0) return { ...head, text: joinWrappedLines(body).join('\n') }
  const nested: NonNullable<CalloutSegment['nested']> = []
  const text = (lines: readonly string[]): string => joinWrappedLines(trimmedLines(lines)).join('\n')
  let at = first
  while (at < body.length) {
    const start = CALLOUT_START.exec(body[at])!
    const plain = CALLOUT_START.exec(plainLine(written[at]))
    let end = at + 1
    while (end < body.length && QUOTE_LINE.test(body[end])) end++
    let next = end
    while (next < body.length && !CALLOUT_START.test(body[next])) next++
    const inner = (lines: readonly string[]): string[] => lines.slice(at + 1, end).map((line) => line.replace(QUOTE_LINE, ''))
    nested.push({ callout: calloutOf(start[1], start[2], plain ? plain[3] : start[3], inner(body), inner(written)), text: text(body.slice(end, next)) })
    at = next
  }
  return { ...head, text: text(body.slice(0, first)), nested }
}

/** The vault image a heading line shows before its text, in HTML; undefined when it has none. */
function headingIcon(line: string, notePath: string): string | undefined {
  const tag = tagRegion(line).match(HTML_IMAGE)?.[0]
  return tag ? vaultImage(htmlAttribute(tag, 'src') || '', notePath) : undefined
}

/** How many of `tag` a line opens, less the ones it closes: only those `blockTags` counts. */
function tagDepth(line: string, tag: string): number {
  return blockTags(line, tag).reduce((depth, found) => depth + (found.closing ? -1 : 1), 0)
}

/** The tags of each block name, open or closing (`<details>`, `</div>`), as `blockTags` finds them. */
const BLOCK_TAGS = new Map(['div', 'p', 'center', 'details', 'table', 'picture', 'section'].map((name) => [name, new RegExp(String.raw`<(\/?)${name}\b[^>]{0,${TAG_MAX}}>`, 'gi')]))
/** A link's text or a bracketed one: a tag inside is its text, not a block. */
const BRACKETED = new RegExp(String.raw`\[(?:[^[\]\n]|\[[^[\]\n]{0,${LINK_TEXT_MAX}}\]){0,${LINK_TEXT_MAX}}\]`, 'g')
/** A line of its own kind, not a paragraph's: a heading, a quote or callout, a table row, a footnote's definition or a definition list's (a list item and a task are `LIST_ITEM`). */
const STRUCTURED = new RegExp(String.raw`^\s{0,3}(?:#{1,6}(?:\s|$)|>|\||:\s|\[\^[^\]\n]{1,${LABEL_MAX}}\]:)`)
/** A line that underlines the one above it as a heading. */
const SETEXT = /^ {0,3}(?:=+|-+)\s*$/
/** How a line read alone would start a block: a fence, a heading, a quote, a list item or task, a rule, an underline, a definition, a footnote's definition. */
const BLOCK_MARK = new RegExp(String.raw`^(?:\`{3,}|~{3,}|#{1,6}(?:\s|$)|>|[-+*](?:\s|$)|[-*_](?:\s*[-*_]){2,}\s*$|=+\s*$|-+\s*$|:\s|\[\^[^\]\n]{1,${LABEL_MAX}}\]:)`)

/**
 * The tags of an HTML block (`HTML_BLOCK_OPEN`, `name` in lower case) a line holds that count, open or closing, in order:
 * none that is escaped, in code or in a link's text (`replaceInProse`, `BRACKETED`). The one answer for every HTML block:
 * `splitDetailsLines` and, through its `depths`, the block reader for a details block, `tagDepth` for the others.
 */
function blockTags(line: string, name: string): { from: number; to: number; closing: boolean }[] {
  const tags: { from: number; to: number; closing: boolean }[] = []
  const lower = line.toLowerCase()
  if (!lower.includes(`<${name}`) && !lower.includes(`</${name}`)) return tags
  const brackets = [...line.matchAll(BRACKETED)].map((match) => ({ from: match.index, to: match.index + match[0].length, text: match[0] }))
  replaceInProse(
    line,
    BLOCK_TAGS.get(name)!,
    (match) => {
      let slashes = 0
      while (match.index - slashes > 0 && line[match.index - slashes - 1] === '\\') slashes++
      if (slashes % 2) return undefined
      tags.push({ from: match.index, to: match.index + match[0].length, closing: !!match[1] })
      return match[0]
    },
    () => true,
    brackets
  )
  return tags
}

/**
 * A piece of text that starts a line only because a tag was cut out before it, kept text: its first mark
 * escaped when a line starting so would start a block (`BLOCK_MARK`, a reference definition). An HTML block
 * it starts with is read as one, as on a line of its own.
 */
function asText(piece: string): string {
  const numbered = /^(\d{1,9})([.)])(?=\s|$)/.exec(piece)
  if (numbered) return `${numbered[1]}\\${piece.slice(numbered[1].length)}`
  return BLOCK_MARK.test(piece) || isReferenceDefinition(piece) ? `\\${piece}` : piece
}

/**
 * The lines with each details block's tags on lines of their own, by one rule: a `<details>` opens a block only
 * on a paragraph's line (one that is no heading, setext's included, quote, callout, table row, list item,
 * task, footnote's definition or definition list's) and only when a closing tag pairs with it (the tags paired
 * over the whole note first: one that never closes stays text of its line), and there it starts a line; a
 * `</details>` that closes a block (the last tag still open is a block's, opened on that line or an earlier one)
 * ends its line, the text after it on a line of its own. Every other tag
 * stays where it is, as text of its line. Never in code, display math (the lines come with it made code) or an
 * HTML table; only the tags `blockTags` counts; a heading's line a setext underline follows, once cut, is
 * ended by a blank line, so the underline is a rule, not one piece's heading. Each line
 * answers how many of the tags it counts it opens, less those it closes (`depths`): the block reader closes a
 * details block by them, so it pairs the tags the split pairs, line for line. A piece after a cut starts
 * with no indentation and is text (`asText`). Each piece keeps the origin of its line. `code`, `raw` and
 * `origins` are given and answered line for line.
 */
function splitDetailsLines(lines: readonly string[], code: readonly boolean[], raw: readonly boolean[], origins: readonly number[]): { lines: string[]; code: boolean[]; raw: boolean[]; origins: number[]; depths: number[] } {
  type Found = ReturnType<typeof blockTags>[number] & { block: boolean; paired: boolean }
  // First every tag that counts, paired over the whole note: a closing tag with the last one still open.
  const found: Found[][] = []
  const open: Found[] = []
  // How many of them open a block: inside one a line is the block's, indented or quoted, and only a fence keeps its tags.
  let blocks = 0
  let fence: string | null = null
  lines.forEach((line, at) => {
    const next = fenceAfter(line, fence)
    const inCode = fence !== null || next !== null
    fence = next
    // `raw` holds the code lines too: one that is raw but no code is an HTML table's, where no tag counts.
    const tags = inCode || (raw[at] && !code[at]) || (code[at] && !blocks) ? [] : blockTags(line, 'details')
    const prose = tags.length > 0 && !STRUCTURED.test(line) && !LIST_ITEM.test(line) && !(at + 1 < lines.length && SETEXT.test(lines[at + 1]))
    found.push(
      tags.map((tag) => {
        const entry: Found = { ...tag, block: prose, paired: false }
        if (!tag.closing) {
          open.push(entry)
          if (prose) blocks++
        } else {
          const opener = open.pop()
          if (opener?.block) blocks--
          if (opener) {
            opener.paired = true
            entry.paired = true
            entry.block = opener.block
          } else entry.block = false
        }
        return entry
      })
    )
  })
  // Then the cuts, only at the tags of a block that pairs: one that never closes is text of its line.
  const out = { lines: [] as string[], code: [] as boolean[], raw: [] as boolean[], origins: [] as number[], depths: [] as number[] }
  const push = (line: string, at: number, tags: readonly Found[]): void => {
    out.lines.push(line)
    out.code.push(code[at])
    out.raw.push(raw[at])
    out.origins.push(origins[at])
    out.depths.push(tags.reduce((depth, tag) => depth + (tag.closing ? -1 : 1), 0))
  }
  lines.forEach((line, at) => {
    const tags = found[at]
    const cuts: number[] = []
    tags.forEach((tag, index) => {
      if (!tag.block || !tag.paired) return
      if (!tag.closing && line.slice(cuts[cuts.length - 1] ?? 0, tag.from).trim()) cuts.push(tag.from)
      if (tag.closing && line.slice(tag.to, index + 1 < tags.length ? tags[index + 1].from : undefined).trim()) cuts.push(tag.to)
    })
    if (!cuts.length) return push(line, at, tags)
    let from = 0
    // The tags of each piece, taken in order once.
    let next = 0
    for (const cut of [...cuts, line.length]) {
      const piece = line.slice(from, cut)
      const first = next
      while (next < tags.length && tags[next].from < cut) next++
      const within = tags.slice(first, next)
      // A piece of a code line (one inside a block, whose tags count) stays code, as `noteLinks` reads it.
      if (piece.trim()) push(!from ? piece.trimEnd() : /^\s*<\/?details\b/i.test(piece) ? piece.trim() : code[at] ? `    ${piece.trim()}` : asText(piece.trim()), at, within)
      from = cut
    }
    // The underline of a heading's line that was cut underlines none of its pieces: a blank line ends the last.
    if (at + 1 < lines.length && SETEXT.test(lines[at + 1])) push('', at, [])
  })
  return out
}

/** The code lines, and those of each HTML table block, from its opening tag to its closing one. */
function htmlTableLines(lines: readonly string[], code: readonly boolean[]): boolean[] {
  const raw = [...code]
  for (let at = 0; at < lines.length; at++) {
    const block = code[at] ? null : HTML_BLOCK_OPEN.exec(lines[at])
    if (!block || block[1].toLowerCase() !== 'table') continue
    raw[at] = true
    let depth = tagDepth(lines[at], 'table')
    // Inside the block a line is the block's, indented or quoted: only a fence keeps its tags.
    let fence: string | null = null
    while (depth > 0 && at + 1 < lines.length) {
      at++
      raw[at] = true
      const next = fenceAfter(lines[at], fence)
      if (fence === null && next === null) depth += tagDepth(lines[at], 'table')
      fence = next
    }
  }
  return raw
}

/** HTML that sits inside a line of text, which does not start a block: what carries a paragraph on. */
const INLINE_HTML = 'kbd|mark|b|strong|i|em|code|sub|sup|span|u|s|del|ins|small|abbr|q|cite|var|samp'
/**
 * A line that starts a block rather than carrying a paragraph on: a list item, a quote, a table,
 * a heading, a fence, a setext underline (`===`, `---`), a footnote definition,
 * a definition of a definition list (`: text`), display math, or a tag that is not inline HTML or an autolink.
 */
const BLOCK_START = new RegExp(
  `^\\s*(?:[-*+](?:\\s|$)|\\d+[.)](?:\\s|$)|>|\\||#{1,6}(?:\\s|$)|\`{3}|~{3}|=+\\s*$|-+\\s*$|\\[\\^|:\\s|\\$\\$|<(?!\\/?(?:${INLINE_HTML})\\b|(?:https?:\\/\\/|mailto:)|[^\\s<>@]+@[^\\s<>]+>))`
)

/** A line a paragraph or list item can go on after: not a table, heading, rule, underline, definition or hard break. */
function isOpenProse(line: string): boolean {
  if (!line.trim() || TABLE_LINE.test(line) || headingOf(line)) return false
  if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line) || /^\s*(?:=+|-+)\s*$/.test(line)) return false
  return !/( {2}|\\|<br\s*\/?>)$/i.test(line)
}

/** A line that carries the paragraph before it on, rather than starting a block of its own. */
function continuesProse(line: string): boolean {
  return Boolean(line.trim()) && !BLOCK_START.test(line)
}

/** One quote mark, `>`, and what is before it. */
const QUOTE_MARK = /^ {0,3}>/

/**
 * A line's quote marks, `upTo` at most: how many, and the line without them, each with the space after it. The tabs
 * after a mark are spaces to their stops, from the column they are at, and a tab right after it is that space and the
 * columns it has left, as CommonMark reads them (`>\t` and `> \t` leave two: no indented code).
 */
function unquoted(line: string, upTo: number = Infinity): { depth: number; content: string } {
  let depth = 0
  // Where the rest of the line starts, the spaces of a tab before it that are still the line's, and the column they start at.
  let at = 0
  let spaces = 0
  let column = 0
  while (depth < upTo) {
    let mark = at
    while (spaces + mark - at < 4 && line[mark] === ' ') mark++
    if (spaces + mark - at > 3 || line[mark] !== '>') break
    column += spaces + mark - at + 1
    at = mark + 1
    spaces = 0
    for (; line[at] === ' ' || line[at] === '\t'; at++) spaces += line[at] === '\t' ? 4 - ((column + spaces) % 4) : 1
    if (spaces > 0) {
      spaces--
      column++
    }
    depth++
  }
  return { depth, content: ' '.repeat(spaces) + line.slice(at) }
}

/** The column a line's text starts at, a tab taking it to the next multiple of four. */
function indentColumn(line: string): number {
  let column = 0
  for (const char of line) {
    if (char === ' ') column++
    else if (char === '\t') column += 4 - (column % 4)
    else break
  }
  return column
}

/** The column a list item's text starts at: past its marker and the spaces after it, but one when they are five or more. */
function contentColumn(line: string): number {
  const [, indent, marker, text] = LIST_ITEM.exec(line)!
  const start = indentColumn(indent) + marker.length
  const gap = indentColumn(' '.repeat(start) + line.slice(indent.length + marker.length, line.length - text.length)) - start
  return start + (gap > 4 || !text ? 1 : gap)
}

/** Whether a list item line's own text is an indented code block: nothing but four or more spaces separate it from the marker, and it has text. */
function itemTextIsCode(line: string): boolean {
  const [, indent, marker, text] = LIST_ITEM.exec(line)!
  if (!text) return false
  const start = indentColumn(indent) + marker.length
  return indentColumn(' '.repeat(start) + line.slice(indent.length + marker.length, line.length - text.length)) - start > 4
}

/**
 * A block of lines as the reader sees it, in one pass: the lines with each paragraph's wrapped lines
 * joined (`joined`), and which lines are code, of those joined (`joinedCode`) and of those given
 * (`code`). Code is a fence, in a quote too, from its opening line to its closing one, and an indented
 * code block: a line indented four columns past where its container's text starts (the margin, a
 * quote's, or a list item's), where no paragraph is open and it does not go on a reference definition.
 * A list item's second paragraph and a paragraph's wrapped lines are prose, and a list item is code only
 * when its own text is indented code (`itemTextIsCode`). A paragraph indented less than an item's text
 * ends the item, so a block after it is the margin's. Display math stays as written and is not code.
 */
function readLines(lines: readonly string[]): { joined: string[]; joinedCode: boolean[]; code: boolean[] } {
  const joined: string[] = []
  const joinedCode: boolean[] = []
  const code: boolean[] = []
  const push = (line: string, isCode: boolean): void => {
    joined.push(line)
    joinedCode.push(isCode)
    code.push(isCode)
  }
  let fence: string | null = null
  // How many quote marks the open fence is inside, and the lines before.
  let fenceDepth = 0
  let depth = 0
  let open = false
  // The columns the text of the list items still open starts at, outermost first.
  let items: number[] = []
  // Whether the line before was a reference definition: the line after it goes on no code block.
  let afterDefinition = false
  let math = false
  // The start of the paragraph open, which is all `isOpenProse` reads of a joined one besides the line last joined: the joined text itself grows with the paragraph.
  let head = ''
  // The last line that ends with `$$`: display math opens only where one comes after.
  let lastClose = lines.length - 1
  while (lastClose >= 0 && !lines[lastClose].trimEnd().endsWith('$$')) lastClose--
  for (const [at, line] of lines.entries()) {
    let wasDefinition: boolean = afterDefinition
    afterDefinition = false
    // A fence in a quote ends with the quote.
    if (fence !== null && unquoted(line, fenceDepth).depth < fenceDepth) fence = null
    const quote = unquoted(line, fence !== null ? fenceDepth : Infinity)
    if (quote.depth !== depth) items = []
    // A quote that opens is a new container: no paragraph of the lines before is open in it, nor does it go on a definition.
    if (quote.depth > depth) {
      open = false
      wasDefinition = false
    }
    depth = quote.depth
    const content = quote.content
    const next = fenceAfter(content, fence)
    const inCode = fence !== null || next !== null
    if (fence === null && next !== null) fenceDepth = depth
    fence = next
    if (inCode) {
      push(line, true)
      open = false
      continue
    }
    if (math) {
      push(line, false)
      if (line.trimEnd().endsWith('$$')) math = false
      continue
    }
    if (content.trim() && !LIST_ITEM.test(content)) {
      const column = indentColumn(content)
      // The item this line is inside: the innermost whose text starts at or before it.
      const base = items.filter((start) => start <= column).pop() ?? 0
      // Indented four columns past it where no paragraph is open: a block of code.
      if (!open && !wasDefinition && column >= base + 4) {
        push(line, true)
        continue
      }
      // A paragraph that starts left of an item's text is no part of it, and ends it (and the items inside it).
      if (!open) items = items.filter((start) => start <= column)
    } else if (content.trim()) {
      const start = contentColumn(content)
      // A new item closes those whose text starts past its marker.
      items = items.filter((before) => before <= indentColumn(content))
      items.push(start)
      // Five or more spaces after the marker: the item's text is itself an indented code block.
      if (itemTextIsCode(content)) {
        push(line, true)
        open = false
        continue
      }
    }
    const joins: boolean = open && continuesProse(line)
    if (joins) {
      joined[joined.length - 1] = `${joined[joined.length - 1]} ${line.trim()}`
      code.push(false)
    } else {
      push(line, false)
      head = line.length > 32 ? `${line.slice(0, 32)}x` : line
    }
    // A line that starts with `$$` and has no other opens display math, if a line after it ends with `$$`.
    math = line.trimStart().startsWith('$$') && line.split('$$').length % 2 === 0 && lastClose > at
    // A reference definition that starts a line of its own is not prose another line goes on; nor is a blank quote line.
    afterDefinition = !joins && (isReferenceDefinition(line) || (wasDefinition && definitionTitleOnNextLine(lines[at - 1]) && isTitleLine(line)))
    open = !math && !afterDefinition && isOpenProse(joins ? `${head} ${line.trim()}` : line) && Boolean(content.trim())
  }
  return { joined, joinedCode, code }
}

/**
 * The lines with each paragraph's wrapped lines joined into one: Orca's Markdown breaks the line
 * wherever the file does, so text wrapped at 80 columns would be cut short in a narrow panel.
 * Code fences, display math and indented code blocks (outside a list, whose items hold indented
 * paragraphs) stay as written.
 */
export function joinWrappedLines(lines: readonly string[]): string[] {
  return readLines(lines).joined
}

/** Which of the lines are code, as `readLines` reads them: what no pass of the reader may rewrite. */
export function codeLines(lines: readonly string[]): boolean[] {
  return readLines(lines).code
}

/**
 * Whether a line is indented four spaces or a tab where a block begins: after a blank line, at
 * the start of the lines gathered (the note's first line, or what follows a heading, the front
 * matter or a diagram) or right after a closing fence. An indented code block: no reference is read.
 */
function indentedAfterBlank(lines: readonly string[], at: number, fenceEnd: number = -1): boolean {
  const begins = at === 0 || !lines[at - 1].trim() || fenceEnd === at - 1
  return begins && /^(?: {4}|\t)/.test(lines[at])
}

/** A line of a paragraph: not a table, a quote, a heading, a rule or HTML. */
function isParagraphLine(line: string): boolean {
  return Boolean(line.trim()) && !/^\s*(?:>|\||#{1,6}(?:\s|$)|<|=+\s*$|-{3,}\s*$|\*{3,}\s*$|_{3,}\s*$|\[\^|\$\$)/.test(line) && !LIST_ITEM.test(line)
}

/**
 * The segments with what a fold holds taken out of it, in the order they are drawn: what the reader
 * asks of a note (its files, its images, its headings' colors) reaches a folded block too.
 */
export function allSegments(segments: readonly Segment[]): Segment[] {
  return segments.flatMap((segment) => (segment.kind === 'fold' ? [segment, ...allSegments(segment.segments)] : [segment]))
}

/**
 * A note's text (its front matter gone) as `noteSegments` and the links read it: the lines left once the comments
 * go, which of them are code (a fence or an indented block, `inHtml`: not the first lines of an HTML block), and which
 * are an HTML table handed on whole or code (`raw`), the lines no pass of the reader rewrites.
 */
function readNote(stripped: string, inHtml: boolean = false, origins?: number[]): { uncommented: string; code: boolean[]; raw: boolean[] } {
  // Read from inside an HTML block (`inHtml`), the lines up to the first blank one are the block's
  // HTML, never indented code, as CommonMark reads them.
  const lineCode = (text: string): boolean[] => {
    const lines = text.split('\n').map((line) => line.replace(/\r$/, ''))
    const code = codeLines(lines)
    for (let at = 0; inHtml && at < lines.length && (at === 0 || lines[at].trim()); at++) code[at] = false
    return code
  }
  // The links ask for no origins; with no comment to take out the lines are the text's, and `codeLines` is read once.
  const commented = origins !== undefined || /%%|<!--/.test(stripped)
  const uncommented = commented ? stripComments(stripped, origins, lineCode(stripped)) : stripped
  const code = lineCode(uncommented)
  return { uncommented, code, raw: htmlTableLines(uncommented.split(/\r?\n/), code) }
}

/** The lines as the panel reads them for what it draws: reference links written out and display math as code, each line for line. */
function readableLines(body: string, code: readonly boolean[], raw: readonly boolean[]): string[] {
  return resolveReferenceLinks(
    mathBlocksAsCode(body.split(/\r?\n/), raw),
    code,
    raw.map((isRaw, at) => isRaw && !code[at])
  )
}

/**
 * A note's prose as its links count it, the one reading `noteLinks` and `fileLinks` share, and the one the
 * panel draws: the lines `noteSegments` reads (`readNote`), reference links written out and display math as
 * code, with no line of code (a fence, a quote's or an item's, an indented block, display math) and none of
 * an HTML table handed on whole, nor inline code. A note with none of what changes a line (`needsReading`, before
 * and after its comments go) is its lines as they are, with no `codeLines` pass: the same answer, sooner.
 */
function eachNoteProse(text: string, visit: (prose: string) => void): void {
  if (read?.text !== text) {
    const stripped = stripFrontMatter(text)
    // As `readNote` takes the comments out; one taken out can leave a line indented, so what is left is tested too.
    const uncommented = needsReading(stripped) ? null : /%%|<!--/.test(stripped) ? stripComments(stripped) : stripped
    if (uncommented !== null && (uncommented === stripped || !needsReading(uncommented))) {
      const lines = uncommented.split(/\r?\n/)
      read = { text, lines, skip: lines.map(() => false) }
    } else {
      const { uncommented, code, raw } = readNote(stripped)
      const lines = readableLines(uncommented, code, raw)
      let fence: string | null = null
      // Math became a fence: what the fence holds is code too.
      const skip = lines.map((line, at) => {
        const next = fenceAfter(line.replace(/\r$/, ''), fence)
        const inside = fence !== null || next !== null
        fence = next
        return inside || code[at] || raw[at]
      })
      read = { text, lines, skip }
    }
  }
  eachProse(read.lines, read.skip, visit)
}

/** The last note read for its links: the panel asks for its notes and its files in turn, and the worker for one note at a time. */
let read: { text: string; lines: string[]; skip: boolean[] } | undefined

/** A line whose quote marks and indentation, or those and a list item's marker and the spaces after it, hold four spaces or a tab; or a reference definition. Linear: a marker can only start where the quote marks and indentation end. */
const NEEDS_READING_LINE = /^(?:[> \t]*(?:(?:[-*+]|\d+[.)])[ \t]*?)?(?: {4}|\t)| {0,3}\[[^\]\n]*\]:)/m

/**
 * Whether a note's lines may differ from its text for the links, a superset of what `readNote` and `readableLines`
 * act on: a fence, display math, an HTML table, a reference definition, or a line `NEEDS_READING_LINE` finds, which
 * every line `codeLines` calls code but a fence's is (an item whose text is code included). `links.test.ts` compares
 * both readings on seeded notes.
 */
function needsReading(text: string): boolean {
  return text.includes('```') || text.includes('~~~') || text.includes('$$') || /<table/i.test(text) || NEEDS_READING_LINE.test(text)
}

/**
 * The distinct notes a note links to, in order: `[[wikilinks]]` by their target, Markdown links
 * as the vault path they lead to from `notePath`. Embeds of notes count, each note once; embeds of files, code and comments are left out.
 */
export function noteLinks(text: string, notePath: string): NoteLink[] {
  const links: NoteLink[] = []
  const seen = new Set<string>()
  const add = (label: string, target: string): void => {
    const key = noteKey(target)
    if (!target || seen.has(key)) return
    seen.add(key)
    links.push({ label, target })
  }
  eachNoteProse(text, (prose) => {
    for (const match of prose.matchAll(WIKILINK)) {
      if (!isAttachmentName(match[2].trim())) add(match[2].trim(), match[2].trim())
    }
    for (const match of prose.matchAll(MARKDOWN_LINK)) {
      const path = markdownNoteAddress(match[3] || match[4] || '')
      if (path !== null) add(plainLabel(match[2]) || noteTitleOf(path), joinNotePath(notePath, path))
    }
  })
  return links
}

/**
 * The distinct files other than notes a note links to or embeds, in order (`[[hours.json]]`,
 * `![[plan.pdf]]`, `[plan](files/plan.pdf)`): wikilinks by their target, which the worker looks
 * up as Obsidian does, Markdown links as the vault path they lead to. Embedded images are left
 * out, since the note draws them; so are code and comments.
 */
export function fileLinks(text: string, notePath: string): NoteLink[] {
  const links: NoteLink[] = []
  const seen = new Set<string>()
  eachNoteProse(text, (prose) => {
    // A line of file links alone is drawn where it is, as rows that open them.
    if (fileLineLinks(prose, notePath)) return
    for (const link of fileLinksIn(prose, notePath).links) {
      const key = link.target.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      links.push(link)
    }
  })
  return links
}

/**
 * The note body as Markdown pieces, headings and Obsidian callouts, in order. Headings are
 * their own segments so the panel can draw them with Orca's heading and space the sections.
 * Front matter and comments are dropped; code is shown as written. An image on a line of its own
 * is a segment too, its Markdown path read from `notePath`.
 */
export function noteSegments(text: string, notePath: string = '', inHtml: boolean = false, nesting: number = 0): Segment[] {
  // The lines of the note left after the front matter and the comments, and each one's line in
  // the file: a task says where it is, so a press can find it again.
  const stripped = stripFrontMatter(text)
  const skipped = text.slice(0, text.length - stripped.length).split('\n').length - 1
  const fileOrigins: number[] = []
  const written = stripped.split('\n')
  // Which lines are code, or an HTML table that goes on as HTML, read by no Markdown: no pass rewrites them, comments,
  // block ids, display math and references included.
  const { uncommented, code: codeOf, raw: rawOf } = readNote(stripped, inHtml, fileOrigins)
  const body = stripBlockIds(uncommented, rawOf)
  // A details tag in the middle of a line, put on a line of its own (the lines after it carry on as before).
  // Display math is made code first, line for line, so no tag in it is moved.
  const { lines: bodyLines, code, raw, origins, depths } = splitDetailsLines(mathBlocksAsCode(body.split(/\r?\n/), rawOf), codeOf, rawOf, fileOrigins)
  const segments: Segment[] = []
  // How many inline footnotes the note has had so far: each one's own name, so that no two share one.
  let inlineNotes = 0
  /** The lines as one text with each inline footnote, `^[text]`, a reference footnote whose text ends the piece; `isCode` says which lines are code. */
  const withInlineFootnotes = (lines: readonly string[], isCode: readonly boolean[]): string => {
    const notes: string[] = []
    let code: string | null = null
    const text = lines
      .map((line, at) => {
        const next = fenceAfter(line, code)
        const inCode = code !== null || next !== null || isCode[at]
        code = next
        if (inCode || !line.includes('^[')) return line
        // A footnote may hold a link, an image or code whole, never start or end inside one.
        return replaceInProse(
          line,
          FOOTNOTE,
          (match) => {
            notes.push(`[^inline${++inlineNotes}]: ${match[1].trim()}`)
            return `[^inline${inlineNotes}]`
          },
          () => true
        )
      })
      .join('\n')
    return notes.length ? `${text}\n\n${notes.join('\n')}` : text
  }
  let pending: string[] = []
  let fence: string | null = null
  // The lines gathered, as written: Markdown for Orca to draw, but for the paragraphs and
  // lists that link to notes or files, which the panel draws so their links can be pressed.
  const flushMarkdown = (): void => {
    let plain: string[] = []
    let plainCode: boolean[] = []
    const flushPlain = (): void => {
      for (const chunk of chunkMarkdown(withInlineFootnotes(plain, plainCode))) {
        const images = inlineImages(chunk, notePath, codeLines(chunk.split('\n')))
        segments.push(images.length ? { kind: 'markdown', text: chunk, images } : { kind: 'markdown', text: chunk })
      }
      plain = []
      plainCode = []
    }
    const { joined: gathered, joinedCode: gatheredCode } = readLines(pending)
    // A line that goes on as written (code) or read (prose).
    const keep = (line: string, isCode: boolean): void => {
      plain.push(line)
      plainCode.push(isCode)
    }
    let code: string | null = null
    let fenceEnd = -1
    for (let at = 0; at < gathered.length; at++) {
      const line = gathered[at]
      const after = fenceAfter(line, code)
      if (code !== null && after === null) fenceEnd = at
      const inCode = code !== null || after !== null
      code = after
      if (inCode || gatheredCode[at]) {
        keep(line, true)
        continue
      }
      if (LIST_ITEM.test(line)) {
        // The whole list, so its items look alike: one drawn by Orca and the next by the panel would not.
        let end = at
        while (end + 1 < gathered.length && LIST_ITEM.test(gathered[end + 1]) && !gatheredCode[end + 1]) end++
        const block = gathered.slice(at, end + 1)
        if (block.some((item, index) => needsRuns(item, notePath, !indentedAfterBlank(gathered, at + index, fenceEnd)))) {
          flushPlain()
          segments.push({ kind: 'list', items: block.map((item) => listLine(item, notePath)!) })
        } else for (const item of block) keep(proseLine(item, true), false)
        at = end
        continue
      }
      if (isParagraphLine(line) && needsRuns(line, notePath, !indentedAfterBlank(gathered, at, fenceEnd))) {
        flushPlain()
        segments.push({ kind: 'rich', runs: inlineRuns(line.trim(), notePath) })
        continue
      }
      keep(proseLine(line, true), false)
    }
    flushPlain()
    pending = []
  }
  // Reference links written out, line for line (display math is code already): a task finds its line again.
  const lines = resolveReferenceLinks(
    bodyLines,
    code,
    raw.map((isRaw, at) => isRaw && !code[at])
  )
  // The last line of the list the loop is in, and whether that list holds a numbered task: a numbered
  // list with one is the panel's from its first line to its last, so Orca's Markdown numbers none of it.
  let listEnd = -1
  let listHoldsTask = false
  // The line whose rest after a block's closing tag is read again, and how many blocks of it were read.
  let restAt = -1
  let rests = 0
  for (let i = 0; i < lines.length; i++) {
    if (fence === null && MERMAID_FENCE.test(lines[i])) {
      const open = fenceAfter(lines[i], null)
      const block = [lines[i]]
      let closed = false
      while (i + 1 < lines.length && !closed) {
        i++
        block.push(lines[i])
        closed = fenceAfter(lines[i], open) === null
      }
      flushMarkdown()
      segments.push({ kind: 'diagram', code: block.slice(1, closed ? -1 : undefined).join('\n'), markdown: block.join('\n') })
      continue
    }
    const next = fenceAfter(lines[i], fence)
    const inCode = fence !== null || next !== null
    fence = next
    // An indented code block is code too: no image, file, badge, HTML block or diagram is read in it.
    if (inCode || code[i]) {
      pending.push(lines[i])
      continue
    }
    // An HTML block (a README's `<div align="center">`): what it holds is read like the rest of
    // the note, its tags dropped, and lined up as the block says. Orca's Markdown cannot do it
    // with the tags kept: it draws every image the whole width of the panel.
    // Past `MAX_NESTING` blocks inside one another a block is no more than its lines: tags never closed (a `<p>` or a `<div>` on each line) would nest to the end of the note from each.
    // A line holds at most `MAX_NESTING` blocks one after another (`<p>a</p><p>b</p>`): past them its rest is its text, as
    // written, or each would read the rest of the line again.
    const block = nesting < MAX_NESTING && (i !== restAt || rests < MAX_NESTING) ? HTML_BLOCK_OPEN.exec(lines[i]) : null
    if (block) {
      const held = [lines[i]]
      const name = block[1].toLowerCase()
      // A details block is closed where the split paired its tag: it counts the same tags on every line (`depths`).
      const isDetails = name === 'details'
      let depth = isDetails ? depths[i] : tagDepth(lines[i], name)
      // The depth before the line read last, where the block closes.
      let before = 0
      let blockFence: string | null = null
      while (depth > 0 && i + 1 < lines.length) {
        i++
        held.push(lines[i])
        before = depth
        const after = fenceAfter(lines[i], blockFence)
        const inFence = blockFence !== null || after !== null
        blockFence = after
        // Inside the block a line is the block's, indented or quoted (CommonMark: no indented code interrupts it), so its
        // tags count: only a fence's, or a code span's (`blockTags`), count for nothing.
        if (isDetails) depth += depths[i]
        else if (!inFence) depth += tagDepth(lines[i], name)
      }
      // Any other block closes at the tag of its last line that brings the depth to none (`blockTags`); what follows that tag on
      // its line is no part of it, and is read next as a line of its own, as the split leaves the text after a `</details>`.
      // But a table's: its lines are handed on whole (`htmlTableLines`), the last one too, so `noteLinks` reads no link there.
      let closing: { from: number; to: number } | undefined
      if (!isDetails && name !== 'table' && depth <= 0) for (const tag of blockTags(lines[i], name)) if (!closing && (before += tag.closing ? -1 : 1) <= 0) closing = tag
      const whole = held.join('\n')
      const lastStart = whole.length - lines[i].length
      const text = closing ? whole.slice(0, lastStart + closing.to) : whole
      const open = text.indexOf(block[0].trimStart()) + block[0].trimStart().length
      // A block still open at the end of the note has no closing tag: the tags are paired by depth, so the one that closes an inner block is not its.
      const close = depth > 0 ? -1 : closing ? lastStart + closing.from : text.toLowerCase().lastIndexOf(`</${name}`)
      // Closing tags alone after it close nothing and hold no text: they go, as the block's own tags do.
      const rest = closing ? lines[i].slice(closing.to).trim().replace(/^(?:<\/[A-Za-z][A-Za-z0-9-]*\s*>\s*){1,64}$/, '') : ''
      if (rest) {
        rests = i === restAt ? rests + 1 : 1
        restAt = i
        // On an indented line the rest is past the block, where the line is code (`codeLines`), so it stays code, as
        // written: `noteLinks` reads no link there either.
        const after = code[i] ? `    ${rest}` : asText(rest)
        lines[i--] = after
      }
      const align = alignOf(block[0])
      flushMarkdown()
      if (block[1].toLowerCase() === 'table') {
        // A table is a Markdown table when it can be one; else the whole block goes on as written, its tags
        // with it: dropping the first and the last would leave rows and cells that mean nothing alone.
        for (const chunk of chunkMarkdown(tableMarkdown(text) ?? text)) {
          const images = inlineImages(chunk, notePath, codeLines(chunk.split('\n')))
          segments.push({ kind: 'markdown', text: chunk, ...(images.length ? { images } : {}), ...(align ? { align } : {}) })
        }
        continue
      }
      // What is inside is read from a piece of the file: its line numbers are not the file's.
      const readInner = (inner: string, inHtml: boolean = true): Segment[] =>
        noteSegments(inner, notePath, inHtml, nesting + 1).map(function line(segment): Segment {
          // A fold takes the alignment to what it folds.
          if (segment.kind === 'fold') return { ...segment, segments: segment.segments.map(line) }
          if (segment.kind === 'tasks') return { ...segment, items: segment.items.map(({ line: _line, raw: _raw, renumber: _renumber, ...task }) => task) }
          // A block inside keeps its own alignment; only what can be lined up takes this one.
          const alignable = segment.kind === 'markdown' || segment.kind === 'heading' || segment.kind === 'image' || segment.kind === 'badges'
          return align && alignable && !('align' in segment) ? { ...segment, align } : segment
        })
      const inner = text.slice(open, close >= open ? close : undefined)
      if (block[1].toLowerCase() !== 'details') {
        segments.push(...readInner(inner))
        continue
      }
      // A details block is read by one rule (`readDetails`): a fold, shut unless it has `open`, or its body
      // with its own summaries as bold lines; the blocks it holds are read the same way, each by its own.
      const details = readDetails(inner, close >= open)
      if (details.fold) segments.push({ kind: 'fold', title: details.title, open: htmlFlag(block[0].slice(0, block[0].indexOf('>') + 1), 'open'), segments: readInner(details.body, !details.afterBlank) })
      else segments.push(...readInner(details.body))
      continue
    }
    if (i > listEnd && LIST_ITEM.test(lines[i])) {
      listEnd = i
      // The list runs through the lines under its items (wrapped, lazy or deeper) up to a blank line or the line
      // that starts another block, as the gathering of a list does once wrapped lines are joined.
      while (listEnd + 1 < lines.length && (LIST_ITEM.test(lines[listEnd + 1]) || (continuesProse(lines[listEnd + 1]) && !RULE.test(lines[listEnd + 1])))) listEnd++
      listHoldsTask = lines.slice(i, listEnd + 1).some((item) => NUMBERED.test(item) && TASK.test(item))
    }
    if (i <= listEnd && listHoldsTask && NUMBERED.test(lines[i]) && !TASK.test(lines[i])) {
      // An item that is no task, drawn with its marker as written and no box.
      const [, indent, marker, text] = LIST_ITEM.exec(lines[i])!
      flushMarkdown()
      // Its text is what the list item had before: runs when it links to a note or a file, so those can be pressed, else Markdown with its images.
      const level = Math.floor(indent.replace(/\t/g, '  ').length / 2)
      const images = inlineImages(text, notePath)
      const item: Task = needsRuns(lines[i], notePath)
        ? { level, status: 'todo', text: proseLine(text), marker, plain: true, runs: inlineRuns(text, notePath) }
        : { level, status: 'todo', text: proseLine(text), marker, plain: true, ...(images.length ? { images } : {}) }
      const last = segments[segments.length - 1]
      if (last && last.kind === 'tasks') last.items.push(item)
      else segments.push({ kind: 'tasks', items: [item] })
      continue
    }
    const files = fileLineLinks(lines[i], notePath)
    if (files) {
      flushMarkdown()
      const last = segments[segments.length - 1]
      if (last && last.kind === 'files') last.items.push(...files)
      else segments.push({ kind: 'files', items: files })
      continue
    }
    const badges = badgesOnLine(lines[i])
    if (badges) {
      flushMarkdown()
      const last = segments[segments.length - 1]
      if (last && last.kind === 'badges') last.items.push(...badges)
      else segments.push({ kind: 'badges', items: badges })
      continue
    }
    const image = htmlImageOnLine(lines[i], notePath) || imageOnLine(lines[i], notePath)
    if (image) {
      flushMarkdown()
      segments.push({ kind: 'image', ...image })
      continue
    }
    const line = proseLine(lines[i])
    const heading = headingOf(line)
    if (heading) {
      flushMarkdown()
      const level = headingLevel(heading[1])
      const icon = headingIcon(lines[i], notePath)
      const raw = throughTags(heading[2], (head) => head.replace(HTML_TAG, '')).trim()
      const plain = headingOf(plainLine(lines[i]))
      const text = plain ? headingText(throughTags(plain[2], (head) => head.replace(HTML_TAG, '')).trim()) : headingText(raw)
      // A `##` or deeper heading with anything in it (marks, a link, an image) is drawn as runs, so every piece is
      // a Heading of its level; a `#` one stays Markdown unless it links to a note or a file, which Markdown cannot open.
      // A footnote reference (`[^1]`) in it reads as `^1`, as the plain heading always showed it: it is no reason for runs.
      const noted = (value: string): string => value.replace(/\[\^([^\][\s]+)\]/g, '^$1')
      const written = noted(headingOf(throughTags(lines[i], (head) => head.replace(HTML_TAG, '')))?.[2] ?? '')
      // A `#` one only when it links to a note or a file: its text then is Markdown pieces between buttons.
      const headRuns = level > 1 || written.includes('[[') || written.includes('](') ? inlineRuns(written, notePath) : []
      const form =
        level > 1
          ? text !== noted(raw) || needsRuns(written, notePath) ? { runs: headRuns } : {}
          : headRuns.some((run) => run.kind === 'note' || run.kind === 'file') ? { runs: headRuns } : {}
      segments.push({ kind: 'heading', level, text, markdown: `${'#'.repeat(level)} ${raw}`, ...form, ...(icon ? { icon } : {}) })
      continue
    }
    const start = CALLOUT_START.exec(line)
    if (!start) {
      const task = taskOnLine(line)
      if (!task) {
        pending.push(lines[i])
        continue
      }
      flushMarkdown()
      const origin = origins[i]
      // `raw` is the line of the file, with its comments: the line read above is not.
      const placed =
        origin === undefined
          ? task
          : {
              ...task,
              line: skipped + origin + 1,
              raw: origin < written.length - 1 ? written[origin].replace(/\r$/, '') : written[origin],
              ...(task.marker !== undefined ? { renumber: renumberable(written, origin) } : {})
            }
      const last = segments[segments.length - 1]
      if (last && last.kind === 'tasks') last.items.push(placed)
      else segments.push({ kind: 'tasks', items: [placed] })
      continue
    }
    flushMarkdown()
    const titled = CALLOUT_START.exec(plainLine(lines[i]))
    const quoted: string[] = []
    while (i + 1 < lines.length && QUOTE_LINE.test(lines[i + 1])) {
      i++
      quoted.push(lines[i].replace(QUOTE_LINE, ''))
    }
    // Code in a callout, a fence or an indented block, stays as written.
    const quotedCode = codeLines(quoted)
    segments.push(calloutOf(start[1], start[2], titled ? titled[3] : start[3], quoted.map((line, at) => (quotedCode[at] ? line : proseLine(line))), quoted))
  }
  flushMarkdown()
  return segments
}
