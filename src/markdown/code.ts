/**
 * Code fences, inline code and Obsidian comments: where a note's text is not prose.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */

/**
 * The bounds of the patterns that scan from an opening mark to its closing one: without them each mark
 * that never closes scans to the end of the line, and a line of such marks costs the square of its length.
 * One number for each construct, whichever pattern reads it (a construct read in two places has the one
 * bound in both, or one half-reads it), and at a bound the text stays as written, whole.
 */
/** The text of a link, `[text](address)`, and the alt text of an image. */
export const LINK_TEXT_MAX = 1000
export const IMAGE_ALT_MAX = 1000
/** A link's or an image's address (the web ones of Maps or SharePoint reach a thousand), and its title. */
export const ADDRESS_MAX = 2000
export const TITLE_MAX = 1000
/** A domain name, and each of its labels, and the local part of an e-mail address before it, as Orca's Markdown links them in text (`www.e.com`, `a@e.com`). */
export const DOMAIN_MAX = 253
/** The text a pair of strong marks (`**`, `__`) holds. */
export const EMPHASIS_MAX = 2000
/** A wikilink's target (a file name is at most 255, with a few folders), its heading and its alias. */
export const WIKI_TARGET_MAX = 300
export const WIKI_HEADING_MAX = 300
export const WIKI_ALIAS_MAX = 500
/** A whole wikilink, `[[target#heading|alias]]` less its brackets: every part at its bound, and the `#` and the `|`. */
export const WIKI_WHOLE_MAX = WIKI_TARGET_MAX + WIKI_HEADING_MAX + WIKI_ALIAS_MAX + 2
/** A reference label, as CommonMark has it. */
export const LABEL_MAX = 999
/** An inline footnote `^[text]`, in pieces (a character, or a link or an image with its brackets). */
export const FOOTNOTE_MAX = 2000
/** The attributes of an HTML tag, and of an `<img>`, which may hold a long `alt` or a `src`. */
export const TAG_MAX = 1000
export const IMG_TAG_MAX = 2000
/** The text of a `<summary>` or of a `<code>` in one, a table cell and a table row. */
export const SUMMARY_MAX = 2000
export const CELL_MAX = 5000
export const ROW_MAX = 20000
/**
 * A `data:` address, the one an address bound would always cut (a picture written in the note): it has no
 * space, parenthesis, angle or bracket, so it is read whole to its end. That is linear without a bound,
 * since the scan stops at the next `]` or `[` and no two marks scan the same characters.
 */
export const DATA_ADDRESS = String.raw`data:[^\s()[\]<>]*`

/**
 * Characters of `chars` (a class with no parenthesis) and parentheses that pair, two levels deep (`a_(b)`, `a(b(c))`):
 * how every destination is read, so `[x](https://e.com/a_(b))` is the whole address and not one cut at the first `)`.
 * At least `min` pieces, at most `ADDRESS_MAX`. Each character is read one way: a class or a parenthesis.
 */
function paired(chars: string, min: 0 | 1): string {
  return String.raw`(?:${chars}|\((?:${chars}|\(${chars}{0,${ADDRESS_MAX}}\)){0,${ADDRESS_MAX}}\)){${min},${ADDRESS_MAX}}`
}

/**
 * The destination of an image inside a link's text: spaces and a title included (`[![x](my pic.png)](Note.md)`), its
 * parentheses paired as every destination's; a `data:` address is read whole first, and only it (no second reading of
 * the same characters, which inside a link's text would cost twice per image).
 */
export const INNER_DESTINATION = String.raw`(?:${DATA_ADDRESS}(?=\))|(?!${DATA_ADDRESS}\))${paired('[^()]', 0)})`

/**
 * A link's or an image's bare destination, as CommonMark has it: no space and no control character, and parentheses
 * only in pairs (`paired`). At least `min` characters, at most `ADDRESS_MAX`; `not` adds characters it leaves out (a
 * `>`). The one place the construct is written: every pattern that reads a destination takes it from here.
 */
export function bareAddress(min: 0 | 1, not: string = ''): string {
  return paired(String.raw`[^()\s${not}]`, min)
}

/** An image inside a link's text, `![alt](address)`, its alt with no bracket; `TEXT_IMAGE_ALT` has the alt as group 1. */
const TEXT_IMAGE_ALT_TEXT = String.raw`[^\][]{0,${IMAGE_ALT_MAX}}`
export const TEXT_IMAGE = String.raw`!\[${TEXT_IMAGE_ALT_TEXT}\]\(${INNER_DESTINATION}\)`
export const TEXT_IMAGE_ALT = String.raw`!\[(${TEXT_IMAGE_ALT_TEXT})\]\(${INNER_DESTINATION}\)`

