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
import { alignOf, HTML_BLOCK_OPEN, HTML_IMAGE, HTML_TAG, htmlAttribute, htmlFlag, readDetails, readInlineMarks, tableMarkdown, tagRegion, throughTags, wholeLinesOf } from './html'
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

/** The tags of each block name, open or closing (`<details>`, `</div>`), as `blockTags` finds them: the name ends as `HTML_BLOCK_OPEN`'s. */
const BLOCK_TAGS = new Map(['div', 'p', 'center', 'details', 'table', 'picture', 'section'].map((name) => [name, new RegExp(String.raw`<(\/?)${name}(?=[\s/>])[^>]{0,${TAG_MAX}}>`, 'gi')]))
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

/** Every tag of an HTML block name a line holds, in code, escaped or in a link's text too: the loosest reading (`READINGS`). */
const EVERY_TAG = new Map([...BLOCK_TAGS].map(([name, pattern]) => [name, new RegExp(pattern.source, 'gi')]))
function everyTag(line: string, name: string): { from: number; to: number; closing: boolean }[] {
  const lower = line.toLowerCase()
  if (!lower.includes(`<${name}`) && !lower.includes(`</${name}`)) return []
  return [...line.matchAll(EVERY_TAG.get(name)!)].map((match) => ({ from: match.index, to: match.index + match[0].length, closing: !!match[1] }))
}

/**
 * The readings of an HTML block's tags, strictest first; a block closes by the first that closes it, the same for every
 * block, details included. 0, as CommonMark: the tags `blockTags` counts, on no line of code (`codeLines`: an indented or
 * quoted line goes on the HTML only with no blank line before it) or of a fence. 1: those of indented and quoted lines too
 * (a README's tags, indented inside a div with blank lines between them). 2: every tag outside a fence, in code, escaped
 * or in a link's text too, as `main` read them, so no block it closed is left open. A block none closes holds the rest of
 * the note.
 */
const READINGS = 3
/** The tags of `name` a line holds by a reading (`READINGS`). */
function readTags(line: string, name: string, reading: number, isCode: boolean, fenced: boolean): { from: number; to: number; closing: boolean }[] {
  if (fenced || (reading === 0 && isCode)) return []
  return reading === 2 ? everyTag(line, name) : blockTags(line, name)
}

/** How many tags a list opens, less those it closes. */
function netDepth(tags: readonly { closing: boolean }[]): number {
  return tags.reduce((depth, tag) => depth + (tag.closing ? -1 : 1), 0)
}

/** The lines inside a fence, its own included. */
function fencedLines(lines: readonly string[]): boolean[] {
  let fence: string | null = null
  return lines.map((line) => {
    const next = fenceAfter(line, fence)
    const inside = fence !== null || next !== null
    fence = next
    return inside
  })
}

/** The first of `values` from `from` on that is at most `limit`, or -1: a tree of their least values, each answer in time that grows with the logarithm of their number. */
function lowest(values: readonly number[]): (from: number, limit: number) => number {
  let size = 1
  while (size < values.length) size *= 2
  const least = new Array<number>(2 * size).fill(Infinity)
  values.forEach((value, at) => (least[size + at] = value))
  for (let node = size - 1; node > 0; node--) least[node] = Math.min(least[2 * node], least[2 * node + 1])
  return (from, limit) => {
    if (from >= values.length) return -1
    let node = from + size
    for (;;) {
      if (least[node] <= limit) {
        while (node < size) node = least[2 * node] <= limit ? 2 * node : 2 * node + 1
        return node - size
      }
      // Up while this is a right child, then on to the next subtree to the right.
      while (node & 1) {
        node >>= 1
        if (node <= 1) return -1
      }
      node++
    }
  }
}

/**
 * Where an HTML block closes (`READINGS`): for one whose opening tag is on line `at`, which reads `line` now (the rest of a
 * line after a block on it), the line of its closing tag, the reading that closes it and the block's depth before that
 * line; undefined when none does. Each reading of a name is read once over the lines, when first asked, as the depth after
 * each line that holds its tags; a block is then found in time that grows with the logarithm of those lines, so however
 * many blocks only a looser reading closes, the note is read in time that grows with its size.
 */
