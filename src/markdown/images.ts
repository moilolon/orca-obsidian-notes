/**
 * The images of a note: on a line of their own, inside its text, and a README's badges.
 *
 * No imports but the files beside it: the panel loads it, and panels cannot reach Node.
 *
 * @module
 */
import { ADDRESS_MAX, bareAddress, DATA_ADDRESS, UNESCAPED, fenceAfter, IMAGE_ALT_MAX, IMG_TAG_MAX, mapOutsideCode, TITLE_MAX } from './code'
import { HTML_IMAGE, INLINE_WRAPPER, alignOf, htmlAttribute, throughTags } from './html'
import { isImageName, joinNotePath, safeDecode } from './paths'
import type { Align, BadgeImage, InlineImage } from './types'

/** The width an image asks for, in pixels: `300`, `300px` or `300x200`; undefined otherwise. */
function widthOf(text: string | undefined): number | undefined {
  const match = /^\s*(\d+)(?:x\d+)?(?:px)?\s*$/.exec(text || '')
  return match ? Number(match[1]) : undefined
}

function withWidth<T extends object>(image: T, width: number | undefined): T & { width?: number } {
  return width ? { ...image, width } : image
}

const IMAGE_EMBED_LINE = /^\s*!\[\[([^\]|#]+)(?:\|([^\]]*))?\]\]\s*$/
const IMAGE_MARKDOWN_LINE = new RegExp(String.raw`^\s*!\[([^\]]*)\]\((?:<([^>]+)>|(${bareAddress(1)}))(?:\s+"[^"]*")?\)\s*$`)

/**
 * The image a line holds on its own: `![[pic.png]]` by its name (Obsidian looks it up in the whole
 * vault), `![alt](pic.png)` as the vault path it leads to from `notePath`. Null for anything else.
 */
export function imageOnLine(line: string, notePath: string): { target: string; alt: string; width?: number } | null {
  const embed = IMAGE_EMBED_LINE.exec(line)
  if (embed) {
    const target = embed[1].trim()
    // `![[pic.png|300]]` gives a width, not a caption.
    const width = widthOf(embed[2])
    const alt = embed[2] && width === undefined ? embed[2].trim() : target
    return isImageName(target) ? withWidth({ target, alt }, width) : null
  }
  const markdown = IMAGE_MARKDOWN_LINE.exec(line)
  if (!markdown) return null
  const address = markdown[2] || markdown[3] || ''
  if (/^[a-z][a-z0-9+.-]*:/i.test(address)) return null
  const path = safeDecode(address.split('#')[0])
  return isImageName(path) ? { target: joinNotePath(notePath, path), alt: markdown[1].trim() || path.split('/').pop() || path } : null
}

/** The vault image an address names from `notePath`; undefined for a web address or another file. */
export function vaultImage(address: string, notePath: string): string | undefined {
  if (!address || /^[a-z][a-z0-9+.-]*:/i.test(address) || address.startsWith('//')) return undefined
  const path = safeDecode(address.split('#')[0])
  return isImageName(path) ? joinNotePath(notePath, path) : undefined
}

/**
 * A line that is an HTML `<img>` of the vault alone, `<p>` or `<a>` around it aside: the image
 * it shows, on the side its `align` asks for. Undefined for any other line.
 */
export function htmlImageOnLine(line: string, notePath: string): { target: string; alt: string; width?: number; align?: Align } | undefined {
  const images: string[] = []
  const rest = throughTags(line, (head) => head.replace(HTML_IMAGE, (tag) => (images.push(tag), '')))
  if (images.length !== 1 || throughTags(rest, (head) => head.replace(INLINE_WRAPPER, '')).trim()) return undefined
  const src = htmlAttribute(images[0], 'src') || ''
  const target = vaultImage(src, notePath)
  if (!target) return undefined
  const alt = (htmlAttribute(images[0], 'alt') || '').trim() || target.split('/').pop() || target
  const align = alignOf(images[0])
  return withWidth({ target, alt, ...(align ? { align } : {}) }, widthOf(htmlAttribute(images[0], 'width')))
}

/** `![alt](address "title")`: the address in group 2 or 3. */
const MARKDOWN_IMAGE = new RegExp(UNESCAPED + String.raw`!\[([^\]]{0,${IMAGE_ALT_MAX}})\]\(\s*(?:<([^>]{1,${ADDRESS_MAX}})>|(${DATA_ADDRESS}|${bareAddress(1)}))(?:\s+"[^"]{0,${TITLE_MAX}}")?\s*\)`, 'g')

/**
 * The text with each image's address changed by `change`, given the image as written: Markdown
 * images and HTML `<img>`, outside code. `change` answers the new address, or null to drop the
 * image, which `dropped` then stands for (nothing, unless it says: the alt text, say). Web images
 * are passed too; images of no kind it knows keep their address. `code`, when given, says which
 * lines are code another way (an indented code block, `codeLines`), whose images are text.
 */
export function mapImages(
  text: string,
  notePath: string,
  change: (image: InlineImage) => string | null,
  dropped: (image: InlineImage) => string = () => '',
  code?: readonly boolean[]
): string {
  let fence: string | null = null
  return text
    .split('\n')
    .map((line, at) => {
      const next = fenceAfter(line, fence)
      const inCode = fence !== null || next !== null || Boolean(code?.[at])
      fence = next
      if (inCode) return line
      return mapOutsideCode(line, (prose) =>
        throughTags(prose, (head) =>
          head.replace(HTML_IMAGE, (tag) => {
            const src = htmlAttribute(tag, 'src') || ''
            const image = imageOf(src, (htmlAttribute(tag, 'alt') || '').trim(), notePath)
            if (!image) return tag
            const to = change(image)
            if (to === null) return dropped(image)
            return tag.replace(/(\ssrc\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s>]+)/i, `$1"${to}"`)
          })
        ).replace(MARKDOWN_IMAGE, (whole, alt: string, angled?: string, bare?: string) => {
          const image = imageOf(angled || bare || '', alt.trim(), notePath)
          if (!image) return whole
          const to = change(image)
          return to === null ? dropped(image) : `![${alt}](${to})`
        })
      )
    })
    .join('\n')
}

function imageOf(src: string, alt: string, notePath: string): InlineImage | null {
  if (/^https?:\/\//i.test(src)) return { src, alt }
  const target = vaultImage(src, notePath)
  return target ? { src, alt, target } : null
}

/** A badge as Markdown (`![alt](url)`, maybe inside a link) or as an HTML `<img>`. */
// The title starts after white space, so the address and the title never match the same characters.
const BADGE_ADDRESS = String.raw`\s*<?(${DATA_ADDRESS}|${bareAddress(1, '>')})>?(?:\s[^)]{0,${TITLE_MAX}})?`
const BADGE_TOKEN = new RegExp(
  [
    String.raw`\[!\[([^\]]{0,${IMAGE_ALT_MAX}})\]\(${BADGE_ADDRESS}\)\]\((?:${DATA_ADDRESS}|[^)]{0,${ADDRESS_MAX}})\)`,
    String.raw`!\[([^\]]{0,${IMAGE_ALT_MAX}})\]\(${BADGE_ADDRESS}\)`,
    String.raw`<img\b[^>]{0,${IMG_TAG_MAX}}>`
  ].join('|'),
  'gi'
)

/**
 * The web images a line holds and nothing else, links and wrappers aside: a README's badges,
 * which the worker draws. Null for any other line, a vault image among them included.
 */
export function badgesOnLine(line: string): BadgeImage[] | null {
  const found: BadgeImage[] = []
  const rest = line.replace(BADGE_TOKEN, (whole, linkedAlt?: string, linkedUrl?: string, alt?: string, url?: string) => {
    const tag = whole.startsWith('<')
    const address = tag ? htmlAttribute(whole, 'src') || '' : linkedUrl || url || ''
    if (!/^https?:\/\//i.test(address)) return whole
    found.push({ alt: (tag ? htmlAttribute(whole, 'alt') || '' : linkedAlt ?? alt ?? '').trim(), url: address })
    return ''
  })
  return found.length && !throughTags(rest, (head) => head.replace(INLINE_WRAPPER, '')).trim() ? found : null
}

/** The images a piece of Markdown shows, each once; `code` as `mapImages` reads it. */
export function inlineImages(text: string, notePath: string, code?: readonly boolean[]): InlineImage[] {
  const found = new Map<string, InlineImage>()
  mapImages(
    text,
    notePath,
    (image) => {
      if (!found.has(image.src)) found.set(image.src, image)
      return image.src
    },
    undefined,
    code
  )
  return [...found.values()]
}