/** The longest run of backticks that opens a code span inside a link's text (`CODE_IN_TEXT`); a longer run is text there. */
const CODE_TICKS_MAX = 3

/** A code span of `ticks` backticks inside a link's text: what it holds is no run of as many, at most `LINK_TEXT_MAX` pieces. */
function codeSpanOf(ticks: number): string {
  const others = [...(ticks > 1 ? [String.raw`\x60{1,${ticks - 1}}(?!\x60)`] : []), String.raw`\x60{${ticks + 1},}(?!\x60)`]
  return String.raw`\x60{${ticks}}(?!\x60)(?:[^\x60]|${others.join('|')}){0,${LINK_TEXT_MAX}}\x60{${ticks}}(?!\x60)`
}

/**
 * A run of backticks in a link's text: a code span, read whole, as CommonMark binds it tighter than the link's brackets
 * (`[a `](b)` c](d)` is a link to `d`, `[a `](b)` is none), or, where none closes, the run as text. Each run is read one
 * way, whole: a run of 1 to `CODE_TICKS_MAX` that closes within `LINK_TEXT_MAX` pieces is a span, any other is text.
 */
const CODE_SPAN_IN_TEXT = `(?:${Array.from({ length: CODE_TICKS_MAX }, (_, at) => codeSpanOf(at + 1)).join('|')})`
const CODE_IN_TEXT = String.raw`(?:${CODE_SPAN_IN_TEXT}|(?!${CODE_SPAN_IN_TEXT})\x60+(?!\x60))`

/** A character of a link's text that is no bracket, or an escaped one (`\]` is text), or a code span (`CODE_IN_TEXT`). */
const TEXT_CHAR = String.raw`(?:[^\][\\\x60]|\\[\s\S]|${CODE_IN_TEXT})`
/**
 * What follows a link's text, `(address "title")`: an address in `<>`, a `data:` address or a bare one (`bareAddress`),
 * and an optional title. The one rule for where a link ends: the links of `links.ts` and `inline.ts` read it, and a link's
 * text refuses a bracket pair it follows (`LINK_TEXT`). `captured` makes the `<>` address and the other one groups.
 */
export function linkDestination(captured: boolean): string {
  const group = captured ? '(' : '(?:'
  return String.raw`\((?:<${group}[^>]{1,${ADDRESS_MAX}})>|${group}${DATA_ADDRESS}|${bareAddress(1)}))(?:\s+"[^"]{0,${TITLE_MAX}}")?\)`
}

/**
 * What a bracket pair in a link's text holds, read as the text is (`LINK_TEXT`), one level down: characters, escapes,
 * images and brackets that pair, but none a link's destination follows, so a link two levels deep is still no part of
 * an outer link's text (`[x [[b](c.md)] y](e)` holds the link `[b](c.md)`); the brackets inside hold no bracket. Code
 * spans are whole at every level (`CODE_IN_TEXT`).
 */
const BRACKETED_TEXT = String.raw`(?:${TEXT_IMAGE}|[^\][\\!\x60]|\\[\s\S]|${CODE_IN_TEXT}|!(?!\[)|!\[${TEXT_CHAR}{0,${LINK_TEXT_MAX}}\](?!\(${INNER_DESTINATION}\))|\[${TEXT_CHAR}{0,${LINK_TEXT_MAX}}\](?!${linkDestination(false)})){0,${LINK_TEXT_MAX}}`

/**
 * A link's text, as CommonMark has it: characters, escapes, code spans whole (`CODE_IN_TEXT`), images (`TEXT_IMAGE`)
 * and brackets that pair, two levels deep (`[a [[X]] b](address)`, `[a [b] c](address)`), but none a link's destination
 * follows (`linkDestination`): a link holds no link (`[a [b](c) d]` is no link, `[b](c)` is), while `[x [a](b y](c)` is
 * one, as `[a](b y` is none. At most `LINK_TEXT_MAX` pieces, a bracketed one at most as long. Each character is read
 * one way: a `!` before a `[` only with it, as an image or as brackets, and brackets after a `!` never where an image
 * would read them (`TEXT_IMAGE`).
 */
