/**
 * A line of text as runs the panel draws itself, so its links to notes and files can be pressed.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { AUTOLINK_TEXT, codeSpans, EMPHASIS_MAX, HIGHLIGHT, LINK_TEXT, linkDestination, mathParts, outsideWhole, replaceInProse, TEXT_IMAGE, TEXT_IMAGE_ALT, UNESCAPED, WEB_ADDRESS_PATH, WIKI_ALIAS_MAX, WIKI_HEADING_MAX, WIKI_TARGET_MAX, wholeParts, withCode, withParts } from './code'
import { HTML_TAG, throughTags } from './html'
import { markdownFileAddress, markdownNoteAddress, plainLabel, shownAlias, WIKILINK } from './links'
import { isAttachmentName, joinNotePath, noteTitleOf } from './paths'
import { refOfAddress, splitRefs } from './refs'
import type { WholePart } from './code'
import type { Inline, ListLine } from './types'

/** Strong text, `**b**` or `__b__`: the mark is followed by no space and the closing one follows none, and `__` neither opens nor closes inside a word (CommonMark). */
const STRONG = String.raw`\*\*(?=\S)([\s\S]{1,${EMPHASIS_MAX}}?)(?<=\S)\*\*`
const UNDERSCORE_STRONG = String.raw`(?<![\p{L}\p{N}])__(?=\S)([\s\S]{1,${EMPHASIS_MAX}}?)(?<=\S)__(?![\p{L}\p{N}])`
/**
 * Code, a wikilink, a Markdown link or image, bold text, a web address, or an image that is a link
 * (`[![alt](picture)](address)`, which is one link, after the plain link, which does not read it), or inline math, in a line of text.
 */
const INLINE = new RegExp(
  [
    // Code, found by `codeSpans` (`withCode`), which reads it as this pattern would, without its square on a run of backticks.
    String.raw`(?!)(\x60+)([\s\S]*?)\1`,
    UNESCAPED + String.raw`(!?)\[\[((?:[^\]|#]|\](?!\])){1,${WIKI_TARGET_MAX}})(#[^\]|]{0,${WIKI_HEADING_MAX}})?(?:\|([^\]]{1,${WIKI_ALIAS_MAX}}))?\]\]`,
    UNESCAPED + String.raw`(!?)\[(?!${TEXT_IMAGE}\]\()(${LINK_TEXT})\]${linkDestination(true)}`,
    STRONG,
    UNDERSCORE_STRONG,
    UNESCAPED + String.raw`<(${AUTOLINK_TEXT})>`,
    String.raw`(https?:\/\/${WEB_ADDRESS_PATH})`,
    String.raw`\[${TEXT_IMAGE_ALT}\]${linkDestination(true)}`,
    String.raw`(?<![\\$\w])\$(?![\s$])([^$\n]*?[^\s$\\])\$(?![\w$])`,
    HIGHLIGHT
  ].join('|'),
  'gu'
)

/** The same marks as patterns of their own, to take them out of a label. */
const STRONG_MARKS = new RegExp(`${STRONG}|${UNDERSCORE_STRONG}`, 'gu')
/** A punctuation mark or symbol, as CommonMark's flanking rule reads one. */
const PUNCTUATION = /[\p{P}\p{S}]/u

/** An address with its scheme in lower case (`<HTTPS://e.com>` opens `https://e.com`): a scheme is read in any case. */
function lowerScheme(address: string): string {
  return address.replace(/^[a-z][a-z0-9+.-]*:/i, (scheme) => scheme.toLowerCase())
}

/** Whether the character at `at` is escaped: an odd number of backslashes before it. */
function escapedAt(text: string, at: number): boolean {
  let slashes = 0
  while (at - slashes > 0 && text[at - slashes - 1] === '\\') slashes++
  return slashes % 2 === 1
}

