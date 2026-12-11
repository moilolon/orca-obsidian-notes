import { assert, test } from 'orca/testing'
import { fenceAfter, stripComments } from './code'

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

test('a fence closes only with its own marker', () => {
  assert.equal(fenceAfter('```', null), '```')
  assert.equal(fenceAfter('~~~', '```'), '```')
  assert.equal(fenceAfter('````', '```'), null)
  assert.equal(fenceAfter('```js', '```'), '```')
})