export const LINK_TEXT = String.raw`(?:${TEXT_IMAGE}|[^\][\\!\x60]|\\[\s\S]|${CODE_IN_TEXT}|!(?!\[)|!\[${BRACKETED_TEXT}\](?!\(${INNER_DESTINATION}\))|\[${BRACKETED_TEXT}\](?!${linkDestination(false)})){0,${LINK_TEXT_MAX}}`

/**
 * An autolink, `<https://e.com>`, `<mailto:a@e.com>` or `<a@e.com>`: a scheme and what follows it up to the `>`, or an
 * e-mail address, with no space inside and no `:` before its `@` (which a scheme reads: one reading of each). It is no HTML
 * tag (`HTML_TAG` leaves it), and it reads as its address.
 */
export const AUTOLINK_TEXT = String.raw`[a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^\s<>]*|[^\s<>@:]+@[^\s<>]+`

/**
 * What Orca's Markdown links in plain text (GFM's autolink literal, which `runs.tsx` writes unescaped): a `www.` address and
 * an e-mail address, at the start of the text or after a space or an opening mark. The domain ends where GFM's does: its last
 * two labels hold no `_` (`www.a.b._x_.y` is none), but a `_` that ends it is no label (`_www.e.com_`). Its parts are bounded
 * (`DOMAIN_MAX`), so each start reads at most that far and a line of `_a` costs its length, not its square.
 */
export const AUTOLINK_LITERAL = new RegExp(
  String.raw`(?<![^\s(*_~])(?:www\.(?:[\w-]{1,${DOMAIN_MAX}}\.){0,${DOMAIN_MAX}}[A-Za-z0-9-]{1,${DOMAIN_MAX}}\.[A-Za-z0-9-]{1,${DOMAIN_MAX}}(?!\.?[\w-]{0,${DOMAIN_MAX}}[A-Za-z0-9])[^\s<]*|[A-Za-z0-9._+-]{1,${DOMAIN_MAX}}@[A-Za-z0-9-]{1,${DOMAIN_MAX}}(?:\.[A-Za-z0-9-]{1,${DOMAIN_MAX}}){1,${DOMAIN_MAX}})`,
  'g'
)

/** A piece of inline code: where it starts and ends, and how many backticks open it (and close it). */
export interface CodeSpan {
  from: number
  to: number
  open: number
}

/** What `codeSpans` answers. */
export interface CodeSpans {
  /** The inline code that starts at `at`, or null when none does there. */
  at(at: number): CodeSpan | null
  /** The first inline code that starts at `from` or after it. */
  next(from: number): CodeSpan | null
}

/**
 * The inline code of a text, read as the pattern `` (`+)[\s\S]*?\1 `` reads it, but in time that grows with the text: the
 * pattern tries each shorter opening run against the rest of the text, so a long run of backticks that never closes cost
 * the square of its length. At a backtick that starts a run of `own` backticks (to the run's end), the pattern takes the
 * longest opening that closes: one longer than half the run closes only at the first later run at least as long, any
 * other inside its own run. So the opening is the longer of the longest later run (at most `own`) and half the run.
 */
export function codeSpans(text: string): CodeSpans {
  const starts: number[] = []
  const lengths: number[] = []
  for (let at = text.indexOf('`'); at >= 0; at = text.indexOf('`', at)) {
    let end = at
    while (text.charCodeAt(end) === 96) end++
    starts.push(at)
    lengths.push(end - at)
    at = end
  }
  const count = starts.length
  // The longest run from each run on, and the next run longer than each: the first later run at least `k` long is
  // found by jumping over runs too short, and what it jumps over lies inside the code it finds.
  const longest = new Array<number>(count + 1).fill(0)
  const longer = new Array<number>(count).fill(count)
  const stack: number[] = []
  for (let run = count - 1; run >= 0; run--) {
    longest[run] = Math.max(lengths[run], longest[run + 1])
    while (stack.length && lengths[stack[stack.length - 1]] <= lengths[run]) stack.pop()
    if (stack.length) longer[run] = stack[stack.length - 1]
    stack.push(run)
  }
  const at = (from: number): CodeSpan | null => {
    if (text.charCodeAt(from) !== 96) return null
    let low = 0
    let high = count - 1
    while (low < high) {
      const middle = (low + high + 1) >> 1
      if (starts[middle] <= from) low = middle
      else high = middle - 1
    }
    const own = starts[low] + lengths[low] - from
    const half = own >> 1
    const later = Math.min(own, longest[low + 1])
    if (later > half) {
      let close = low + 1
      while (lengths[close] < later) close = longer[close]
      return { from, to: starts[close] + later, open: later }
    }
    return half ? { from, to: from + 2 * half, open: half } : null
  }
  // The last answer of `next`, kept: a caller asks from one place after another, and the search is not done again.
  let askedFrom = Infinity
  let found: CodeSpan | null = null
  const next = (from: number): CodeSpan | null => {
    if (from < askedFrom || (found !== null && found.from < from)) {
      const tick = text.indexOf('`', from)
      found = tick < 0 ? null : at(tick)
      askedFrom = from
    }
    return found
  }
  return { at, next }
}

