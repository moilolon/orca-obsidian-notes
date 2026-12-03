/**
 * The pictures a note needs, asked of the worker: its images, and what the worker draws.
 *
 * The worker answers each picture with the name Orca gave it, and Orca drops the pictures
 * least shown past its limit. So a name is not kept for good: every picture is asked for
 * again each time a note is opened, which registers it again, and what the panel shows stays
 * until the answer comes.
 *
 * @module
 */
import { plugin, read, set } from 'orca'
import type { BadgeImage, Segment } from '../../markdown/types'
import { badgeSources, diagramSources, imageSources, ruleSources, swatchSources, vault, type Drawing } from '../state'

/** The pictures asked for since a note was last opened, so a render does not ask twice. */
const asked = new Set<string>()

/** A note is being opened: each picture it shows is asked of the worker again. */
export function askPicturesAgain(): void {
  asked.clear()
}

/** Asks the worker for the note's images, one after another. */
export async function loadImages(segments: readonly Segment[]): Promise<void> {
  // The images of the note, those inside its text and the icon a heading shows before its text.
  const targets = segments.flatMap((segment) =>
    segment.kind === 'image'
      ? [segment.target]
      : segment.kind === 'heading' && segment.icon
        ? [segment.icon]
        : segment.kind === 'markdown' && segment.images
          ? segment.images.flatMap((image) => (image.target ? [image.target] : []))
          : []
  )
  for (const target of targets) {
    const key = `image:${target}`
    if (asked.has(key)) continue
    asked.add(key)
    let src: string | null = null
    try {
      src = (await plugin.request('notes.image', { vault: read(vault), target })).src
    } catch {
      // Shown by its name, as before images were drawn.
    }
    set(imageSources, { ...read(imageSources), [target]: src })
  }
}

/** Asks the worker to draw a Mermaid diagram; until it answers, the panel shows a placeholder. */
export async function loadDiagram(key: string, code: string, scheme: 'light' | 'dark'): Promise<void> {
  if (asked.has(key)) return
  asked.add(key)
  let drawing: Drawing | null = null
  try {
    const answer = await plugin.request('notes.diagram', { code, scheme })
    drawing = answer.src ? { src: answer.src, width: answer.width } : null
  } catch {
    // Shown as code, as before diagrams were drawn.
  }
  set(diagramSources, { ...read(diagramSources), [key]: drawing })
}

/** Asks the worker for the color swatches not asked for yet, all at once. */
export async function loadSwatches(colors: string[]): Promise<void> {
  const key = (color: string): string => `swatch:${color}`
  const missing = colors.filter((color) => !asked.has(key(color)))
  if (!missing.length) return
  missing.forEach((color) => asked.add(key(color)))
  let srcs: (string | null)[] = missing.map(() => null)
  try {
    srcs = (await plugin.request('notes.swatches', { colors: missing })).srcs
  } catch {
    // No line: the heading reads without it.
  }
  set(swatchSources, { ...read(swatchSources), ...Object.fromEntries(missing.map((color, index) => [color, srcs[index] ?? null])) })
}

/** Asks the worker for the section lines not asked for yet, all at once. */
export async function loadRules(colors: string[]): Promise<void> {
  const key = (color: string): string => `rule:${color}`
  const missing = colors.filter((color) => !asked.has(key(color)))
  if (!missing.length) return
  missing.forEach((color) => asked.add(key(color)))
  let srcs: (string | null)[] = missing.map(() => null)
  try {
    srcs = (await plugin.request('notes.rules', { colors: missing })).srcs
  } catch {
    // A plain rule instead.
  }
  set(ruleSources, { ...read(ruleSources), ...Object.fromEntries(missing.map((color, index) => [color, srcs[index] ?? null])) })
}

/** Asks the worker to draw a row of README badges; until it answers, a placeholder. */
export async function loadBadges(key: string, items: BadgeImage[], centre: boolean): Promise<void> {
  if (asked.has(key)) return
  asked.add(key)
  let drawing: Drawing | null = null
  try {
    const answer = await plugin.request('notes.badges', { items, centre })
    drawing = answer.src ? { src: answer.src, width: answer.width } : null
  } catch {
    // Their texts instead.
  }
  set(badgeSources, { ...read(badgeSources), [key]: drawing })
}
