/**
 * A line of text as runs the panel draws itself, so its links to notes and files can be pressed.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { ADDRESS_MAX, DATA_ADDRESS, IMAGE_ALT_MAX, INNER_DESTINATION, LINK_TEXT_MAX, outsideWhole, TITLE_MAX, UNESCAPED, WIKI_ALIAS_MAX, WIKI_HEADING_MAX, WIKI_TARGET_MAX, wholeParts } from './code'
import { HTML_TAG, throughTags } from './html'
import { markdownFileAddress, markdownNoteAddress, shownAlias } from './links'
import { isAttachmentName, joinNotePath, noteTitleOf } from './paths'
import { refOfAddress, splitRefs } from './refs'
import type { Inline, ListLine } from './types'

/** A destination: `<address>`, a `data:` address or an address of at most `ADDRESS_MAX` characters; the title that may follow it. */
const DESTINATION = String.raw`(?:<[^>]{1,${ADDRESS_MAX}}>|${DATA_ADDRESS}|[^)\s]{1,${ADDRESS_MAX}})`
const DESTINATION_CAPTURED = String.raw`(?:<([^>]{1,${ADDRESS_MAX}})>|(${DATA_ADDRESS}|[^)\s]{1,${ADDRESS_MAX}}))`
const TITLE = String.raw`(?:\s+"[^"]{0,${TITLE_MAX}}")?`
/** The image a link's text may hold has the bounds of an image on its own: past them it is no image and the text stays as written. */
const IMAGE = String.raw`!\[[^\]]{0,${IMAGE_ALT_MAX}}\]\(${INNER_DESTINATION}\)`
/**
 * Code, a wikilink, a Markdown link or image, bold text, a web address, or an image that is a link
 * (`[![alt](picture)](address)`, which is one link, after the plain link, which does not read it), or inline math, in a line of text.
 */
const INLINE = new RegExp(
  [
    String.raw`(\x60+)([\s\S]*?)\1`,
    UNESCAPED + String.raw`(!?)\[\[((?:[^\]|#]|\](?!\])){1,${WIKI_TARGET_MAX}})(#[^\]|]{0,${WIKI_HEADING_MAX}})?(?:\|([^\]]{1,${WIKI_ALIAS_MAX}}))?\]\]`,
    String.raw`(!?)\[(?!${IMAGE}\]\()([^\]]{0,${LINK_TEXT_MAX}})\]\(${DESTINATION_CAPTURED}${TITLE}\)`,
    String.raw`\*\*([\s\S]+?)\*\*`,
    String.raw`__([\s\S]+?)__`,
    String.raw`<(https?:\/\/[^>\s]+)>`,
    String.raw`(https?:\/\/[^\s<>)\]]+)`,
    String.raw`\[!\[([^\]]{0,${IMAGE_ALT_MAX}})\]\(${INNER_DESTINATION}\)\]\(${DESTINATION_CAPTURED}${TITLE}\)`,
    String.raw`(?<![\\$\w])\$(?![\s$])([^$\n]*?[^\s$\\])\$(?![\w$])`
  ].join('|'),
  'g'
)

/** Whether the character at `at` is escaped: an odd number of backslashes before it. */
function escapedAt(text: string, at: number): boolean {
  let slashes = 0
  while (at - slashes > 0 && text[at - slashes - 1] === '\\') slashes++
  return slashes % 2 === 1
}

/** Text with the marks the panel cannot draw taken out: HTML tags (an escaped `<` is none), emphasis, strikethrough, escapes (of any ASCII punctuation, as CommonMark has them). */
function plainInline(text: string): string {
  return throughTags(text, (head) => head.replace(HTML_TAG, (tag: string, at: number) => (escapedAt(head, at) ? tag : '')))
    .replace(/~~/g, '')
    .replace(/==(?=\S)([^=\n]+?)(?<=\S)==/g, '$1')
    .replace(/(^|[^*\\])\*(?=\S)([^*]+?)\*/g, '$1$2')
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
}

/**
 * A line of text as runs the panel draws: its links to notes and files as links that open
 * them, web links as they were, bold and code kept; italics and strikethrough read as plain
 * text, which Orca's Text cannot show.
 */
export function inlineRuns(line: string, notePath: string, bold: boolean = false): Inline[] {
  const runs: Inline[] = []
  const text = (value: string, code: boolean = false, start: boolean = false, refs: boolean = true): void => {
    // An escaped hash stays out of a reference: it is set aside while the escapes come out, then put back.
    const shown = code ? value : plainInline(value.replace(/\\#/g, '\u0000'))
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
  for (const match of line.matchAll(INLINE)) {
    if (match[18] !== undefined && !outsideWhole(whole, match.index, match.index + match[0].length, (part) => part.startsWith('[['))) continue
    text(line.slice(at, match.index), false, at === 0)
    at = (match.index || 0) + match[0].length
    if (match[1] !== undefined) text(match[2].trim(), true)
    else if (match[4] !== undefined) {
      const target = match[4].trim()
      const shown = shownAlias(match[3], match[6]) || (isAttachmentName(target) ? target.split('/').pop() || target : target + (match[5] || ''))
      if (match[3] === '!' && isAttachmentName(target)) text(`(${shown})`, false, false, false)
      else runs.push({ kind: isAttachmentName(target) ? 'file' : 'note', text: shown, target, ...(match[3] === '!' ? { embed: true } : {}) })
    } else if (match[18] !== undefined) {
      text(match[18], true)
    } else if (match[8] !== undefined || match[15] !== undefined) {
      const linkedImage = match[15] !== undefined
      const address = linkedImage ? match[16] || match[17] || '' : match[9] || match[10] || ''
      const label = plainInline(linkedImage ? match[15] : match[8]).replace(/`/g, '').trim()
      const note = markdownNoteAddress(address)
      const file = markdownFileAddress(address)
      if (!linkedImage && match[7] === '!' && note === null) text(label ? `(${label})` : '', false, false, false)
      else if (/^(https?:\/\/|mailto:)/i.test(address)) runs.push({ kind: 'link', text: label || address, href: address })
      else if (note !== null) runs.push({ kind: 'note', text: label || noteTitleOf(note), target: joinNotePath(notePath, note), ...(!linkedImage && match[7] === '!' ? { embed: true } : {}) })
      else if (file !== null) runs.push({ kind: 'file', text: label || file.split('/').pop() || file, target: joinNotePath(notePath, file) })
      else text(label, false, false, false)
    } else if (match[11] !== undefined || match[12] !== undefined) {
      for (const run of inlineRuns(match[11] ?? match[12], notePath, true)) {
        const last = runs[runs.length - 1]
        if (run.kind === 'text' && last && last.kind === 'text' && last.bold && !last.code && !run.code) last.text += run.text
        else runs.push(run)
      }
    } else {
      // A bare address: the punctuation that ends the sentence is not part of it.
      const address = match[13] || match[14]
      const tail = match[13] ? '' : (/[.,;:!?]+$/.exec(address) || [''])[0]
      const href = tail ? address.slice(0, -tail.length) : address
      const ref = refOfAddress(href)
      runs.push(ref ? { kind: 'ref', ...ref, ...(bold ? { bold } : {}) } : { kind: 'link', text: href, href })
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