/** Whether a backtick of the text opens no inline code (`codeSpans`): one that is left when the code is taken out. */
function strayBacktick(text: string): boolean {
  const code = codeSpans(text)
  let from = 0
  for (let span = code.next(from); span; span = code.next(from)) from = span.to
  return text.includes('`', from)
}

/**
 * A matcher of `search` (global, with the code alternative it holds turned off by a `(?!)` before it) with the inline code
 * of `text` (`codeSpans`) put back as that alternative's matches, the opening backticks as group 1 and the content as
 * group 2: what `search` with the code alternative on would find, from its `lastIndex`, which the caller may set. Neither
 * search is done again from each match: the code is found once, and `search`'s last match is kept while it lies ahead.
 */
export function withCode(search: RegExp, text: string): () => RegExpExecArray | null {
  const code = codeSpans(text)
  let ahead: RegExpExecArray | null | undefined
  let aheadFrom = -1
  return () => {
    const from = search.lastIndex
    if (ahead === undefined || from < aheadFrom || (ahead !== null && ahead.index < from)) {
      ahead = search.exec(text)
      aheadFrom = from
    }
    const span = code.next(from)
    if (span && (ahead === null || span.from < ahead.index)) {
      search.lastIndex = span.to
      const match = [text.slice(span.from, span.to), text.slice(span.from, span.from + span.open), text.slice(span.from + span.open, span.to - span.open)]
      return Object.assign(match, { index: span.from, input: text, groups: undefined }) as RegExpExecArray
    }
    const match = ahead
    ahead = undefined
    if (match) search.lastIndex = match.index + match[0].length
    return match
  }
}

const FENCE = /^\s*(`{3,}|~{3,})(.*)$/

/**
 * The open code fence after `line`, given the one open before it (null outside code). A fence
 * closes only with the same character, at least as many times, and nothing after it.
 */
export function fenceAfter(line: string, open: string | null): string | null {
  const match = FENCE.exec(line)
  if (!match) return open
  const marker = match[1]
  if (open === null) return marker
  const closes = marker[0] === open[0] && marker.length >= open.length && match[2].trim() === ''
  return closes ? null : open
}

/** What opens a comment, or code that holds the marks of one, in a line that is not in a comment. */
const COMMENT_OPEN = /(`+)|%%|<!--/g

/**
 * Whether a `-->` comes after `from` in the line, or in the lines after it up to a blank one. What
 * the lines after it hold is worked out once for the whole text (`below`, filled as it is first
 * asked): a line of many `<!--`, or a paragraph of lines with one each, is not searched again from each.
 */
function closesAhead(lines: readonly string[], at: number, from: number, below: { closes?: boolean[]; last: number[] }): boolean {
  if ((below.last[at] ??= lines[at].lastIndexOf('-->')) >= from) return true
  if (!below.closes) {
    // From the last line to the first: a line closes below when the next one is not blank and holds a `-->` or closes below.
    const closes: boolean[] = new Array<boolean>(lines.length).fill(false)
    for (let line = lines.length - 2; line >= 0; line--) closes[line] = Boolean(lines[line + 1].trim()) && (lines[line + 1].includes('-->') || closes[line + 1])
    below.closes = closes
  }
  return below.closes[at]
}

/**
 * The text without Obsidian's `%% comments %%` and HTML's `<!-- comments -->`, inline or over
 * several lines; code, in a fence or between backticks, keeps them. `origins`, when given, gets for
 * each line kept the number (from 0) of the line it was in `text`: a line that was only a comment
 * goes, so the numbers skip. `code`, when given, says which lines are code another way (an indented
 * code block, `codeLines`): a `<!--` there is text, as it always was, and `%%` hides as it always did.
 */
