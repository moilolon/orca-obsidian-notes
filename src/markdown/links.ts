/**
 * The notes and files a note links to, as wikilinks or Markdown links.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { eachProse, fenceAfter, replaceInProse, stripComments } from './code'
import { stripFrontMatter } from './front-matter'
import { isAttachmentName, isImageName, joinNotePath, noteTitleOf, safeDecode } from './paths'
import type { NoteLink } from './types'

/** A target may hold a lone `]`, as in `[[[V] Hours.json]]`: only `]]` ends it. */
const WIKILINK = /(!?)\[\[((?:[^\]|#]|\](?!\]))+)(#[^\]|]*)?(?:\|([^\]]+))?\]\]/g
/** `[text](note.md)` and `[text](<a note.md>)`, with an optional title after the address; the text may be an image (`[![alt](pic.png)](note.md)`). */
const MARKDOWN_LINK = /(!?)\[((?:!\[[^\]]*\]\([^)]*\)|[^\]])*)\]\((?:<([^>]+)>|([^)\s]+))(?:\s+"[^"]*")?\)/g

/** An embed's `|200` or `|200x100`: a size, not a name to show. */
export const EMBED_SIZE = /^\d+(?:x\d+)?$/

/** The name an embed or a link shows: its alias, unless an embed's alias is a size. */
export function shownAlias(embed: string, alias: string | undefined): string {
  const name = (alias || '').trim()
  return embed === '!' && EMBED_SIZE.test(name) ? '' : name
}

/** A link's text with the images in it as their alt text: `![alt](pic.png)` is `alt`. */
function plainLabel(label: string): string {
  return label.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').trim()
}

/** The note path a Markdown link's address names, or null for a web address or another file. */
export function markdownNoteAddress(address: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(address)) return null
  const path = safeDecode(address.split('#')[0])
  return path.toLowerCase().endsWith('.md') ? path : null
}

/** `[[note|alias]]` as bold text (the panel lists the links below the note); embeds as a note. */
export function replaceWikilinks(text: string): string {
  return text.replace(WIKILINK, (_whole, embed: string, target: string, heading: string | undefined, alias: string | undefined) => {
    const shown = (shownAlias(embed, alias) || target + (heading || '')).trim()
    return embed === '!' ? `*(${shown})*` : `**${shown}**`
  })
}

/** Both kinds of note link as bold text: `[[wikilinks]]` and `[text](note.md)`. Web links stay. */
export function replaceNoteLinks(text: string): string {
  return replaceWikilinks(text).replace(MARKDOWN_LINK, (whole, embed: string, label: string, angled?: string, bare?: string) => {
    const path = markdownNoteAddress(angled || bare || '')
    if (path === null) return whole
    const shown = plainLabel(label) || noteTitleOf(path)
    return embed === '!' ? `*(${shown})*` : `**${shown}**`
  })
}

/**
 * The distinct notes a note links to, in order: `[[wikilinks]]` by their target, Markdown links
 * as the vault path they lead to from `notePath`. Embeds, code and comments are left out.
 */
export function noteLinks(text: string, notePath: string): NoteLink[] {
  const links: NoteLink[] = []
  const seen = new Set<string>()
  const add = (label: string, target: string): void => {
    // `Note` and `Note.md` are the one note, as a name and as a file.
    const key = target.toLowerCase().replace(/\.md$/, '')
    if (!target || seen.has(key)) return
    seen.add(key)
    links.push({ label, target })
  }
  eachProse(stripComments(stripFrontMatter(text)), (prose) => {
    for (const match of prose.matchAll(WIKILINK)) {
      if (match[1] !== '!' && !isAttachmentName(match[2].trim())) add(match[2].trim(), match[2].trim())
    }
    for (const match of prose.matchAll(MARKDOWN_LINK)) {
      const path = markdownNoteAddress(match[3] || match[4] || '')
      if (match[1] !== '!' && path !== null) add(plainLabel(match[2]) || noteTitleOf(path), joinNotePath(notePath, path))
    }
  })
  return links
}

