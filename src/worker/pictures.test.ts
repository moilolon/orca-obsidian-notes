// The drawings handed to Orca keep within the size it registers, over a stand-in for its host call.
import { assert, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import { drawingScale, MAX_IMAGE_SIDE, sceneData } from './pictures'
import type { Scene } from './raster'

/** A stand-in for the worker's Orca that records each PNG handed to `images.register`, and names it. */
function standIn(): { orca: OrcaWorkerApi; registered: Buffer[] } {
  const registered: Buffer[] = []
  const call = async (method: string, params: { data: ArrayBuffer }) => {
    assert.equal(method, 'images.register')
    registered.push(Buffer.from(params.data))
    return { src: `orca-image:${registered.length}` }
  }
  return { orca: { host: { call } } as unknown as OrcaWorkerApi, registered }
}

/** A scene of one rectangle, `width` by `height` CSS pixels: shapes alone, drawn with or without a font. */
const box = (width: number, height: number): Scene => ({ width, height, shapes: [{ kind: 'rect', x: 0, y: 0, width, height, fill: '#3366cc' }] })

/** The pixel size a PNG's header gives. */
const sizeOf = (png: Buffer): { width: number; height: number } => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) })

test('a drawing is two pixels per CSS pixel while that fits Orca’s side, one past it, and none past it at one', () => {
  assert.equal(drawingScale(box(2048, 10)), 2)
  assert.equal(drawingScale(box(10, 2048.5)), 1)
  assert.equal(drawingScale(box(MAX_IMAGE_SIDE, 10)), 1)
  assert.equal(drawingScale(box(10, MAX_IMAGE_SIDE + 1)), null)
})

test('a drawing over 2048 CSS pixels a side is registered at one pixel per CSS pixel, and one over 4096 is not drawn', async () => {
  const { orca, registered } = standIn()
  const small = await sceneData(orca, box(300, 4))
  assert.deepEqual(small, { src: 'orca-image:1', width: 300 })
  assert.deepEqual(sizeOf(registered[0]), { width: 600, height: 8 })
  const wide = await sceneData(orca, box(3000, 4))
  assert.deepEqual(wide, { src: 'orca-image:2', width: 3000 })
  assert.deepEqual(sizeOf(registered[1]), { width: 3000, height: 4 })
  const tall = await sceneData(orca, box(4, 2500))
  assert.ok(tall.src)
  assert.deepEqual(sizeOf(registered[2]), { width: 4, height: 2500 })
  assert.deepEqual(await sceneData(orca, box(MAX_IMAGE_SIDE + 1, 4)), { src: null, width: MAX_IMAGE_SIDE + 1 })
  assert.equal(registered.length, 3)
  for (const png of registered) assert.ok(Math.max(sizeOf(png).width, sizeOf(png).height) <= MAX_IMAGE_SIDE)
})
