/**
 * The pictures the panel shows, as `data:` addresses: the vault's images and the drawings.
 *
 * The vault's images are read from the disk and the drawings rendered to PNG. Nothing is
 * written: an installed plugin's folder is checked against its hash each time the panel
 * mounts, so a file written there breaks the panel.
 *
 * @module
 */
import { readFile, realpath, stat } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { systemFonts } from './font'
import { renderPng, type Scene } from './raster'
import { isInside } from './vault'

/** Larger images are not sent: the panel shows their name instead. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024

/** The formats Orca's Image shows, by extension: a GIF, SVG or other image is named instead. */
const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }

const dataUrl = (type: string, bytes: Uint8Array): string => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`

/** The vault image as a `data:` address, or null when it is missing, outside the vault, too large or of a kind Orca does not show. */
export async function imageData(root: string, key: string): Promise<string | null> {
  let real: string
  try {
    real = await realpath(resolve(root, key))
  } catch {
    return null
  }
  if (!isInside(await realpath(root), real)) return null
  const type = IMAGE_TYPES[extname(real).toLowerCase()]
  if (!type || (await stat(real)).size > MAX_IMAGE_BYTES) return null
  return dataUrl(type, await readFile(real))
}

/** Scenes already drawn, by what they draw: the section lines are asked for on every note. */
const drawn = new Map<string, string>()
const MAX_DRAWN = 200

/**
 * A scene as a PNG `data:` address; `width` is its size in CSS pixels. `src` is null when the
 * scene has text and the system has no font to draw it with.
 */
export function sceneData(scene: Scene): { src: string | null; width: number } {
  const fonts = systemFonts()
  if (!fonts && scene.shapes.some((shape) => shape.kind === 'text')) return { src: null, width: scene.width }
  const key = JSON.stringify(scene)
  let src = drawn.get(key)
  if (src === undefined) {
    src = dataUrl('image/png', renderPng(scene, fonts))
    if (drawn.size >= MAX_DRAWN) drawn.delete(drawn.keys().next().value as string)
    drawn.set(key, src)
  }
  return { src, width: scene.width }
}
