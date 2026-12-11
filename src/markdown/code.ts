/**
 * Code fences, inline code and Obsidian comments: where a note's text is not prose.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */

const INLINE_CODE = /(`+)[\s\S]*?\1/g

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
/** The inline code that starts where `lastIndex` is: a copy of `INLINE_CODE` of its own, since `matchAll` reads the lastIndex of the one it is given. */
const CODE_HERE = /(`+)[\s\S]*?\1/y

/**
 * The text without Obsidian's `%% comments %%` and HTML's `<!-- comments -->`, inline or over
 * several lines; code, in a fence or between backticks, keeps them. `origins`, when given, gets for
 * each line kept the number (from 0) of the line it was in `text`: a line that was only a comment
 * goes, so the numbers skip.
 */
export function stripComments(text: string, origins?: number[]): string {
  const kept: string[] = []
  // Whether each line kept had a `\r` before its line end: a CRLF note reads like its LF twin.
  const carriage: boolean[] = []
  let last = -1
  let fence: string | null = null
  // Which comment the line is in, if any: Obsidian's closes with `%%`, HTML's with `-->`.
  let inComment: 'obsidian' | 'html' | null = null
  const lines = text.split('\n')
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
        CODE_HERE.lastIndex = open.index
        const span = CODE_HERE.exec(line)?.[0] ?? open[0]
        out += span
        from = open.index + span.length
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

/** Runs `change` over the parts of a line that are not inline code, and joins them back. */
export function mapOutsideCode(line: string, change: (prose: string) => string): string {
  let out = ''
  let last = 0
  for (const match of line.matchAll(INLINE_CODE)) {
    out += change(line.slice(last, match.index)) + match[0]
    last = (match.index || 0) + match[0].length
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
 * indented or between backticks, keeps what it holds. A line's count and order do not change.
 */
export function stripBlockIds(text: string): string {
  return mapOutsideFences(text, (outside) =>
    outside
      .split('\n')
      .map((line) => (/\^[A-Za-z0-9-]+\s*$/.test(line) && !/^(?: {4}|\t)(?![ \t]*(?:[-*+]|\d+[.)])\s)/.test(line) && !line.trimEnd().endsWith('`') ? line.replace(/(?:^|\s)\^[A-Za-z0-9-]+\s*$/, '') : line))
      .join('\n')
  )
}

/** Every line's prose, code fences and inline code left out: where links and marks count. */
export function eachProse(text: string, visit: (prose: string) => void): void {
  let fence: string | null = null
  for (const line of text.split(/\r?\n/)) {
    const next = fenceAfter(line, fence)
    const inCode = fence !== null || next !== null
    fence = next
    if (!inCode) mapOutsideCode(line, (prose) => (visit(prose), prose))
  }
}