export function stripComments(text: string, origins?: number[], code?: readonly boolean[]): string {
  const kept: string[] = []
  // Whether each line kept had a `\r` before its line end: a CRLF note reads like its LF twin.
  const carriage: boolean[] = []
  let last = -1
  let fence: string | null = null
  // Which comment the line is in, if any: Obsidian's closes with `%%`, HTML's with `-->`.
  let inComment: 'obsidian' | 'html' | null = null
  const lines = text.split('\n')
  const below: { closes?: boolean[]; last: number[] } = { last: [] }
  for (let at = 0; at < lines.length; at++) {
    const cr = lines[at].endsWith('\r')
    const line = cr ? lines[at].slice(0, -1) : lines[at]
    const keep = (value: string): void => {
      kept.push(value)
      carriage.push(cr)
      last = at
      origins?.push(at)
    }
    if (inComment === null) {
      const next = fenceAfter(line, fence)
      if (fence !== null || next !== null) {
        keep(line)
        fence = next
        continue
      }
    }
    if (inComment === null && !line.includes('%%') && !line.includes('<!--')) {
      keep(line)
      continue
    }
    let out = ''
    let from = 0
    // The line's whole pieces, read once and only for a `<!--`.
    let parts: WholePart[] | undefined
    // The line's inline code, found once and only for a backtick.
    let spans: CodeSpans | undefined
    while (from < line.length) {
      if (inComment !== null) {
        const close = line.indexOf(inComment === 'obsidian' ? '%%' : '-->', from)
        if (close < 0) break
        from = close + (inComment === 'obsidian' ? 2 : 3)
        inComment = null
        continue
      }
      COMMENT_OPEN.lastIndex = from
      const open = COMMENT_OPEN.exec(line)
      if (!open) {
        out += line.slice(from)
        break
      }
      out += line.slice(from, open.index)
      if (open[1] !== undefined) {
        // Inline code goes through as written, its marks with it; backticks that never close are plain text.
        const span = (spans ??= codeSpans(line)).at(open.index)
        const to = span ? span.to : open.index + open[0].length
        out += line.slice(open.index, to)
        from = to
      } else if (open[0] === '<!--' && (code?.[at] || insideTag((parts ??= wholeParts(line)), open.index) || (line.slice(0, open.index).trim() && !closesAhead(lines, at, open.index + 4, below)))) {
        // Inside a line, a `<!--` that never closes is text: only one that starts a line opens a block that runs on.
        // Nor is one inside an HTML tag (`alt="<!-- x"`) a comment: the tag stays whole.
        out += open[0]
        from = open.index + 4
      } else {
        inComment = open[0] === '%%' ? 'obsidian' : 'html'
        from = open.index + open[0].length
      }
    }
    // A line that was only a comment goes, rather than leaving a blank line behind.
    if (out.trim() || (!line.trim() && inComment === null)) keep(out)
  }
  // Each `\r` goes back before its `\n`, so every byte kept is as the file has it. One with no `\n`
  // after it is not a line end: it stays only on the very last line of the text (a lone CR, as
  // written), and goes when what followed the line was a comment that is gone.
  return kept.map((line, index) => line + (carriage[index] && (index < kept.length - 1 || last === lines.length - 1) ? '\r' : '')).join('\n')
}

/** Whether `at` is inside an HTML tag among a line's whole pieces, as `WHOLE` reads one: the last piece that starts before it, found by halving (they are in order and never overlap). */
function insideTag(parts: readonly WholePart[], at: number): boolean {
  let low = 0
  let high = parts.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (parts[middle].from < at) low = middle + 1
    else high = middle
  }
  const part = parts[low - 1]
  return part !== undefined && at < part.to && /^<\/?[A-Za-z]/.test(part.text)
}

/** Runs `change` over the parts of a line that are not inline code, and joins them back. */
export function mapOutsideCode(line: string, change: (prose: string) => string): string {
  const code = codeSpans(line)
  let out = ''
  let last = 0
  for (let span = code.next(0); span; span = code.next(last)) {
    out += change(line.slice(last, span.from)) + line.slice(span.from, span.to)
    last = span.to
  }
  return out + change(line.slice(last))
}

/** Runs `change` over the parts of a text that are not in a code fence, and joins them back; the fences stay as written. */
export function mapOutsideFences(text: string, change: (outside: string) => string): string {
  const out: string[] = []
  let piece: string[] = []
  let fence: string | null = null
  const flush = (): void => {
    if (piece.length) out.push(change(piece.join('\n')))
    piece = []
  }
  for (const line of text.split('\n')) {
    const next = fenceAfter(line.replace(/\r$/, ''), fence)
    if (fence !== null || next !== null) {
      flush()
      out.push(line)
    } else piece.push(line)
    fence = next
  }
  flush()
  return out.join('\n')
}

