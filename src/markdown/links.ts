/**
 * The notes and files a note links to, as wikilinks or Markdown links.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { ADDRESS_MAX, DATA_ADDRESS, eachProse, fenceAfter, IMAGE_ALT_MAX, INNER_DESTINATION, LABEL_MAX, LINK_TEXT_MAX, mathParts, replaceInProse, stripComments, TITLE_MAX, UNESCAPED, WIKI_ALIAS_MAX, WIKI_HEADING_MAX, WIKI_TARGET_MAX } from './code'
import { stripFrontMatter } from './front-matter'
import { codeLines } from './segments'
import { isAttachmentName, isImageName, joinNotePath, noteTitleOf, safeDecode } from './paths'
import type { NoteLink } from './types'

/** A target may hold a lone `]`, as in `[[[V] Hours.json]]`: only `]]` ends it. */
const WIKILINK = new RegExp(UNESCAPED + String.raw`(!?)\[\[((?:[^\]|#]|\](?!\])){1,${WIKI_TARGET_MAX}})(#[^\]|]{0,${WIKI_HEADING_MAX}})?(?:\|([^\]]{1,${WIKI_ALIAS_MAX}}))?\]\]`, 'g')
/** `[text](note.md)` and `[text](<a note.md>)`, with an optional title after the address; the text may be an image (`[![alt](pic.png)](note.md)`). */
// The image the text may hold has the bounds of an image on its own: past them it is no image and the text stays as written.
const MARKDOWN_LINK = new RegExp(
  String.raw`(!?)\[((?:!\[[^\][]{0,${IMAGE_ALT_MAX}}\]\(${INNER_DESTINATION}\)|[^\]]){0,${LINK_TEXT_MAX}})\]\((?:<([^>]{1,${ADDRESS_MAX}})>|(${DATA_ADDRESS}|[^)\s]{1,${ADDRESS_MAX}}))(?:\s+"[^"]{0,${TITLE_MAX}}")?\)`,
  'g'
)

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

/**
 * `[[note|alias]]` as bold text (the panel lists the links below the note), and so is an embed of a
 * note, a heading or a block: it is a link where the panel cannot draw a button. An embed of a file
 * stays `*(name)*`.
 */
export function replaceWikilinks(text: string): string {
  return text.replace(WIKILINK, (_whole, embed: string, target: string, heading: string | undefined, alias: string | undefined) => {
    const shown = (shownAlias(embed, alias) || target + (heading || '')).trim()
    return embed === '!' && isAttachmentName(target.trim()) ? `*(${shown})*` : `**${shown}**`
  })
}

/** Both kinds of note link as bold text: `[[wikilinks]]` and `[text](note.md)`. Web links stay. */
export function replaceNoteLinks(text: string): string {
  return replaceWikilinks(text).replace(MARKDOWN_LINK, (whole, embed: string, label: string, angled?: string, bare?: string) => {
    const path = markdownNoteAddress(angled || bare || '')
    if (path === null) return whole
    const shown = plainLabel(label) || noteTitleOf(path)
    return `**${shown}**`
  })
}

/** What makes two links one note: the target in lower case, `.md` or not (`Note` and `Note.md` are the one note, as a name and as a file). */
export function noteKey(target: string): string {
  return target.toLowerCase().replace(/\.md$/, '')
}

/**
 * A note's prose as its links count it, the one reading `noteLinks` and `fileLinks` share: front matter
 * and comments gone, reference links written out (`resolveReferenceLinks`, as the panel reads them),
 * and no line of code, fenced or indented, a quote's or a list item's included (`codeLines`), nor inline code.
 */
function eachNoteProse(text: string, visit: (prose: string) => void): void {
  if (read?.text !== text) {
    const stripped = stripFrontMatter(text)
    const split = (value: string): string[] => value.split('\n').map((line) => line.replace(/\r$/, ''))
    const lines = split(stripComments(stripped, undefined, codeLines(split(stripped))))
    const code = codeLines(lines)
    read = { text, lines: resolveReferenceLinks(lines, code), code }
  }
  eachProse(read.lines, read.code, visit)
}

/** The last note read for its links: the panel asks for its notes and its files in turn, and the worker for one note at a time. */
let read: { text: string; lines: string[]; code: boolean[] } | undefined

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
const EMBED = new RegExp(UNESCAPED + String.raw`!\[\[([^\]|#]{1,${WIKI_TARGET_MAX}})(?:\|([^\]]{0,${WIKI_ALIAS_MAX}}))?\]\]`, 'g')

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

/**
 * A link reference definition, `[label]: address "title"`: the label, the address and the title. A
 * label holds no bracket and something that is not a space, and does not start with `^` (a footnote).
 */