/** Text with the marks the panel cannot draw taken out: HTML tags (an escaped `<` is none), emphasis, strikethrough, escapes (of any ASCII punctuation, as CommonMark has them). */
function plainInline(text: string): string {
  const marked = throughTags(text, (head) => head.replace(HTML_TAG, (tag: string, at: number) => (escapedAt(head, at) ? tag : '')))
  return replaceInProse(marked.replace(/~~/g, ''), new RegExp(HIGHLIGHT, 'g'), (match) => match[1], () => true)
    .replace(/(^|[^*\\])\*(?=\S)([^*]+?)\*/g, '$1$2')
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
}

/**
 * A label a button or a link shows (a link's text, a wikilink's alias): plain text, so its strong marks, emphasis,
 * highlight and code marks go too, a wikilink in it is its alias or its name and an image its alt. No pass reads inside
 * what is whole (`replaceInProse`: code, math, an address), and code and math keep their text as written, their marks gone.
 */
function labelText(text: string): string {
  const named = replaceInProse(
    text,
    WIKILINK,
    (match) => {
      const shown = (shownAlias(match[1], match[4]) || match[2] + (match[3] || '')).trim()
      return match[1] === '!' && isAttachmentName(match[2].trim()) ? `(${shown})` : shown
    },
    (part) => /^!?\[\[/.test(part),
    text.includes('$') ? mathParts(text) : []
  )
  const plain = plainLabel(replaceInProse(named, STRONG_MARKS, (match) => match[1] ?? match[2], () => true, named.includes('$') ? mathParts(named) : []))
  const prose = (piece: string): string => plainInline(piece).replace(/`/g, '')
  // Code and math are their text as written, their marks gone, as the run of each shows it.
  const code: { from: number; to: number; text: string }[] = []
  const spans = codeSpans(plain)
  for (let span = spans.next(0); span; span = spans.next(span.to)) code.push({ from: span.from, to: span.to, text: plain.slice(span.from + span.open, span.to - span.open) })
  const math = (plain.includes('$') ? mathParts(plain) : []).map((part) => ({ ...part, text: part.text.replace(/^\$+|\$+$/g, '') }))
  const kept = [...code, ...math].sort((a, b) => a.from - b.from)
  let out = ''
  let last = 0
  for (const piece of kept) {
    out += prose(plain.slice(last, piece.from)) + piece.text
    last = piece.to
  }
  return (out + prose(plain.slice(last))).trim()
}

/**
 * A line of text as runs the panel draws: its links to notes and files as links that open
 * them, web links as they were, bold and code kept; italics and strikethrough read as plain
 * text, which Orca's Text cannot show.
 */
export function inlineRuns(line: string, notePath: string, bold: boolean = false): Inline[] {
  const runs: Inline[] = []
  // `written`: shown as it is, no mark read in it (an autolink's address, as CommonMark shows it).
  const text = (value: string, code: boolean = false, start: boolean = false, refs: boolean = true, written: boolean = false): void => {
    // An escaped hash stays out of a reference: it is set aside while the escapes come out, then put back.
    const shown = code || written ? value : plainInline(value.replace(/\\#/g, '\u0000'))
    if (!shown) return
    if (!code && refs) {
      // `owner/repo#123` in plain text; what a link or code held is never read for one.
      const parts = splitRefs(shown, start)
      if (parts.some((part) => typeof part !== 'string')) {
        const piece = (raw: string): void => {
          const part = raw.replace(/\u0000/g, '#')
          const last = runs[runs.length - 1]
          if (last && last.kind === 'text' && Boolean(last.bold) === bold && !last.code) last.text += part
          else runs.push({ kind: 'text', text: part, ...(bold ? { bold } : {}) })
        }
        for (const part of parts) {
          if (typeof part === 'string') piece(part)
          else runs.push({ kind: 'ref', ...part, ...(bold ? { bold } : {}) })
        }
        return
      }
    }
    const last = runs[runs.length - 1]
    const plain = shown.replace(/\u0000/g, '#')
    if (last && last.kind === 'text' && Boolean(last.bold) === bold && Boolean(last.code) === code) last.text += plain
    else runs.push({ kind: 'text', text: plain, ...(bold ? { bold } : {}), ...(code ? { code } : {}) })
  }
  let at = 0
  // What is left whole (`wholeParts`): math is read in none, as in the Markdown Orca draws.
  const whole = wholeParts(line)
  // Whole pieces and math: what strong text and a highlight may hold, never start or end inside (`HIGHLIGHT`), worked out once and only when asked.
  let guarded: readonly WholePart[] | undefined
  const marked = (from: number, to: number): boolean => outsideWhole((guarded ??= line.includes('$') ? withParts(whole, mathParts(line)) : whole), from, to, () => true)
  // Strong text is bold; a highlight is drawn as the text around it (the runs have none), its marks gone. What either holds is read as a line.
  const strong = (inner: string, isStrong: boolean): void => {
    for (const run of inlineRuns(inner, notePath, isStrong || bold)) {
      const last = runs[runs.length - 1]
      if (run.kind === 'text' && last && last.kind === 'text' && Boolean(last.bold) === Boolean(run.bold) && !last.code && !run.code) last.text += run.text
      else runs.push(run)
    }
  }
  // The whole piece (or math) `at` is inside, if any: `guarded` is in order, so it is found by halving.
  const pieceAt = (at: number): WholePart | undefined => {
    const parts = (guarded ??= line.includes('$') ? withParts(whole, mathParts(line)) : whole)
    let low = 0
    let high = parts.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (parts[middle].to <= at) low = middle + 1
      else high = middle
    }
    return low < parts.length && parts[low].from <= at ? parts[low] : undefined
  }
  // Where strong text opened at `open` closes when its first closing mark, at `first`, is inside a whole piece: the next
  // mark of its kind after each piece that holds one, within `EMPHASIS_MAX`, that ends it as `STRONG` would; -1 for none,
  // or when a mark that can only open comes first, by CommonMark's flanking (`**a \`x**\` **b**` and `**a \`x**\`**b**`: `b` is
  // the strong text).
  const laterClose = (open: number, first: number): number => {
    if (pieceAt(open)) return -1
    const mark = line.slice(open, open + 2)
    for (let from = first; ; ) {
      const piece = pieceAt(from)
      const next = line.indexOf(mark, piece ? piece.to : from + 1)
      if (next < 0 || next - open > EMPHASIS_MAX + 2) return -1
      // CommonMark's flanking: the characters on either side, a line's ends as white space, say whether it can close or open.
      const before = line[next - 1] ?? ' '
      const after = line[next + 2] ?? ' '
      const left = !/\s/u.test(after) && (!PUNCTUATION.test(after) || /\s/u.test(before) || PUNCTUATION.test(before))
      const right = !/\s/u.test(before) && (!PUNCTUATION.test(before) || /\s/u.test(after) || PUNCTUATION.test(after))
      const ends = mark === '**' ? right : right && (!left || PUNCTUATION.test(after))
      const opens = mark === '**' ? left : left && (!right || PUNCTUATION.test(before))
      if (!pieceAt(next)) {
        if (ends && marked(open, next + 2)) return next
        // A mark that can only open starts a pair of its own, which takes the closing marks after it.
        if (!ends && opens) return -1
      }
      from = next
    }
  }
  // A copy of its own: a highlight reads what it holds as a line with the same pattern.
  const search = new RegExp(INLINE.source, INLINE.flags)
  const next = withCode(search, line)
  for (let match = next(); match; match = next()) {
    if (match[18] !== undefined && !outsideWhole(whole, match.index, match.index + match[0].length, (part) => part.startsWith('[['))) continue
    // Strong text and a highlight start and end outside every whole piece: code, math, a tag, a wikilink or an address binds tighter.
    if ((match[11] !== undefined || match[12] !== undefined || match[19] !== undefined) && !marked(match.index, match.index + match[0].length)) {
      // Strong text whose first closing mark is inside a whole piece closes at the next one after it, as CommonMark reads it.
      const close = match[19] === undefined ? laterClose(match.index, match.index + match[0].length - 2) : -1
      if (close < 0) {
        search.lastIndex = match.index + 1
        continue
      }
      text(line.slice(at, match.index), false, at === 0)
      strong(line.slice(match.index + 2, close), true)
      at = close + 2
      search.lastIndex = at
      continue
    }
    text(line.slice(at, match.index), false, at === 0)
    at = (match.index || 0) + match[0].length
    if (match[1] !== undefined) text(match[2].trim(), true)
    else if (match[4] !== undefined) {
      const target = match[4].trim()
      const alias = shownAlias(match[3], match[6])
      const shown = (alias && labelText(alias)) || (isAttachmentName(target) ? target.split('/').pop() || target : target + (match[5] || ''))
      if (match[3] === '!' && isAttachmentName(target)) text(`(${shown})`, false, false, false)
      else runs.push({ kind: isAttachmentName(target) ? 'file' : 'note', text: shown, target, ...(match[3] === '!' ? { embed: true } : {}) })
    } else if (match[18] !== undefined) {
      text(match[18], true)
    } else if (match[8] !== undefined || match[15] !== undefined) {
      const linkedImage = match[15] !== undefined
      const address = linkedImage ? match[16] || match[17] || '' : match[9] || match[10] || ''
      const label = labelText(linkedImage ? match[15] : match[8])
      const note = markdownNoteAddress(address)
      const file = markdownFileAddress(address)
      if (!linkedImage && match[7] === '!' && note === null) text(label ? `(${label})` : '', false, false, false)
      else if (/^(https?:\/\/|mailto:)/i.test(address)) runs.push({ kind: 'link', text: label || address, href: lowerScheme(address) })
      else if (note !== null) runs.push({ kind: 'note', text: label || noteTitleOf(note), target: joinNotePath(notePath, note), ...(!linkedImage && match[7] === '!' ? { embed: true } : {}) })
      else if (file !== null) runs.push({ kind: 'file', text: label || file.split('/').pop() || file, target: joinNotePath(notePath, file) })
      else text(label, false, false, false)
    } else if (match[11] !== undefined || match[12] !== undefined || match[19] !== undefined) {
      const inner = match[11] ?? match[12]
      strong(inner ?? match[19], inner !== undefined)
    } else if (match[13] !== undefined && !/^https?:\/\//i.test(match[13])) {
      // An autolink that is no web address: an e-mail address is a link (its scheme in lower case), any other scheme stays as written, marks and escapes included.
      const target = match[13]
      if (/^mailto:/i.test(target)) runs.push({ kind: 'link', text: target, href: lowerScheme(target) })
      else if (!/^[a-z][a-z0-9+.-]{1,31}:/i.test(target)) runs.push({ kind: 'link', text: target, href: `mailto:${target}` })
      else text(target, false, false, false, true)
    } else {
      // A bare address: the punctuation that ends the sentence is not part of it.
      const address = match[13] || match[14]
      const tail = match[13] ? '' : (/[.,;:!?]+$/.exec(address) || [''])[0]
      const shown = tail ? address.slice(0, -tail.length) : address
      const href = lowerScheme(shown)
      const ref = refOfAddress(href)
      runs.push(ref ? { kind: 'ref', ...ref, ...(bold ? { bold } : {}) } : { kind: 'link', text: shown, href })
      text(tail)
    }
  }
  text(line.slice(at), false, at === 0)
  return runs
}

/**
 * Whether a line has what Orca's Markdown cannot draw, outside code: a link to a note or a file,
 * which it cannot open, or an issue or pull request, which it would show as a whole address or
 * as plain text. `refs` false leaves the references out: an indented code block shows none.
 */
export function needsRuns(line: string, notePath: string, refs: boolean = true): boolean {
  return inlineRuns(line, notePath).some((run) => run.kind === 'note' || run.kind === 'file' || (refs && run.kind === 'ref'))
}

/** `- item`, `* item`, `1. item`: the indent, the marker and the text. */
export const LIST_ITEM = /^([ \t]*)([-*+]|\d+[.)])\s+(.*)$/

export function listLine(line: string, notePath: string): ListLine | null {
  const item = LIST_ITEM.exec(line)
  if (!item) return null
  return { level: Math.floor(item[1].replace(/\t/g, '  ').length / 2), marker: /\d/.test(item[2]) ? item[2].replace(')', '.') : '•', runs: inlineRuns(item[3], notePath) }
}