/**
 * The text without the ids of its blocks (`A paragraph. ^sample-block`, or `^id` alone on a line),
 * which Obsidian reads and shows nowhere. Only at the end of a line, after a space; code, in a fence,
 * indented or between backticks, keeps what it holds: `code`, when given, says which lines are code
 * (`codeLines`), else a line indented four columns that is no list item is taken for code. A line's
 * count and order do not change.
 */
export function stripBlockIds(text: string, code?: readonly boolean[]): string {
  let fence: string | null = null
  return text
    .split('\n')
    .map((line, at) => {
      const next = fenceAfter(line.replace(/\r$/, ''), fence)
      const inFence = fence !== null || next !== null
      fence = next
      const indented = code ? code[at] : /^(?: {4}|\t)(?![ \t]*(?:[-*+]|\d+[.)])\s)/.test(line)
      if (inFence || indented || !/\^[A-Za-z0-9-]+\s*$/.test(line) || line.trimEnd().endsWith('`')) return line
      return line.replace(/(?:^|\s)\^[A-Za-z0-9-]+\s*$/, '')
    })
    .join('\n')
}

/** A position not right after an odd run of backslashes: what a `\[[` is not (an escaped bracket is text, as in Obsidian). */
export const UNESCAPED = String.raw`(?<!(?<!\\)(?:\\\\)*\\)`

/** An HTML tag's name, as CommonMark has it: a letter, then letters, digits and `-`, and after it a space, `/` or `>` (`<a:b>` is no tag). */
export const TAG_NAME = String.raw`[A-Za-z][A-Za-z0-9-]*(?=[\s/>])`

/**
 * What follows `https://` or `www.` in a bare web address, to a space or a `<`: parentheses that pair, two levels deep, as
 * a destination's (`bareAddress`), so `https://e.com/a_(b)` is whole and a `)` that closes what came before ends it, and
 * brackets that pair but are no link's text (`a[1]` and `^[a]`, not `[a](n.md)` or `![i](p.png)` after it: a `!` or `^`
 * before a `[` goes with the brackets, so such a link or image ends it). A `(` that pairs with none is part of it,
 * as GFM has it (`https://e.com/a(b`), taken only where a pair found no close; a `[` that pairs with none ends it, so a
 * wikilink after it is one (`https://e.com[[N]]`). `WHOLE` and the runs read it, and nothing follows it in either, so it
 * is never read again; it has no bound of its own, as each character is read once, so a long address is read whole.
 */
const ADDRESS_CHAR = String.raw`(?:[^\s<>()[\]!^]|[!^](?!\[))`
const ADDRESS_BRACKETS = String.raw`[!^]?\[${ADDRESS_CHAR}{0,${ADDRESS_MAX}}\](?!\()`
export const WEB_ADDRESS_PATH = String.raw`(?:${ADDRESS_CHAR}|${ADDRESS_BRACKETS}|\((?:${ADDRESS_CHAR}|${ADDRESS_BRACKETS}|\(${ADDRESS_CHAR}{0,${ADDRESS_MAX}}\)){0,${ADDRESS_MAX}}\)|\()+`

/**
 * What every pass over a line of prose leaves whole, as written: inline code, an HTML tag (its
 * attributes, quoted `>` included), an autolink, a whole Markdown image (`inlineImages` finds it only
 * whole: its alt text, its address and its title), a link's destination (`](address "title")`), a
 * wikilink or an embed (not an escaped one, `\[[x]]`, which is text), and a bare `https://` or `www.` address (`WEB_ADDRESS_PATH`). `$`, `==`, `^[`, `[ref]` or `<mark>`
 * in one are part of it. The one list: `replaceInProse` and the runs of `inline.ts` read it.
 */
