/**
 * A segment of runs: text with its links to notes and files as buttons, and its issue and pull request references as web links.
 *
 * @module
 */
import { Box, Button, Code, Heading, Link, Markdown, read, Row, Stack, Text } from 'orca'
import type { Inline, Segment } from '../../markdown/types'
import { followLink, openFile } from '../actions/note'
import { findLink } from '../rules/views'
import { guarded, note, text } from '../state'
import { TASK_BOX_WIDTH } from '../ui'

/** What Orca's Markdown links in plain text: a `www.` address and an e-mail address, at the start of the text or after a space or an opening mark. */
const AUTOLINKED = /(?<![^\s(*_~])(?:www\.(?:[\w-]+\.)*[A-Za-z0-9-]+\.[A-Za-z0-9-]+[^\s<]*|[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g

/**
 * A run as Markdown, for a `#` heading's pieces, each of which goes to Orca's Markdown as `# ` and its text: the text is
 * escaped so it reads as the text it is (a `#` before the end of the piece is no closing sequence, a `!` before a link no
 * image; `&` is left, so entities read as the characters main shows), and an address holds no parenthesis, space or angle
 * bracket (written %28, %29, %20, %3C, %3E and %5C, which open the same address). Italics and strikethrough are not kept (the runs
 * have neither); a highlight is bold, as it always was. Orca's Markdown links a bare `www.` address and an e-mail address in text (GFM's
 * autolink literal), and a backslash inside one would show in it or end it, so what it links is written as it is, but for the
 * punctuation that ends a sentence after it, which is escaped like the rest.
 */
function runMarkdown(run: Inline): string {
  const mark = (value: string): string => value.replace(/[\\`*_[\]<>~|#!]/g, '\\$&')
  const escape = (value: string): string => {
    let out = ''
    let last = 0
    for (const match of value.matchAll(AUTOLINKED)) {
      const address = match[0].replace(/[?!.,:*_~]+$/, '')
      out += mark(value.slice(last, match.index)) + address
      last = match.index + address.length
    }
    return out + mark(value.slice(last))
  }
  const address = (href: string): string => href.replace(/[()\s<>\\]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`)
  if (run.kind === 'link') return `[${escape(run.text)}](${address(run.href)})`
  if (run.kind === 'ref') return `[${escape(run.label)}](${address(run.href)})`
  if (run.kind !== 'text') return escape(run.text)
  if (run.code) {
    // A fence longer than any run of backticks in the text; a space inside it when the text starts or ends with a backtick.
    const fence = '`'.repeat(Math.max(0, ...(run.text.match(/`+/g) ?? []).map((ticks) => ticks.length)) + 1)
    const pad = /^`|`$/.test(run.text) || /^ .* $/.test(run.text) ? ' ' : ''
    return `${fence}${pad}${run.text}${pad}${fence}`
  }
  if (!run.bold) return escape(run.text)
  // The spaces at its ends stay outside the marks, or they would not open or close the bold.
  const [, before, body, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(run.text) ?? ['', '', run.text, '']
  return body ? `${before}**${escape(body)}**${after}` : run.text
}

/**
 * Text and web links in a row, as one piece of text: what sits between two link boxes; `heading` draws it as a heading's.
 * A `#` heading's piece is Orca's `Markdown` of `# text`, the only thing that has the size of one (Orca's Heading has no such level);
 * as the first block of its own Markdown it has no margin above, and the row spaces the pieces.
 */
function TextPiece(runs: readonly Inline[], heading?: 1 | 2 | 3 | 4) {
  if (heading === 1) return <Markdown content={`# ${runs.map(runMarkdown).join('')}`} />
  // In a heading nothing nests a Text, which takes its own size: bold and code read as plain, links stay.
  // Orca's level 3 Heading draws small capitals the Link does not take, so its label is written in them.
  const label = (text: string): string => (heading === 3 ? text.toUpperCase() : text)
  const children = runs.map((run) => {
    if (heading) {
      if (run.kind === 'link') return <Link href={run.href}>{label(run.text)}</Link>
      if (run.kind === 'ref') return <Link href={run.href}>{label(run.label)}</Link>
      return run.text
    }
    if (run.kind === 'link') return <Link href={run.href}>{run.text}</Link>
    if (run.kind === 'ref') return run.bold ? <Text weight="semibold"><Link href={run.href}>{run.label}</Link></Text> : <Link href={run.href}>{run.label}</Link>
    if (run.kind !== 'text') return run.text
    return run.code ? <Code>{run.text}</Code> : run.bold ? <Text weight="semibold">{run.text}</Text> : run.text
  })
  // A `####` is the small semibold text the panel draws it with; Orca's Heading has three levels.
  if (heading === 4) return <Text size="sm" weight="semibold">{children}</Text>
  return heading ? <Heading level={heading}>{children}</Heading> : <Text>{children}</Text>
}

/**
 * A line that links to notes or files of the vault, or refers to issues and pull requests, drawn
 * by the panel: in Orca's Markdown such a link is text that does nothing, and a reference is
 * plain text. Each link to a note or a file is a small box with its icon, as the note's links are
 * drawn elsewhere, which opens it; a reference is a web link in the text; the text around them
 * flows in the same row. A link to nothing in the vault is drawn, but cannot be pressed.
 * With `heading` (a level) the text is a heading's, so a heading that links to a note keeps its size.
 */
export function Runs(runs: readonly Inline[], heading?: 1 | 2 | 3 | 4) {
  const open = read(note)
  const pieces: ReturnType<typeof Text>[] = []
  let between: Inline[] = []
  const flush = (): void => {
    // The row spaces its pieces: the text's own spaces at its ends would double the room.
    const trimmed = between.map((run, index) => {
      if (run.kind !== 'text' || run.code) return run
      const text = index === 0 ? run.text.trimStart() : run.text
      return { ...run, text: index === between.length - 1 ? text.trimEnd() : text }
    })
    const shown = trimmed.filter((run) => run.kind === 'ref' || run.text)
    if (shown.length) pieces.push(TextPiece(shown, heading))
    between = []
  }
  for (const run of runs) {
    if (run.kind !== 'note' && run.kind !== 'file') {
      between.push(run)
      continue
    }
    flush()
    const link = run.kind === 'note' ? findLink(open?.links, run.target, true) : findLink(open?.files, run.target)
    const missing = !link || link.path === null
    pieces.push(
      <Button
        size="xs"
        variant="outline"
        icon={run.kind === 'file' ? 'file' : run.embed ? 'layers' : 'link'}
        disabled={missing}
        tooltip={missing ? text(run.kind === 'note' ? 'linkMissing' : 'fileMissing') : link.path || link.target}
        onPress={() => guarded(async () => (link ? (run.kind === 'note' ? followLink(link) : openFile(link)) : undefined))}
      >
        {run.text}
      </Button>
    )
  }
  flush()
  return (
    <Row gap="xs" align="center" wrap>
      {pieces}
    </Row>
  )
}

/**
 * A list whose items link to notes or files: the bullet or number in a column as wide as a
 * Markdown list's, the text beside it, nested items one column further in.
 */
export function ListView(segment: Extract<Segment, { kind: 'list' }>) {
  return (
    <Stack gap="xs">
      {segment.items.map((item) => (
        <Box direction="row" align="start">
          {item.level ? <Box width={item.level * TASK_BOX_WIDTH} shrink={false} /> : null}
          <Box width={TASK_BOX_WIDTH} shrink={false} align="center">
            <Text muted={item.marker !== '•'}>{item.marker}</Text>
          </Box>
          <Box grow>{Runs(item.runs)}</Box>
        </Box>
      ))}
    </Stack>
  )
}