const DEFINITION = /^ {0,3}\[(?!\^)(?=[^\][]*[^\][\s])([^\][]*)\]:[ \t]*(?:<([^>]*)>|(\S+))(?:[ \t]+(?:"([^"]*)"|'([^']*)'|\(([^)]*)\)))?[ \t]*$/

/**
 * Whether a line is a link reference definition by itself: `[label]: address`, an optional quoted
 * title after it and nothing else, so that prose like `[Note]: this matters` is none. The one test
 * of the reader. A line that goes on a paragraph or a list item is not one either, which only the
 * lines before it tell: see `resolveReferenceLinks` and `joinWrappedLines`.
 */
export function isReferenceDefinition(line: string): boolean {
  return DEFINITION.test(line.replace(/\r$/, ''))
}

/** A line that is only a title, `"Title"`, `'Title'` or `(Title)`: where a definition's title may go when it is not on its own line. */
const TITLE_LINE = /^[ \t]*(?:"([^"]*)"|'([^']*)'|\(([^)]*)\))[ \t]*$/

/** Whether a line is only a title (`TITLE_LINE`). */
export function isTitleLine(line: string): boolean {
  return TITLE_LINE.test(line.replace(/\r$/, ''))
}

/** Whether a line is a definition with no title of its own: one on the line after it is its title. */
export function definitionTitleOnNextLine(line: string): boolean {
  const found = DEFINITION.exec(line.replace(/\r$/, ''))
  return found !== null && found[4] === undefined && found[5] === undefined && found[6] === undefined
}
/**
 * `[text][label]` and `[text][]`, with the `!` of an image if there is one, not after a backslash.
 * The text may hold brackets one deep, as an image does (`[![CI][badge]][ci]`).
 */
const REFERENCE_LINK = new RegExp(String.raw`(?<!\\)(!?)\[((?:[^\][]|\[[^\][]{0,${LABEL_MAX}}\]){1,${LINK_TEXT_MAX}})\]\[([^\][]{0,${LABEL_MAX}})\]`, 'g')
/** `[label]` or `![label]`, not after a backslash, nor before `[` or `(`, where it would be another kind of link. */
const SHORTCUT_LINK = new RegExp(String.raw`(?<!\\)(!?)\[([^\][]{1,${LABEL_MAX}})\](?![[(])`, 'g')
/** A label in brackets, not after a backslash: what is left of a reference once the note is read. */
const LABEL = new RegExp(String.raw`(?<!\\)\[([^\][]{1,${LABEL_MAX}})\]`, 'g')
/** What a list item or a callout puts before a task's box or a callout's type. */
const BEFORE_BOX = /^(?:[ \t]*>)*[ \t]*(?:[-*+]|\d+[.)])[ \t]+$/
const BEFORE_CALLOUT = /^(?:[ \t]*>)+[ \t]*$/
/** A link's text or label may hold code, a tag, an image or a wikilink whole, but never a link's destination. */
const IN_LABEL = (part: string): boolean => !part.startsWith(']')

/**
 * What comes before `index` on its line when it is only what a list item or a callout puts there (quote
 * marks, spaces, a marker), found by looking back as far as that goes and no further: null when something
 * else is there. A line is not read from its start for each label in it.
 */
function leadBefore(input: string, index: number): string | null {
  let start = index
  while (start > 0 && /[ \t>\-*+0-9.)]/.test(input[start - 1])) start--
  return start === 0 || input[start - 1] === '\n' ? input.slice(start, index) : null
}

/** Whether a `[x]` found in a line is a task's box: one character right after a list marker, and a space or the end after it. */
function isBox(match: RegExpExecArray, label: string): boolean {
  const after = match.input.charAt(match.index + match[0].length)
  if (label.length !== 1 || !(after === '' || /\s/.test(after))) return false
  const lead = leadBefore(match.input, match.index)
  return lead !== null && BEFORE_BOX.test(lead)
}

/** A label as CommonMark matches it: spaces collapsed, case folded. */
function referenceKey(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toUpperCase().toLowerCase()
}

/**
 * The lines with their reference links written out (`[text][label]`, `[label][]` and `[label]`, and
 * the images of each form, become `[text](address "title")`) as CommonMark resolves them, a label of
 * any length and case; a task's box and a callout's type are never one. A definition is blanked, line
 * for line, as Obsidian shows it, only when no label in brackets is left in the note that names it,
 * so that no address is lost (a task's box names none); code, a fence or `code` (`codeLines`: an
 * indented code block), and math stay as written. So does a line of `html` (a block of HTML no
 * Markdown reads), whose labels still keep their definitions in view. Lines of a note with no
 * definition come back as they were.
 */