const WHOLE = new RegExp(
  [
    // Inline code, found by `codeSpans` (`withCode`): the pattern would read a long run of backticks in the square of its length.
    /(?!)(`+)[\s\S]*?\1/.source,
    String.raw`<\/?${TAG_NAME}(?:\s(?:"[^"]*"|'[^']*'|[^"'<>])*)?\/?>`,
    `<(?:${AUTOLINK_TEXT})>`,
    String.raw`!\[(?:[^[\]\n]|\[[^[\]\n]{0,${IMAGE_ALT_MAX}}\]){0,${IMAGE_ALT_MAX}}\]\((?:<[^>\n]{0,${ADDRESS_MAX}}>|${DATA_ADDRESS}|${bareAddress(0)})(?:\s+"[^"\n]{0,${TITLE_MAX}}")?\)`,
    String.raw`\]\((?:<[^>\n]{0,${ADDRESS_MAX}}>|${DATA_ADDRESS}|${bareAddress(0)})(?:\s+"[^"\n]{0,${TITLE_MAX}}")?\)`,
    UNESCAPED + String.raw`!?\[\[(?:[^\]\n]|\](?!\])){1,${WIKI_WHOLE_MAX}}\]\]`,
    String.raw`(?:https?:\/\/|www\.)${WEB_ADDRESS_PATH}`
  ].join('|'),
  'gi'
)

/** A piece of a line that is left whole: where it starts, where it ends and what it is. */
export interface WholePart {
  from: number
  to: number
  text: string
}

/** The pieces of a line every pass leaves whole (`WHOLE`), in order. */
export function wholeParts(line: string): WholePart[] {
  const search = new RegExp(WHOLE.source, WHOLE.flags)
  const next = withCode(search, line)
  const parts: WholePart[] = []
  for (let match = next(); match; match = next()) parts.push({ from: match.index, to: match.index + match[0].length, text: match[0] })
  return parts
}

/**
 * Whether the text from `from` to `to` can be rewritten: it starts and ends outside every whole
 * piece, and holds whole only the pieces `holds` allows (none, unless it says). `parts` are in order
 * and never overlap, so the first that could touch it is found by halving: the cost grows with the
 * pieces it touches, not with all of them.
 */
export function outsideWhole(parts: readonly WholePart[], from: number, to: number, holds: (part: string) => boolean = () => false): boolean {
  let low = 0
  let high = parts.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (parts[middle].to <= from) low = middle + 1
    else high = middle
  }
  for (let at = low; at < parts.length && parts[at].from < to; at++) {
    const part = parts[at]
    if (part.from < from || part.to > to || !holds(part.text)) return false
  }
  return true
}

/**
 * Whether a piece is held whole by one of `extras`, which are in order: the pieces are found by halving,
 * with the furthest end among those that start no later, which is worked out once for all of them.
 */
function coverage(extras: readonly WholePart[]): (part: WholePart) => boolean {
  const reach: number[] = []
  extras.forEach((extra, at) => reach.push(Math.max(extra.to, at ? reach[at - 1] : 0)))
  return (part) => {
    let low = 0
    let high = extras.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (extras[middle].from <= part.from) low = middle + 1
      else high = middle
    }
    return low > 0 && part.to <= reach[low - 1]
  }
}

/**
 * The whole pieces of a line (`parts`, in order) with `more` (in order, none overlapping) added, those of `parts` that one
 * of `more` holds left out: in order again. One pass to find what each holds, then one sort, so its cost grows with the
 * pieces, never with their product.
 */
export function withParts(parts: readonly WholePart[], more: readonly WholePart[]): readonly WholePart[] {
  if (!more.length) return parts
  const covered = coverage(more)
  return [...parts.filter((part) => !covered(part)), ...more].sort((a, b) => a.from - b.from)
}

/**
 * The line with each match of `pattern` (global) replaced by `replace`, but where the match would
 * reach inside a whole piece (`WHOLE`, and the pieces `more` adds, which hold whatever they cover) or
 * hold one `holds` does not allow, or `replace` answers undefined: there the line stays as written,
 * and the search goes on from the next character. The one way a pass rewrites prose.
 */
export function replaceInProse(
  line: string,
  pattern: RegExp,
  replace: (match: RegExpExecArray) => string | undefined,
  holds?: (part: string) => boolean,
  more: readonly WholePart[] = []
): string {
  const parts = withParts(wholeParts(line), more)
  // A copy of its own: `replace` may search with the same pattern (a link's text inside a link).
  const search = new RegExp(pattern.source, pattern.flags)
  let out = ''
  let last = 0
  for (let match = search.exec(line); match; match = search.exec(line)) {
    const to = match.index + match[0].length
    const replaced = match[0] && outsideWhole(parts, match.index, to, holds) ? replace(match) : undefined
    if (replaced === undefined) {
      search.lastIndex = match.index + 1
      continue
    }
    out += line.slice(last, match.index) + replaced
    last = to
  }
  return out + line.slice(last)
}

