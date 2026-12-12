import { assert, test } from 'orca/testing'
import { imageOnLine, inlineImages, mapImages } from './images'

test('points the images of a text at their copies, and leaves out those not ready', () => {
  const text = '<img src="assets/icon.png" width="40"> ![b](https://x.y/b.svg) ![c](c.png) `![code](x.png)`'
  const copies: Record<string, string> = { 'Docs/assets/icon.png': 'cache/1.png', 'https://x.y/b.svg': 'cache/2.svg' }
  assert.equal(
    mapImages(text, 'Docs/README.md', (image) => copies[image.target || image.src] ?? null),
    '<img src="cache/1.png" width="40"> ![b](cache/2.svg)  `![code](x.png)`'
  )
})

test('reads an image caption, but not a width, as its alt text', () => {
  assert.deepEqual(imageOnLine('![[a/pic.webp|Our logo]]', 'x.md'), { target: 'a/pic.webp', alt: 'Our logo' })
  assert.equal(imageOnLine('![[notes.pdf]]', 'x.md'), null)
})

test('leaves the images of a code line as written, and finds none there', () => {
  const text = 'Text.\n\n    ![a](a.png)\n\n![b](b.png)'
  const code = [false, false, true, false, false]
  assert.equal(mapImages(text, 'Note.md', () => 'cache/1.png', undefined, code), 'Text.\n\n    ![a](a.png)\n\n![b](cache/1.png)')
  assert.deepEqual(inlineImages(text, 'Note.md', code).map((image) => image.src), ['b.png'])
})

test('an image address holds parentheses that pair, and an escaped bang is no image', () => {
  assert.equal(mapImages('![a](p_(1).png) \\![b](q.png) ![c](r.png)', 'Note.md', () => 'cache/1.png'), '![a](cache/1.png) \\![b](q.png) ![c](cache/1.png)')
})
