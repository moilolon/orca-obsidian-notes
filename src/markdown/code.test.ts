import { assert, test } from 'orca/testing'
import { codeSpans, fenceAfter, stripComments } from './code'

test('hides Obsidian comments, inline and over several lines, but not inside code', () => {
  assert.equal(stripComments('Keep %%hidden%% this\n%%\nall\nof this\n%%\nAfter\n```\n%% code %%\n```'), 'Keep  this\nAfter\n```\n%% code %%\n```')
})

test('says which line of the text each line kept came from', () => {
  const text = 'Keep %%hidden%% this\n%%\nall\nof this\n%%\nAfter\n```\n%% code %%\n```\nEnd %% a\nb %% tail'
  const origins: number[] = []
  const kept = stripComments(text, origins)
  assert.equal(kept, stripComments(text))
  assert.deepEqual(origins, [0, 5, 6, 7, 8, 9, 10])
  assert.equal(kept.split('\n').length, origins.length)
})

test('leaves no stray CR on the last line kept when a CRLF note ends in a comment', () => {
  assert.equal(stripComments('A\r\nB\r\n%% c %%'), 'A\r\nB')
  assert.equal(stripComments('A\r\nB\r\n%% c %%\r\n'), 'A\r\nB\r\n')
  assert.equal(stripComments('A\r\n%% c %%\r\nB\r\n'), 'A\r\nB\r\n')
})

test('reads a CRLF note as its LF twin, keeping its bytes', () => {
  const lf = 'A\n```\n%% in code %%\n```\nB %% c %%\n%%\nx\n%%\nC'
  const crlf = lf.replace(/\n/g, '\r\n')
  assert.equal(stripComments(crlf), stripComments(lf).replace(/\n/g, '\r\n'))
  const a: number[] = []
  const b: number[] = []
  stripComments(crlf, a)
  stripComments(lf, b)
  assert.deepEqual(a, b)
  assert.equal(stripComments('A\r\n```\r\n%%\r\n```\r\n'), 'A\r\n```\r\n%%\r\n```\r\n')
  assert.equal(stripComments('A\r'), 'A\r')
})

test('a fence closes only with its own marker', () => {
  assert.equal(fenceAfter('```', null), '```')
  assert.equal(fenceAfter('~~~', '```'), '```')
  assert.equal(fenceAfter('````', '```'), null)
  assert.equal(fenceAfter('```js', '```'), '```')
})

test('finds inline code as the pattern of a code span reads it, from each place and from the left', () => {
  // A seeded mix of runs of backticks, text and line ends: the pattern `(`+)[\s\S]*?\1`, sticky at each place and global from the start, is what is matched.
  let seed = 7
  const random = (below: number): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed % below
  }
  const pieces = ['`', '`', '``', '```', 'a', ' ', '\n']
  for (let round = 0; round < 3000; round++) {
    const text = Array.from({ length: random(16) }, () => pieces[random(pieces.length)]).join('')
    const spans = codeSpans(text)
    for (let at = 0; at < text.length; at++) {
      const sticky = /(`+)[\s\S]*?\1/y
      sticky.lastIndex = at
      const match = sticky.exec(text)
      assert.deepEqual(spans.at(at), match ? { from: at, to: at + match[0].length, open: match[1].length } : null, JSON.stringify(text))
    }
    const found: number[][] = []
    for (let span = spans.next(0); span; span = spans.next(span.to)) found.push([span.from, span.to])
    assert.deepEqual(found, [...text.matchAll(/(`+)[\s\S]*?\1/g)].map((match) => [match.index, match.index + match[0].length]), JSON.stringify(text))
  }
  // A run longer than any after it opens with half of itself, or closes at the first later run as long as what opens it.
  assert.deepEqual(codeSpans('a `````` b').next(0), { from: 2, to: 8, open: 3 })
  assert.deepEqual(codeSpans('a ```` b ``` c').next(0), { from: 2, to: 12, open: 3 })
})