/** `$math$` in a line of prose: the `$` that opens is followed by no space, the one that closes follows no space and no backslash and is followed by no digit or letter (a price is not math). */
const INLINE_MATH = /(?<![\\$\w])\$(?![\s$])([^$\n]*?[^\s$\\])\$(?![\w$])/g

/**
 * Inline math as inline code: Orca's Markdown cannot typeset it and would eat its backslashes, so it
 * reaches the person as written. Math may hold a wikilink (`$[[x]]$` is math), nothing else whole. A
 * line with a backtick that opens no code span keeps its math as written: a new one would pair with it.
 */
export function inlineMathAsCode(line: string): string {
  if (strayBacktick(line)) return line
  return replaceInProse(line, INLINE_MATH, (match) => (match[1].includes('`') ? match[0] : `\`${match[1]}\``), (part) => part.startsWith('[['))
}

/** `$$math$$` inside a line of text, which no pass turns into code. */
const INLINE_DISPLAY_MATH = /\$\$[^$\n]+?\$\$/g

/**
 * The math of a line, `$x$` where `inlineMathAsCode` reads it and `$$x$$` inside text, as pieces a
 * pass that runs before math is code (the reference links) leaves whole. None in a line with a
 * backtick that opens no code span, where the math stays as written.
 */
export function mathParts(line: string): WholePart[] {
  const parts: WholePart[] = []
  if (strayBacktick(line)) return parts
  const collect = (match: RegExpExecArray): string => {
    parts.push({ from: match.index, to: match.index + match[0].length, text: match[0] })
    return match[0]
  }
  replaceInProse(line, INLINE_DISPLAY_MATH, collect)
  replaceInProse(line, INLINE_MATH, (match) => (match[1].includes('`') ? undefined : collect(match)), (part) => part.startsWith('[['))
  return parts.sort((a, b) => a.from - b.from)
}

/**
 * Display math as code, line for line (`code`, when given, says which lines are code another way, as
 * an indented code block, and is left alone): a line of `$$` alone, to the next one, becomes a fence with
 * the indentation of its first `$$` (inside a list item it stays in the item), and `$$ math $$` alone
 * on a line inline code. Code fences are left as they are, and so is math whose `$$` share a line
 * with other text, which cannot change the number of lines, and math indented four columns or more,
 * which could be an indented code block.
 */
export function mathBlocksAsCode(lines: readonly string[], code?: readonly boolean[]): string[] {
  const out = [...lines]
  let fence: string | null = null
  for (let at = 0; at < out.length; at++) {
    const next = fenceAfter(out[at].replace(/\r$/, ''), fence)
    if (fence !== null || next !== null) {
      fence = next
      continue
    }
    const indent = /^[ \t]*/.exec(out[at])![0]
    if (code?.[at] || indent.replace(/\t/g, '    ').length >= 4) continue
    const text = out[at].trim()
    if (text === '$$') {
      // The first `$$` after it: one that finds none is the last, since any `$$` after it would close it.
      let close = at + 1
      while (close < out.length && (out[close].trim() !== '$$' || code?.[close])) close++
      if (close === out.length) continue
      out[at] = `${indent}\`\`\`latex`
      out[close] = `${indent}\`\`\``
      at = close
    } else {
      const one = /^\$\$\s*([^$]+?)\s*\$\$$/.exec(text)
      if (one && !one[1].includes('`')) out[at] = `${indent}\`${one[1]}\``
    }
  }
  return out
}

/** An autolink that is not escaped (`\<https://e.com>` is a `<` and an address), with `AUTOLINK_TEXT` as group 1. */
export const AUTOLINK = new RegExp(UNESCAPED + `<(${AUTOLINK_TEXT})>`, 'gi')

/**
 * A highlight, `==text==`: the text has no space beside the marks, no `=` and no line end (`==a=b==` is none). The one
 * rule: `readInlineMarks`, `plainInline` and the runs of `inline.ts` read it, none of them across what `WHOLE` keeps whole:
 * it may hold such a piece (`==a <b>c</b> d==`), never start or end inside one, as strong text.
 */
export const HIGHLIGHT = String.raw`==(?=\S)([^=\n]+?)(?<=\S)==`

/**
 * The prose of the lines, inline code left out: where links and marks count. `code` says which lines
 * are code (`codeLines`: a fence, a quote's or a list item's too, and an indented block), which have none.
 */
export function eachProse(lines: readonly string[], code: readonly boolean[], visit: (prose: string) => void): void {
  lines.forEach((line, at) => {
    if (!code[at]) mapOutsideCode(line, (prose) => (visit(prose), prose))
  })
}
