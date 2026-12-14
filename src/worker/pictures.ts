/**
 * The pictures the panel shows, registered with Orca: the vault's images and the drawings.
 *
 * The vault's images are read from the disk and the drawings rendered to PNG. Orca keeps the
 * bytes (`images.register`) and gives a name, `orca-image:<sha256>`, which its `Image` and
 * `Markdown` take as an address. Nothing is written: Orca checks an installed plugin's folder
 * against its hash, and a file added to it turns the whole plugin `errored`, not only its panel
 * (`docs/plan.md`, section 2).
 *
 * A drawing is drawn at two pixels per CSS pixel, so it stays sharp on dense screens, but Orca
 * takes no image over 4096 pixels a side: one that would pass it is drawn at one pixel per CSS
 * pixel, and one that passes it even so is not drawn.
 *
 * Orca keeps the pictures in memory and drops the least shown ones past its limit, so a
 * picture is registered every time its name is sent, and no name is kept here: the same bytes
 * get the same name, and registering them again takes no more memory.
 *
 * @module
 */
import { readFile, realpath, stat } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { systemFonts } from './font'
import { renderPng, type Scene } from './raster'
import { isInside } from './vault'

/** Orca registers no larger image: the panel shows its name instead. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024

/** The formats Orca's Image shows, by extension: a GIF, SVG or other image is named instead. */
const IMAGE_TYPES = new Set(['.png', '.jpg', '.jpeg', '.webp'])

/**
 * Hands the bytes to Orca and answers the name it gives them, or null when Orca refuses them:
 * not a static PNG, JPEG or WebP, over 8 MiB, or over 4096 pixels a side.
 */
async function registered(orca: OrcaWorkerApi, bytes: Uint8Array): Promise<string | null> {
  try {
    // Its own buffer: a file read or a drawing may be a view of a larger, shared one.
    const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    return (await orca.host.call('images.register', { data })).src
  } catch {
    return null
  }
}

/** The vault image's name in Orca, or null when it is missing, outside the vault, or Orca would not show it. */
export async function imageData(orca: OrcaWorkerApi, root: string, key: string): Promise<string | null> {
  let real: string
  try {
    real = await realpath(resolve(root, key))
  } catch {
    return null
  }
  if (!isInside(await realpath(root), real)) return null
  if (!IMAGE_TYPES.has(extname(real).toLowerCase()) || (await stat(real)).size > MAX_IMAGE_BYTES) return null
  return registered(orca, await readFile(real))
}

/** Orca registers no image wider or taller than this, in pixels. */
export const MAX_IMAGE_SIDE = 4096

/** The pixels per CSS pixel a scene is drawn at: 2, or 1 when 2 would pass Orca's side, or null when 1 passes it too. */
export function drawingScale(scene: Scene): 2 | 1 | null {
  const fits = (scale: number): boolean => Math.ceil(scene.width * scale) <= MAX_IMAGE_SIDE && Math.ceil(scene.height * scale) <= MAX_IMAGE_SIDE
  return fits(2) ? 2 : fits(1) ? 1 : null
}

/** The PNG of each scene already drawn, by what it draws: the section lines are asked for on every note. */
const drawn = new Map<string, Uint8Array>()
const MAX_DRAWN = 200

/**
 * A scene drawn as a PNG, by its name in Orca; `width` is its size in CSS pixels. `src` is
 * null when the scene has text and the system has no font to draw it with, when it is over
 * 4096 pixels a side even at one pixel per CSS pixel, or when Orca refuses the drawing.
 */
export async function sceneData(orca: OrcaWorkerApi, scene: Scene): Promise<{ src: string | null; width: number }> {
  const fonts = systemFonts()
  if (!fonts && scene.shapes.some((shape) => shape.kind === 'text')) return { src: null, width: scene.width }
  const scale = drawingScale(scene)
  if (scale === null) return { src: null, width: scene.width }
  const key = JSON.stringify(scene)
  let png = drawn.get(key)
  if (png === undefined) {
    png = renderPng(scene, fonts, scale)
    if (drawn.size >= MAX_DRAWN) drawn.delete(drawn.keys().next().value as string)
    drawn.set(key, png)
  }
  return { src: await registered(orca, png), width: scene.width }
}