export function resolveReferenceLinks(lines: readonly string[], code?: readonly boolean[], html?: readonly boolean[]): string[] {
  const defined = new Map<string, { address: string; title?: string }>()
  const where = new Map<number, string>()
  // The lines that are a definition's title, which no definition is read from.
  const titled = new Set<number>()
  let fence: string | null = null
  lines.forEach((line, at) => {
    if (titled.has(at)) return
    const next = fenceAfter(line.replace(/\r$/, ''), fence)
    if (fence !== null || next !== null || code?.[at] || html?.[at]) {
      fence = next
      return
    }
    const found = DEFINITION.exec(line.replace(/\r$/, ''))
    if (!found) return
    // Right after a line of text it goes on that paragraph or list item: it is text.
    const before = at > 0 ? lines[at - 1].replace(/\r$/, '') : ''
    if (before.trim() && !where.has(at - 1) && !/^\s*(?:#{1,6}\s|`{3,}|~{3,})/.test(before)) return
    const key = referenceKey(found[1])
    // No title of its own: a line after it that is only a title is its title, and goes with it.
    const second = at + 1 < lines.length && !code?.[at + 1] && !html?.[at + 1] ? TITLE_LINE.exec(lines[at + 1].replace(/\r$/, '')) : null
    const own = found[4] ?? found[5] ?? found[6]
    const title = own ?? (second ? (second[1] ?? second[2] ?? second[3]) : undefined)
    if (!defined.has(key)) defined.set(key, { address: found[2] ?? found[3], title })
    where.set(at, key)
    if (own === undefined && second) {
      where.set(at + 1, key)
      titled.add(at + 1)
    }
  })
  if (!defined.size) return [...lines]
  const target = (label: string): string | undefined => {
    const found = defined.get(referenceKey(label))
    if (!found) return undefined
    const address = /[\s()]/.test(found.address) ? `<${found.address}>` : found.address
    return found.title === undefined ? address : `${address} "${found.title.replace(/"/g, '&quot;')}"`
  }
  /** A line with its references written out; `images` alone, for a link's text, which holds no link. Never inside code, a tag, an image, a wikilink or an address (`replaceInProse`). */
  const resolve = (line: string, images: boolean = false): string => {
    // Math is no prose for a link: `$a[i]$` is an index.
    const math = mathParts(line)
    const full = replaceInProse(
      line,
      REFERENCE_LINK,
      ([, bang, text, label]) => {
        const to = images && !bang ? undefined : target(label || text)
        // A label nothing defines: the search goes on inside it, as `[foo][bar][baz]` links `bar`.
        return to === undefined ? undefined : `${bang}[${text.includes('[') ? resolve(text, true) : text}](${to})`
      },
      IN_LABEL,
      math
    )
    return replaceInProse(
      full,
      SHORTCUT_LINK,
      (match) => {
        const [, bang, label] = match
        if (images && !bang) return undefined
        // A task's box (`- [x]`, any one character) and a callout's type (`> [!note]`) are not references.
        if (!bang && (isBox(match, label) || (label.startsWith('!') && BEFORE_CALLOUT.test(leadBefore(match.input, match.index) ?? '-')))) return undefined
        const to = target(label)
        return to === undefined ? undefined : `${bang}[${label}](${to})`
      },
      IN_LABEL,
      mathParts(full)
    )
  }
  fence = null
  const read = lines.map((line, at) => {
    const next = fenceAfter(line.replace(/\r$/, ''), fence)
    if (fence !== null || next !== null || code?.[at]) {
      fence = next
      return { line, code: true }
    }
    return { line: where.has(at) || html?.[at] ? line : resolve(line), code: false }
  })
  // The labels still in brackets outside code, read a paragraph at a time since one may wrap: a
  // definition one of them names stays, as written.
  const left = new Set<string>()
  let paragraph: string[] = []
  const scan = (): void => {
    const text = paragraph.join('\n')
    if (paragraph.length) replaceInProse(text, LABEL, (match) => void (isBox(match, match[1]) || left.add(referenceKey(match[1]))), IN_LABEL, mathParts(text))
    paragraph = []
  }
  read.forEach(({ line, code }, at) => {
    if (code || where.has(at) || !line.trim()) scan()
    else paragraph.push(line)
  })
  scan()
  const hidden = (at: number): boolean => where.has(at) && !left.has(where.get(at)!)
  // A line indented four columns that goes on a hidden definition would start a block of code once
  // the definition is blank: it is a paragraph's line, so it loses the indentation, as a paragraph's do.
  return read.map(({ line, code }, at) => (hidden(at) ? '' : !code && at > 0 && hidden(at - 1) && /^(?: {4}| {0,3}\t)/.test(line) ? line.trimStart() : line))
}
