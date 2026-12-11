/**
 * A note's body as the segments the panel draws, in order.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { chunkMarkdown, TABLE_LINE } from './chunks'
import { fenceAfter, inlineMathAsCode, mapOutsideCode, mathBlocksAsCode, replaceInProse, stripBlockIds, stripComments } from './code'
import { stripFrontMatter } from './front-matter'
import { alignOf, HTML_BLOCK_OPEN, HTML_IMAGE, HTML_TAG, htmlAttribute, readInlineMarks, summaryAsBold, tableMarkdown } from './html'
import { badgesOnLine, htmlImageOnLine, imageOnLine, inlineImages, vaultImage } from './images'
import { inlineRuns, LIST_ITEM, listLine, needsRuns } from './inline'
import { fileLineLinks, imageEmbedsAsMarkdown, isReferenceDefinition, replaceNoteLinks, resolveReferenceLinks } from './links'
import { headingText } from './plain'
import { fieldsTickable, readTaskFields, repeatUnread, ruleNotRead } from './task-fields'
import type { CalloutSegment, CalloutTone, HeadingLevel, Segment, Task, TaskStatus } from './types'

const CALLOUT_START = /^>\s*\[!([A-Za-z-]+)\][+-]?\s*(.*)$/
const QUOTE_LINE = /^>\s?/

const MERMAID_FENCE = /^\s*(`{3,}|~{3,})\s*mermaid\s*$/i
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/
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
function proseLine(line: string, images: boolean = false): string {
  // Embeds first, so that an image's caption is whole for the rest; math next, so that what it became (code) is too.
  const embeds = images ? imageEmbedsAsMarkdown(line) : line
  const math = inlineMathAsCode(replaceInProse(embeds, /<(www\.[^\s<>]+)>/gi, (match) => match[1], (part) => /^www\./i.test(part)))
  return mapOutsideCode(readInlineMarks(math), replaceNoteLinks)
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
function calloutOf(type: string, title: string, body: readonly string[]): CalloutSegment {
  // A callout's title is plain text: the bold of a link would show as asterisks.
  const head = { kind: 'callout' as const, tone: calloutTone(type), title: headingText(title) || capitalized(type) }
  const first = body.findIndex((line) => CALLOUT_START.test(line))
  if (first < 0) return { ...head, text: joinWrappedLines(body).join('\n') }
  const nested: NonNullable<CalloutSegment['nested']> = []
  const text = (lines: readonly string[]): string => joinWrappedLines(trimmedLines(lines)).join('\n')
  let at = first
  while (at < body.length) {
    const start = CALLOUT_START.exec(body[at])!
    let end = at + 1
    while (end < body.length && QUOTE_LINE.test(body[end])) end++
    let next = end
    while (next < body.length && !CALLOUT_START.test(body[next])) next++
    nested.push({ callout: calloutOf(start[1], start[2], body.slice(at + 1, end).map((line) => line.replace(QUOTE_LINE, ''))), text: text(body.slice(end, next)) })
    at = next
  }
  return { ...head, text: text(body.slice(0, first)), nested }
}

/** The vault image a heading line shows before its text, in HTML; undefined when it has none. */
function headingIcon(line: string, notePath: string): string | undefined {
  const tag = (line.match(HTML_IMAGE) || [])[0]
  return tag ? vaultImage(htmlAttribute(tag, 'src') || '', notePath) : undefined
}

/** How many of `tag` a line opens, less the ones it closes. */
function tagDepth(line: string, tag: string): number {
  const opens = line.match(new RegExp(`<${tag}\\b[^>]*>`, 'gi'))?.length || 0
  const closes = line.match(new RegExp(`</${tag}\\s*>`, 'gi'))?.length || 0
  return opens - closes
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
  if (!line.trim() || TABLE_LINE.test(line) || HEADING.test(line)) return false
  if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line) || /^\s*(?:=+|-+)\s*$/.test(line)) return false
  return !/( {2}|\\|<br\s*\/?>)$/i.test(line)
}

/** A line that carries the paragraph before it on, rather than starting a block of its own. */
function continuesProse(line: string): boolean {
  return Boolean(line.trim()) && !BLOCK_START.test(line)
}