function blockCloser(lines: readonly string[], code: readonly boolean[]): (at: number, name: string, line: string) => { at: number; reading: number; before: number } | undefined {
  const written = [...lines]
  const fenced = fencedLines(written)
  const built = new Map<string, { at: number[]; depth: number[]; firstAtMost: (from: number, limit: number) => number }>()
  // The tags `blockTags` finds on each line, which the first two readings share.
  const counted = new Map<string, ReturnType<typeof blockTags>[]>()
  const build = (name: string, reading: number) => {
    const key = `${name} ${reading}`
    const known = built.get(key)
    if (known) return known
    const at: number[] = []
    const depth: number[] = []
    let sum = 0
    const shared = reading < 2 ? counted.get(name) ?? counted.set(name, written.map((line, index) => (fenced[index] ? [] : blockTags(line, name)))).get(name)! : undefined
    written.forEach((line, index) => {
      const tags = shared ? (reading === 0 && code[index] ? [] : shared[index]) : readTags(line, name, reading, code[index], fenced[index])
      if (!tags.length) return
      sum += netDepth(tags)
      at.push(index)
      depth.push(sum)
    })
    const found = { at, depth, firstAtMost: lowest(depth) }
    built.set(key, found)
    return found
  }
  return (at, name, line) => {
    for (let reading = 0; reading < READINGS; reading++) {
      const own = netDepth(readTags(line, name, reading, false, false))
      if (own <= 0) return { at, reading, before: 0 }
      const { at: lineAt, depth, firstAtMost } = build(name, reading)
      // The first line after `at` that holds its tags, and the depth of the note through `at`.
      let from = 0
      for (let to = lineAt.length; from < to; ) {
        const middle = (from + to) >> 1
        if (lineAt[middle] <= at) from = middle + 1
        else to = middle
      }
      const through = from ? depth[from - 1] : 0
      // The block closes where the note's depth is back to what it was before its own tags.
      const limit = through - own
      const found = firstAtMost(from, limit)
      if (found >= 0) return { at: lineAt[found], reading, before: (found > from ? depth[found - 1] : through) - limit }
    }
    return undefined
  }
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
 * with no indentation and is text (`asText`). Each piece keeps the origin of its line, and says it is not the whole of it
 * (`whole`). `code`, `raw` and `origins` are given and answered line for line.
 */
function splitDetailsLines(lines: readonly string[], code: readonly boolean[], raw: readonly boolean[], origins: readonly number[], inHtml: boolean): { lines: string[]; code: boolean[]; raw: boolean[]; origins: number[]; depths: number[]; whole: boolean[] } {
  type Found = ReturnType<typeof blockTags>[number] & { block: boolean; paired: boolean; counts: boolean }
  // Every tag of each reading (`READINGS`), paired over the whole note: a closing tag with the last one still open. Never in
  // a fence or an HTML table. The first two share the tags `blockTags` finds; each past the first is read only when asked.
  const fenced = fencedLines(lines)
  type Read = { at: number; from: number; to: number; closing: boolean; partner: number }
  const counted = lines.map((line, at) => (fenced[at] || (raw[at] && !code[at]) ? [] : blockTags(line, 'details')))
  const readings: Read[][] = []
  const reading = (which: number): Read[] => {
    const known = readings[which]
    if (known) return known
    const list: Read[] = []
    const open: number[] = []
    lines.forEach((line, at) => {
      const tags = which === 2 ? (fenced[at] || (raw[at] && !code[at]) ? [] : everyTag(line, 'details')) : which === 0 && code[at] ? [] : counted[at]
      for (const tag of tags) {
        const entry: Read = { at, ...tag, partner: -1 }
        if (!tag.closing) open.push(list.length)
        else if (open.length) {
          const opener = open.pop()!
          entry.partner = opener
          list[opener].partner = list.length
        }
        list.push(entry)
      }
    })
    return (readings[which] = list)
  }
  // Where each tag of a reading is in it, by line and place: asked only for an opening tag the readings before leave open.
  const places: Map<string, number>[] = []
  const indexIn = (which: number, tag: Read): number => {
    places[which] ??= new Map(reading(which).map((entry, index) => [`${entry.at} ${entry.from}`, index]))
    return places[which].get(`${tag.at} ${tag.from}`) ?? -1
  }
  // Where a tag opens a block: on a paragraph's line (no heading, quote, table row, list item or setext heading's), but not
  // first on a line indented four columns at the top, which starts no block (`INDENTED_FOUR`).
  const prose = (tag: Read): boolean => {
    const line = lines[tag.at]
    if (STRUCTURED.test(line) || LIST_ITEM.test(line) || (tag.at + 1 < lines.length && SETEXT.test(lines[tag.at + 1]))) return false
    return inHtml || !INDENTED_FOUR.test(line) || !!line.slice(0, tag.from).trim()
  }
  // Then each block by the strictest reading that closes it, the tags it holds paired by that reading; a tag of no block
  // stays text of its line: an opening one still counts, as a block that holds the rest of the note, a closing one not.
  const found: Found[][] = lines.map(() => [])
  const strict = reading(0)
  for (let t = 0; t < strict.length; ) {
    const tag = strict[t]
    // A tag in the middle of a line that the strict reading leaves open is text of its line, never a block that holds the
    // rest of the note, so no looser reading is sought for it: one would only take in what follows it.
    const tried = lines[tag.at].slice(0, tag.from).trim() ? 1 : READINGS
    let which = 0
    let start = t
    if (!tag.closing) for (; which < tried; which++) if ((start = which ? indexIn(which, tag) : t) >= 0 && reading(which)[start].partner >= 0) break
    if (tag.closing || which === tried) {
      found[tag.at].push({ from: tag.from, to: tag.to, closing: tag.closing, block: !tag.closing && prose(tag), paired: false, counts: !tag.closing })
      t++
      continue
    }
    const list = reading(which)
    const last = list[list[start].partner]
    for (let k = start; list[k] !== last; k++) {
      const entry = list[k]
      found[entry.at].push({ from: entry.from, to: entry.to, closing: entry.closing, block: prose(entry.closing ? list[entry.partner] : entry), paired: true, counts: true })
    }
    found[last.at].push({ from: last.from, to: last.to, closing: true, block: prose(list[start]), paired: true, counts: true })
    while (t < strict.length && (strict[t].at < last.at || (strict[t].at === last.at && strict[t].from <= last.from))) t++
  }
  // Then the cuts, only at the tags of a block that pairs: one that never closes is text of its line.
  const out = { lines: [] as string[], code: [] as boolean[], raw: [] as boolean[], origins: [] as number[], depths: [] as number[], whole: [] as boolean[] }
  const push = (line: string, at: number, tags: readonly Found[], whole: boolean = false): void => {
    out.lines.push(line)
    out.whole.push(whole)
    out.code.push(code[at])
    out.raw.push(raw[at])
    out.origins.push(origins[at])
    out.depths.push(tags.reduce((depth, tag) => depth + (!tag.counts ? 0 : tag.closing ? -1 : 1), 0))
  }
  lines.forEach((line, at) => {
    const tags = found[at]
    const cuts: number[] = []
    tags.forEach((tag, index) => {
      if (!tag.block || !tag.paired) return
      if (!tag.closing && line.slice(cuts[cuts.length - 1] ?? 0, tag.from).trim()) cuts.push(tag.from)
      if (tag.closing && line.slice(tag.to, index + 1 < tags.length ? tags[index + 1].from : undefined).trim()) cuts.push(tag.to)
    })
    if (!cuts.length) return push(line, at, tags, true)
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

/** A line indented four columns or more (a tab to the next stop of four): at the top of a note it starts no HTML block, as in CommonMark. */
const INDENTED_FOUR = /^(?: {4}| {0,3}\t)/

/** The code lines, and those of each HTML table block, from its opening tag to its closing one (`blockCloser`); `inHtml` as `readNote` has it. */
function htmlTableLines(lines: readonly string[], code: readonly boolean[], inHtml: boolean): boolean[] {
  const raw = [...code]
  let closer: ReturnType<typeof blockCloser> | undefined
  for (let at = 0; at < lines.length; at++) {
    const block = code[at] || (!inHtml && INDENTED_FOUR.test(lines[at])) ? null : HTML_BLOCK_OPEN.exec(lines[at])
    if (!block || block[1].toLowerCase() !== 'table') continue
    closer ??= blockCloser(lines, code)
    const end = closer(at, 'table', lines[at])?.at ?? lines.length - 1
    for (; at < end; at++) raw[at] = true
    raw[at] = true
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

/** How many of the open items' text columns (`items`, which grow from the outermost) are at most `column`: found by halving, so a deep list costs its lines, not their depth each. */
function itemsUpTo(items: readonly number[], column: number): number {
  let low = 0
  let high = items.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (items[middle] <= column) low = middle + 1
    else high = middle
  }
  return low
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
      const inside = itemsUpTo(items, column)
      const base = inside ? items[inside - 1] : 0
      // Indented four columns past it where no paragraph is open: a block of code.
      if (!open && !wasDefinition && column >= base + 4) {
        push(line, true)
        continue
      }
      // A paragraph that starts left of an item's text is no part of it, and ends it (and the items inside it).
      if (!open) items.length = inside
    } else if (content.trim()) {
      const start = contentColumn(content)
      // A new item closes those whose text starts past its marker.
      items.length = itemsUpTo(items, indentColumn(content))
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
  return { uncommented, code, raw: htmlTableLines(uncommented.split(/\r?\n/), code, inHtml) }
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
 * Where the lines of a text read from inside an HTML block are in the file: the file's lines, and for each line of the text the
 * one of the file it is whole, or undefined for one cut out of a longer line or made by the reader.
 */
type Place = { file: readonly string[]; at: readonly (number | undefined)[] }

/**
 * The note body as Markdown pieces, headings and Obsidian callouts, in order. Headings are
 * their own segments so the panel can draw them with Orca's heading and space the sections.
 * Front matter and comments are dropped; code is shown as written. An image on a line of its own
 * is a segment too, its Markdown path read from `notePath`. `place` is given for what an HTML block holds (`Place`).
 */
export function noteSegments(text: string, notePath: string = '', inHtml: boolean = false, nesting: number = 0, place?: Place): Segment[] {
  // The lines of the note left after the front matter and the comments, and each one's line in
  // the file: a task says where it is, so a press can find it again.
  const stripped = stripFrontMatter(text)
  const skipped = text.slice(0, text.length - stripped.length).split('\n').length - 1
  const fileOrigins: number[] = []
  // The file's lines, and the lines of this text that are whole lines of it: read only for a task or a block.
  let fileLines: readonly string[] | undefined
  const file = (): readonly string[] => (fileLines ??= place?.file ?? text.split('\n'))
  let ownLines: Set<number | undefined> | undefined
  // Which lines are code, or an HTML table that goes on as HTML, read by no Markdown: no pass rewrites them, comments,
  // block ids, display math and references included.
  const { uncommented, code: codeOf, raw: rawOf } = readNote(stripped, inHtml, fileOrigins)
  const body = stripBlockIds(uncommented, rawOf)
  // A details tag in the middle of a line, put on a line of its own (the lines after it carry on as before).
  // Display math is made code first, line for line, so no tag in it is moved.
  const { lines: bodyLines, code, raw, origins, depths, whole: wholeLine } = splitDetailsLines(mathBlocksAsCode(body.split(/\r?\n/), rawOf), codeOf, rawOf, fileOrigins, inHtml)
  /** The line of the file that line `at` of the lines read is whole, or undefined. */
  const fileLine = (at: number): number | undefined => (!wholeLine[at] ? undefined : place ? place.at[skipped + origins[at]] : skipped + origins[at])
  /**
   * Whether ticking the numbered task on line `at` of the file may renumber its list (`renumberRun`, which the worker reads
   * in the file too): inside an HTML block, only when every line it renumbers is a whole line of the block.
   */
  const renumbers = (at: number): boolean => {
    const run = renumberRun(file(), at)
    if (run === null || !place) return run !== null
    ownLines ??= new Set(place.at)
    for (let line = at; line < at + run; line++) if (!ownLines.has(line)) return false
    return true
  }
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
  // Where each block but a details one closes (`blockCloser`), from the lines as the first block finds them: the loop changes only the line it is on.
  let closeOf: ReturnType<typeof blockCloser> | undefined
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
    // A line of an HTML table whose opening tag a block before took in (`htmlTableLines` reads the note whole) goes on as
    // written, as the table's own lines do: `noteLinks` reads no link there.
    if (raw[i] && !(HTML_BLOCK_OPEN.exec(lines[i])?.[1].toLowerCase() === 'table')) {
      const held = [lines[i]]
      while (i + 1 < lines.length && raw[i + 1] && !code[i + 1]) held.push(lines[++i])
      flushMarkdown()
      for (const chunk of chunkMarkdown(held.join('\n'))) segments.push({ kind: 'markdown', text: chunk })
      continue
    }
    // An HTML block (a README's `<div align="center">`): what it holds is read like the rest of
    // the note, its tags dropped, and lined up as the block says. Orca's Markdown cannot do it
    // with the tags kept: it draws every image the whole width of the panel.
    // Past `MAX_NESTING` blocks inside one another a block is no more than its lines: tags never closed (a `<p>` or a `<div>` on each line) would nest to the end of the note from each.
    // A line holds at most `MAX_NESTING` blocks one after another (`<p>a</p><p>b</p>`): past them its rest is its text, as
    // written, or each would read the rest of the line again.
    // At the top of a note a line indented four columns that is no code goes on a paragraph (a lazy line of a quote, an
    // item's text): it starts no block. Inside one, a README indents the blocks it holds.
    let block = nesting < MAX_NESTING && (i !== restAt || rests < MAX_NESTING) && (inHtml || !INDENTED_FOUR.test(lines[i])) ? HTML_BLOCK_OPEN.exec(lines[i]) : null
    // What follows a block's closing tag on its line opens a block only where one closes it: a tag in the middle of a line
    // never holds the rest of the note. Never a details block (the split cuts one that pairs onto a line of its own) or a
    // table (`htmlTableLines` reads only those that start a line).
    if (block && i === restAt) {
      const name = block[1].toLowerCase()
      if (name === 'details' || name === 'table' || !(closeOf ??= blockCloser(lines, code))(i, name, lines[i])) block = null
    }
    if (block) {
      // The first line the block holds: its line of the file says where what it holds is.
      const first = i
      const held = [lines[i]]
      const name = block[1].toLowerCase()
      // A details block is closed where the split paired its tag: it counts the same tags on every line (`depths`).
      const isDetails = name === 'details'
      let depth = 1
      // The depth before the line read last, where the block closes, and the reading that closes it (`READINGS`).
      let before = 0
      let reading = 0
      if (isDetails) {
        depth = depths[i]
        while (depth > 0 && i + 1 < lines.length) {
          i++
          held.push(lines[i])
          depth += depths[i]
        }
      } else {
        closeOf ??= blockCloser(lines, code)
        const found = closeOf(i, name, lines[i])
        const end = found ? found.at : lines.length - 1
        while (i < end) held.push(lines[++i])
        if (found) ({ before, reading } = found)
        depth = found ? 0 : 1
      }
      // Any other block closes at the tag of its last line that brings the depth to none, by the reading that closes it;
      // what follows that tag on its line is no part of it, and is read next as a line of its own, as the split leaves the
      // text after a `</details>`. But a table's: its lines are handed on whole (`htmlTableLines`), the last one too, so
      // `noteLinks` reads no link there.
      let closing: { from: number; to: number } | undefined
      if (!isDetails && name !== 'table' && depth <= 0) for (const tag of readTags(lines[i], name, reading, false, false)) if (!closing && (before += tag.closing ? -1 : 1) <= 0) closing = tag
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
        // What is left of the line is no whole line of the file.
        wholeLine[i] = false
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
      // What is inside is read from a piece of the file: each of its lines is at the line of the file it is whole
      // (`wholeLinesOf`, of the lines held, from the first one's), or nowhere, so a task on it keeps its line or none.
      const inner = text.slice(open, close >= open ? close : undefined)
      const heldAt = wholeLinesOf(inner, [{ at: 0, from: open, length: inner.length }], whole)
      const readInner = (inner: string, inHtml: boolean = true, lineOf: readonly (number | undefined)[] = heldAt): Segment[] =>
        noteSegments(inner, notePath, inHtml, nesting + 1, { file: file(), at: lineOf.map((at) => (at === undefined ? undefined : fileLine(first + at))) }).map(function line(segment): Segment {
          // A fold takes the alignment to what it folds.
          if (segment.kind === 'fold') return { ...segment, segments: segment.segments.map(line) }
          // A block inside keeps its own alignment; only what can be lined up takes this one.
          const alignable = segment.kind === 'markdown' || segment.kind === 'heading' || segment.kind === 'image' || segment.kind === 'badges'
          return align && alignable && !('align' in segment) ? { ...segment, align } : segment
        })
      if (block[1].toLowerCase() !== 'details') {
        segments.push(...readInner(inner))
        continue
      }
      // A details block is read by one rule (`readDetails`): a fold, shut unless it has `open`, or its body
      // with its own summaries as bold lines; the blocks it holds are read the same way, each by its own.
      const details = readDetails(inner, close >= open)
      const bodyAt = details.lines.map((at) => (at === undefined ? undefined : heldAt[at]))
      if (details.fold) segments.push({ kind: 'fold', title: details.title, open: htmlFlag(block[0].slice(0, block[0].indexOf('>') + 1), 'open'), segments: readInner(details.body, !details.afterBlank, bodyAt) })
      else segments.push(...readInner(details.body, true, bodyAt))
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
      const at = fileLine(i)
      // `raw` is the line of the file, with its comments: the line read above is not.
      const placed = at === undefined ? task : { ...task, line: at + 1, raw: at < file().length - 1 ? file()[at].replace(/\r$/, '') : file()[at], ...(task.marker !== undefined ? { renumber: renumbers(at) } : {}) }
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