/** The local file other than a note a Markdown link's address names; null for a web address or a note. */
export function markdownFileAddress(address: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(address)) return null
  const path = safeDecode(address.split('#')[0])
  return isAttachmentName(path) ? path : null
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
  eachProse(stripComments(stripFrontMatter(text)), (prose) => {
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

/** The file links in a piece of prose, in order, and the prose with them taken out. */
function fileLinksIn(prose: string, notePath: string): { links: NoteLink[]; rest: string } {
  const found: { at: number; link: NoteLink }[] = []
  let rest = prose.replace(WIKILINK, (whole, embed: string, rawTarget: string, _heading: string | undefined, alias: string | undefined, at: number) => {
    const target = rawTarget.trim()
    if (!isAttachmentName(target) || (embed === '!' && isImageName(target))) return whole
    found.push({ at, link: { label: shownAlias(embed, alias) || target.split('/').pop() || target, target } })
    return ''
  })
  rest = rest.replace(MARKDOWN_LINK, (whole, embed: string, label: string, angled: string | undefined, bare: string | undefined) => {
    const path = markdownFileAddress(angled || bare || '')
    if (path === null || (embed === '!' && isImageName(path))) return whole
    found.push({ at: Infinity, link: { label: plainLabel(label) || path.split('/').pop() || path, target: joinNotePath(notePath, path) } })
    return ''
  })
  return { links: found.sort((a, b) => a.at - b.at).map((item) => item.link), rest }
}

/**
 * The files a line links to when it holds nothing else (`![[hours.json]]`, `- [[plan.pdf]]`):
 * the panel draws them there as rows that open them, since Orca's Markdown cannot open a file.
 * Null for any other line.
 */
export function fileLineLinks(line: string, notePath: string): NoteLink[] | null {
  const { links, rest } = fileLinksIn(line, notePath)
  return links.length && !rest.replace(/^\s*(?:[-*+]|\d+[.)])\s/, '').replace(/[\s,;·|]/g, '') ? links : null
}

/** `![[pic.png|120]]`: the target, and what follows the bar. */
const EMBED = /!\[\[([^\]|#]+)(?:\|([^\]]*))?\]\]/g

/**
 * Embedded images in a line of text as Markdown images, which the panel draws (Obsidian finds the
 * file by its name in the whole vault, and so does the worker): `![[pic.png|120]]` is the image
 * `pic.png` and `![[pic.png|A caption]]` the same with a caption. Other embeds are left to
 * `replaceWikilinks`, and so is one in code, an HTML tag or an address (`replaceInProse`).
 */
export function imageEmbedsAsMarkdown(line: string): string {
  return replaceInProse(
    line,
    EMBED,
    (match) => {
      const target = match[1].trim()
      return isImageName(target) ? `![${shownAlias('!', match[2]) || target}](<${target}>)` : match[0]
    },
    (part) => part.startsWith('![[')
  )
}

/** A link reference definition, `[label]: address "title"`: the label, the address and the title. */
const DEFINITION = /^ {0,3}\[([^\]^][^\]]*)\]:[ \t]*(?:<([^>]*)>|(\S+))(?:[ \t]+(?:"([^"]*)"|'([^']*)'|\(([^)]*)\)))?[ \t]*$/

/**
 * Whether a line is a link reference definition by itself: `[label]: address`, an optional quoted
 * title after it and nothing else, so that prose like `[Note]: this matters` is none. The one test
 * of the reader. A line that goes on a paragraph or a list item is not one either, which only the
 * lines before it tell: see `resolveReferenceLinks` and `joinWrappedLines`.
 */
export function isReferenceDefinition(line: string): boolean {
  return DEFINITION.test(line.replace(/\r$/, ''))
}
/** `[text][ref]` and `[text][]`, with the `!` of an image if there is one. */
const REFERENCE_LINK = /(!?)\[([^\]]+)\]\[([^\]]*)\]/g
/** `[shortcut]`, alone: not after `!`, `]` or `\`, not before `[`, `(` or `:`, not `[[`, a footnote or a task box. */
const SHORTCUT_LINK = /(?<![!\]\[\\])\[([^\]^[][^\][]+)\](?![\][(:])/g

function referenceKey(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * The lines with their reference links written out (`[text][ref]`, `[text][]` and `[ref]` become
 * `[text](address "title")`) and the definitions blanked, line for line, as Obsidian shows them;
 * code stays as written. Lines of a note with no definition come back as they were.
 */
export function resolveReferenceLinks(lines: readonly string[]): string[] {
  const defined = new Map<string, { address: string; title?: string }>()
  const where = new Set<number>()
  let fence: string | null = null
  lines.forEach((line, at) => {
    const next = fenceAfter(line.replace(/\r$/, ''), fence)
    if (fence !== null || next !== null) {
      fence = next
      return
    }
    const found = DEFINITION.exec(line.replace(/\r$/, ''))
    if (!found) return
    // Right after a line of text it goes on that paragraph or list item: it is text.
    const before = at > 0 ? lines[at - 1].replace(/\r$/, '') : ''
    if (before.trim() && !where.has(at - 1) && !/^\s*(?:#{1,6}\s|`{3,}|~{3,})/.test(before)) return
    const key = referenceKey(found[1])
    if (!defined.has(key)) defined.set(key, { address: found[2] ?? found[3], title: found[4] ?? found[5] ?? found[6] })
    where.add(at)
  })
  if (!defined.size) return [...lines]
  const target = (label: string): string | null => {
    const found = defined.get(referenceKey(label))
    if (!found) return null
    const address = /[\s()]/.test(found.address) ? `<${found.address}>` : found.address
    return found.title === undefined ? address : `${address} "${found.title.replace(/"/g, '&quot;')}"`
  }
  fence = null
  return lines.map((line, at) => {
    const next = fenceAfter(line.replace(/\r$/, ''), fence)
    if (fence !== null || next !== null) {
      fence = next
      return line
    }
    if (where.has(at)) return ''
    // Never inside code, an HTML tag, an image, a wikilink or an address (`replaceInProse`).
    const full = replaceInProse(line, REFERENCE_LINK, ([whole, bang, text, ref]) => {
      const to = target(ref || text)
      return to === null ? whole : `${bang}[${text}](${to})`
    })
    return replaceInProse(full, SHORTCUT_LINK, ([whole, label]) => {
      const to = target(label)
      return to === null ? whole : `[${label}](${to})`
    })
  })
}