/**
 * The lines with each paragraph's wrapped lines joined into one: Orca's Markdown breaks the line
 * wherever the file does, so text wrapped at 80 columns would be cut short in a narrow panel.
 * Code fences, display math and indented code blocks (outside a list, whose items hold indented
 * paragraphs) stay as written.
 */
export function joinWrappedLines(lines: readonly string[]): string[] {
  const out: string[] = []
  let fence: string | null = null
  let open = false
  let inList = false
  let math = false
  for (const [at, line] of lines.entries()) {
    const next = fenceAfter(line, fence)
    const inCode = fence !== null || next !== null
    fence = next
    if (inCode) {
      out.push(line)
      open = false
      continue
    }
    if (math) {
      out.push(line)
      if (line.trimEnd().endsWith('$$')) math = false
      continue
    }
    if (line.trim() && !LIST_ITEM.test(line)) {
      // Indented four columns where no paragraph is open and no list is: a block of code.
      if (!inList && !open && /^(?: {4}|\t)/.test(line)) {
        out.push(line)
        continue
      }
      if (!open && !/^\s/.test(line)) inList = false
    } else if (line.trim()) inList = true
    const joins: boolean = open && continuesProse(line)
    if (joins) out[out.length - 1] = `${out[out.length - 1]} ${line.trim()}`
    else out.push(line)
    // A line that starts with `$$` and has no other opens display math, if a line after it ends with `$$`.
    math = line.trimStart().startsWith('$$') && line.split('$$').length % 2 === 0 && lines.slice(at + 1).some((later) => later.trimEnd().endsWith('$$'))
    // A reference definition that starts a line of its own is not prose another line goes on.
    open = !math && !(!joins && isReferenceDefinition(line)) && isOpenProse(out[out.length - 1])
  }
  return out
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
 * The note body as Markdown pieces, headings and Obsidian callouts, in order. Headings are
 * their own segments so the panel can draw them with Orca's heading and space the sections.
 * Front matter and comments are dropped; code is shown as written. An image on a line of its own
 * is a segment too, its Markdown path read from `notePath`.
 */
export function noteSegments(text: string, notePath: string = ''): Segment[] {
  // The lines of the note left after the front matter and the comments, and each one's line in
  // the file: a task says where it is, so a press can find it again.
  const stripped = stripFrontMatter(text)
  const skipped = text.slice(0, text.length - stripped.length).split('\n').length - 1
  const origins: number[] = []
  const written = stripped.split('\n')
  const body = stripBlockIds(stripComments(stripped, origins))
  const segments: Segment[] = []
  // How many inline footnotes the note has had so far: each one's own name, so that no two share one.
  let inlineNotes = 0
  /** The lines as one text with each inline footnote, `^[text]`, a reference footnote whose text ends the piece. */
  const withInlineFootnotes = (lines: readonly string[]): string => {
    const notes: string[] = []
    let code: string | null = null
    const text = lines
      .map((line) => {
        const next = fenceAfter(line, code)
        const inCode = code !== null || next !== null
        code = next
        if (inCode || !line.includes('^[')) return line
        // A footnote may hold a link, an image or code whole, never start or end inside one.
        return replaceInProse(
          line,
          /\^\[((?:[^[\]\n]|\[[^[\]\n]*\](?:\([^)\n]*\))?)+)\]/g,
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
    const flushPlain = (): void => {
      for (const chunk of chunkMarkdown(withInlineFootnotes(plain))) {
        const images = inlineImages(chunk, notePath)
        segments.push(images.length ? { kind: 'markdown', text: chunk, images } : { kind: 'markdown', text: chunk })
      }
      plain = []
    }
    const gathered = joinWrappedLines(pending)
    let code: string | null = null
    let fenceEnd = -1
    for (let at = 0; at < gathered.length; at++) {
      const line = gathered[at]
      const after = fenceAfter(line, code)
      if (code !== null && after === null) fenceEnd = at
      const inCode = code !== null || after !== null
      code = after
      if (inCode) {
        plain.push(line)
        continue
      }
      if (LIST_ITEM.test(line)) {
        // The whole list, so its items look alike: one drawn by Orca and the next by the panel would not.
        let end = at
        while (end + 1 < gathered.length && LIST_ITEM.test(gathered[end + 1])) end++
        const block = gathered.slice(at, end + 1)
        if (block.some((item, index) => needsRuns(item, notePath, !indentedAfterBlank(gathered, at + index, fenceEnd)))) {
          flushPlain()
          segments.push({ kind: 'list', items: block.map((item) => listLine(item, notePath)!) })
        } else plain.push(...block.map((item) => proseLine(item, true)))
        at = end
        continue
      }
      if (isParagraphLine(line) && needsRuns(line, notePath, !indentedAfterBlank(gathered, at, fenceEnd))) {
        flushPlain()
        segments.push({ kind: 'rich', runs: inlineRuns(line.trim(), notePath) })
        continue
      }
      plain.push(proseLine(line, true))
    }
    flushPlain()
    pending = []
  }
  // Reference links written out, and display math as code, each line for line: a task finds its line again.
  const lines = resolveReferenceLinks(mathBlocksAsCode(body.split(/\r?\n/)))
  // The last line of the list the loop is in, and whether that list holds a numbered task: a numbered
  // list with one is the panel's from its first line to its last, so Orca's Markdown numbers none of it.
  let listEnd = -1
  let listHoldsTask = false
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
    if (inCode) {
      pending.push(lines[i])
      continue
    }
    // An HTML block (a README's `<div align="center">`): what it holds is read like the rest of
    // the note, its tags dropped, and lined up as the block says. Orca's Markdown cannot do it
    // with the tags kept: it draws every image the whole width of the panel.
    const block = HTML_BLOCK_OPEN.exec(lines[i])
    if (block) {
      const held = [lines[i]]
      let depth = tagDepth(lines[i], block[1])
      let blockFence: string | null = null
      while (depth > 0 && i + 1 < lines.length) {
        i++
        held.push(lines[i])
        const after = fenceAfter(lines[i], blockFence)
        const code = blockFence !== null || after !== null
        blockFence = after
        if (!code) depth += tagDepth(lines[i], block[1])
      }
      const text = held.join('\n')
      const open = text.indexOf(block[0].trimStart()) + block[0].trimStart().length
      const close = text.toLowerCase().lastIndexOf(`</${block[1].toLowerCase()}`)
      const align = alignOf(block[0])
      flushMarkdown()
      if (block[1].toLowerCase() === 'table') {
        // A table is a Markdown table when it can be one; else the whole block goes on as written, its tags
        // with it: dropping the first and the last would leave rows and cells that mean nothing alone.
        for (const chunk of chunkMarkdown(tableMarkdown(text) ?? text)) {
          const images = inlineImages(chunk, notePath)
          segments.push({ kind: 'markdown', text: chunk, ...(images.length ? { images } : {}), ...(align ? { align } : {}) })
        }
        continue
      }
      // A details block's summary is its title, as bold text above what it folds.
      const inner = summaryAsBold(text.slice(open, close >= open ? close : undefined))
      for (const segment of noteSegments(inner, notePath)) {
        // What is inside is read from a piece of the file: its line numbers are not the file's.
        if (segment.kind === 'tasks') {
          segments.push({ ...segment, items: segment.items.map(({ line: _line, raw: _raw, renumber: _renumber, ...task }) => task) })
          continue
        }
        // A block inside keeps its own alignment; only what can be lined up takes this one.
        const alignable = segment.kind === 'markdown' || segment.kind === 'heading' || segment.kind === 'image' || segment.kind === 'badges'
        segments.push(align && alignable && !('align' in segment) ? { ...segment, align } : segment)
      }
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
    const heading = HEADING.exec(line)
    if (heading) {
      flushMarkdown()
      const level = headingLevel(heading[1])
      const icon = headingIcon(lines[i], notePath)
      const raw = heading[2].replace(HTML_TAG, '').trim()
      segments.push({ kind: 'heading', level, text: headingText(raw), markdown: `${'#'.repeat(level)} ${raw}`, ...(icon ? { icon } : {}) })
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
    const inner: string[] = []
    while (i + 1 < lines.length && QUOTE_LINE.test(lines[i + 1])) {
      i++
      inner.push(proseLine(lines[i].replace(QUOTE_LINE, '')))
    }
    segments.push(calloutOf(start[1], start[2], inner))
  }
  flushMarkdown()
  return segments
}
