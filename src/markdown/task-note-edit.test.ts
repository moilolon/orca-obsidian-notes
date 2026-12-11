import { assert, test } from 'orca/testing'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { frontMatterBlock } from './front-matter'
import { COMPLETABLE_STATUSES, editTaskNote, onlyLineFeeds, taskNotePressable, taskNoteRefusal } from './task-note-edit'

const MOMENT = '2026-12-10T22:50:49.756+01:00'
const DAY = '2026-12-10'

/** A front matter block of the lines given, with the task tag and a final line end. */
function block(...lines: string[]): string {
  return ['---', 'tags:', '  - task', ...lines, '---', ''].join('\n')
}

function edit(front: string, done: boolean): string {
  const result = editTaskNote(front, done, MOMENT, DAY)
  assert.ok('block' in result, JSON.stringify(result))
  return result.block
}

test('completing changes status, dateModified and adds completedDate as the last line', () => {
  const front = block('status: open', 'dateModified: 2026-12-01T09:00:00.000+01:00', 'due: 2026-12-15')
  assert.equal(edit(front, true), block('status: done', `dateModified: ${MOMENT}`, 'due: 2026-12-15', `completedDate: ${DAY}`))
})

test('a note with no dateModified gets none, and a closing fence without a line end is kept as it is', () => {
  const front = block('status: open')
  assert.equal(edit(front, true), block('status: done', `completedDate: ${DAY}`))
  assert.equal(edit(front.slice(0, -1), true), block('status: done', `completedDate: ${DAY}`).slice(0, -1))
  // The spaces after the closing fence stay.
  assert.equal(edit(`${front.slice(0, -1)}  \n`, true), `${block('status: done', `completedDate: ${DAY}`).slice(0, -1)}  \n`)
})

test('undoing writes status open, deletes completedDate where there is one and moves dateModified', () => {
  assert.equal(edit(block('status: done', 'dateModified: 2026-12-01T09:00:00.000+01:00', 'due: 2026-12-15', 'completedDate: 2026-12-09'), false), block('status: open', `dateModified: ${MOMENT}`, 'due: 2026-12-15'))
  assert.equal(edit(block('status: done', 'completedDate: 2026-12-09', 'place: shed'), false), block('status: open', 'place: shed'))
  assert.equal(edit(block('status: done'), false), block('status: open'))
})

test('every status of the eight completes, and no other does', () => {
  for (const status of COMPLETABLE_STATUSES) assert.equal(taskNotePressable(block(`status: ${status}`)), 'complete', status)
  assert.equal(COMPLETABLE_STATUSES.length, 8)
  for (const status of ['cancelled', 'Open', 'finished']) assert.equal(taskNotePressable(block(`status: ${status}`)), null, status)
  assert.equal(taskNotePressable(block('status: done')), 'undo')
  assert.equal(taskNotePressable(block('status: done', 'completedDate: 2026-12-09')), 'undo')
})

test('refuses each shape the contract lists, with its own code', () => {
  const refusal = (front: string | null, done = true): string | null => taskNoteRefusal(front, done)
  assert.equal(refusal(null), 'tasknote_front_matter')
  assert.equal(refusal('---\ntags: [task]\nstatus: open\n'), 'tasknote_front_matter')
  assert.equal(refusal(block('status: open', 'recurrence: FREQ=DAILY')), 'tasknote_recurs')
  assert.equal(refusal(block('status: open', 'recurrence:')), 'tasknote_recurs')
  assert.equal(refusal('---\ntags: [note]\nstatus: open\n---\n'), 'tasknote_not_task')
  assert.equal(refusal('﻿' + block('status: open')), 'tasknote_line_ends')
  assert.equal(refusal(block('status: open').replace(/\n/g, '\r\n')), 'tasknote_line_ends')
  assert.equal(refusal(block('status: open', 'note: a\rb')), 'tasknote_line_ends')
  for (const key of ['status: open', 'dateModified: 2026-12-01T09:00:00.000+01:00', 'completedDate: 2026-12-01']) {
    const name = key.split(':')[0]
    assert.equal(refusal(block('status: open', key, key.replace(/: .*/, ': other'))), 'tasknote_key_shape', `${name} twice`)
  }
  const odd = ['"open"', "'open'", '[open]', '{a: b}', '|', '>', 'open # now', 'open: yes', 'open:', '&a open', '*a', '!tag open']
  for (const value of odd) assert.equal(refusal(block(`status: ${value}`)), 'tasknote_key_shape', `status: ${value}`)
  assert.equal(refusal(block('status:')), 'tasknote_key_shape', 'no value')
  assert.equal(refusal(block('status:\topen')), 'tasknote_key_shape', 'a tab for the space')
  assert.equal(refusal(block('status:', '  - open')), 'tasknote_key_shape', 'a list')
  assert.equal(refusal(block('status: open', '  more of it')), 'tasknote_key_shape', 'a line that continues it')
  assert.equal(refusal(block('status: open', '', '  more of it')), 'tasknote_key_shape', 'continued after a blank line')
  assert.equal(refusal(block('status: open', 'dateModified: "2026-12-01"')), 'tasknote_key_shape')
  assert.equal(refusal(block('status: open', 'dateModified: 2026-12-01T09:00:00.000+01:00 # edited')), 'tasknote_key_shape')
  assert.equal(refusal(block('status: open', 'dateModified:')), 'tasknote_key_shape')
  assert.equal(refusal(block('status: open', 'completedDate: "2026-12-01"'), false), 'tasknote_key_shape')
  assert.equal(refusal(block('status: done', 'completedDate:', '  - 2026-12-01'), false), 'tasknote_key_shape')
  assert.equal(refusal(block('priority: high')), 'tasknote_status', 'no status')
  assert.equal(refusal(block('status: cancelled')), 'tasknote_status')
  assert.equal(refusal(block('status: done')), 'tasknote_status', 'completing a done note')
  assert.equal(refusal(block('status: open'), false), 'tasknote_status', 'undoing an open one')
  assert.equal(refusal(block('status: open', 'completedDate: 2026-12-01')), 'tasknote_completed_there')
  assert.equal(refusal(block('status: open')), null)
})

test('a top-level line that is not a plain key, a list item, a comment or indented refuses the note', () => {
  const key = (...lines: string[]): string | null => taskNoteRefusal(block('status: open', ...lines), true)
  assert.equal(key('completedDate : 2026-12-01'), 'tasknote_key_shape')
  assert.equal(key('"completedDate": 2026-12-01'), 'tasknote_key_shape')
  assert.equal(key("'completedDate': 2026-12-01"), 'tasknote_key_shape')
  assert.equal(key('? completedDate', ': 2026-12-01'), 'tasknote_key_shape')
  assert.equal(key('dateModified : 2026-12-01T09:00:00.000+01:00'), 'tasknote_key_shape')
  assert.equal(key('"status": cancelled'), 'tasknote_key_shape')
  assert.equal(key('{a: b}'), 'tasknote_key_shape')
  assert.equal(key('[a]'), 'tasknote_key_shape')
  assert.equal(key('& anchor'), 'tasknote_key_shape')
  assert.equal(key('...'), 'tasknote_key_shape')
  assert.equal(key('completeddate: 2026-12-01'), 'tasknote_key_shape', 'a name in another case')
  assert.equal(key('COMPLETEDDATE: 2026-12-01'), 'tasknote_key_shape')
  assert.equal(key('"recurrence": FREQ=DAILY'), 'tasknote_recurs')
  assert.equal(key("'recurrence' : FREQ=DAILY"), 'tasknote_recurs')
  assert.equal(key('recurrence : FREQ=DAILY'), 'tasknote_recurs')
  assert.equal(key('? recurrence', ': FREQ=DAILY'), 'tasknote_recurs')
  // What stays allowed: plain keys, list items, comments, blank and indented lines.
  assert.equal(key('my_key: value', '# a comment', '', 'list:', '- a', '-', '  - b', 'kebab-key: 1'), null)
})

/** The refusal of a note whose status is open, with the lines given after it. */
const after = (...lines: string[]): string | null => taskNoteRefusal(block('status: open', ...lines), true)

test('the second review: a value that opens a quote or a flow collection and goes on to the next line refuses the note', () => {
  // Each "before" is YAML (js-yaml reads the second line as part of the value); writing it would break it.
  const done = (...lines: string[]): string | null => taskNoteRefusal(block('status: done', ...lines), false)
  assert.equal(after('list: [a,', 'dateModified: x]'), 'tasknote_key_shape', 'Q1')
  assert.equal(after('m: {a: 1,', 'dateModified: x}'), 'tasknote_key_shape', 'Q2')
  assert.equal(after("title: 'it", "dateModified: x'"), 'tasknote_key_shape', 'Q3')
  assert.equal(done('title: "a', 'completedDate: x"'), 'tasknote_key_shape', 'Q4')
  assert.equal(done('list: [a,', 'completedDate: x]'), 'tasknote_key_shape', 'Q5')
  assert.equal(after('title: "a', 'recurrence: x"'), 'tasknote_recurs', 'Q6')
  // The second review's optional point: a key with an invisible or look-alike character.
  assert.equal(after('﻿completedDate: x'), 'tasknote_key_shape', 'N3, a byte-order mark')
  assert.equal(after('completedDate​: x'), 'tasknote_key_shape', 'N4, a zero-width space')
  assert.equal(after('сompletedDate: x'), 'tasknote_key_shape', 'N5, a Cyrillic letter')
  assert.equal(after('﻿recurrence: FREQ=DAILY'), 'tasknote_key_shape', 'N13')
})

test('a quoted value refuses the note unless it closes on its line, with spaces or a comment after', () => {
  for (const value of ['"a', "'a", '"a \\"', "'it''", '"a\\', '"a \\q"', '"a" b', '"a"# c', "'a'b", '"a": b'])
    assert.equal(after(`title: ${value}`), 'tasknote_key_shape', value)
  for (const value of ['"a"', '"a \\" b"', '"\\u00e9\\x41\\t"', "'it''s'", '"a # not a comment"', '"a" # a comment', '"keep this line: it is not a task field"'])
    assert.equal(after(`title: ${value}`), null, value)
})

test('a flow collection refuses the note unless it closes on its line, with nothing in it the reader does not follow', () => {
  for (const value of ['[a,', '{a: 1,', '[[a]', '[a]]', '[a}', '[a, # c', '[a] b', '[a]: b', "[it's]", '[a, b"c"]', '[&x a]', '[*x]', '[!t a]', '[? a]', '[a, "b]'])
    assert.equal(after(`list: ${value}`), 'tasknote_key_shape', value)
  for (const value of ['[]', '[a, "b", {c: d}]', `["a]", 'b}']`, '[[Garden shed]]', '{a: [b, {c: d}]}', '[http://x.y/z]', '[a] # c'])
    assert.equal(after(`list: ${value}`), null, value)
})

test('a block scalar is read to its end, and refuses the note in any form but the plain one', () => {
  assert.equal(after('notes: |', '  status: nested', '', '  "a [b', 'more: x'), null)
  assert.equal(after('notes: |+', '  a', '', 'more: x'), null)
  assert.equal(after('notes: >-', '  a', '    deeper', '- not this'), 'tasknote_key_shape', 'an item after a block scalar')
  for (const header of ['|2', '>1-', '| # c', '|-+'])
    assert.equal(after(`notes: ${header}`, '  text'), 'tasknote_key_shape', header)
  assert.equal(after('notes: |', '    deep', '  less deep'), 'tasknote_key_shape', 'text less deep than its first line')
  assert.equal(after('notes: |', '     ', '  text'), 'tasknote_key_shape', 'a blank line before it deeper than its text')
  assert.equal(after('notes: |', '# a comment', '  text'), 'tasknote_key_shape', 'a deeper line after it ended at a comment')
  assert.equal(after('notes: |', '  text', '# a comment', '  more'), 'tasknote_key_shape')
})

test('a plain value that goes on to another line, or holds what makes it something else, refuses the note', () => {
  assert.equal(after('title: one', '  two'), 'tasknote_key_shape', 'continued deeper')
  assert.equal(after('title: one', '', '  two'), 'tasknote_key_shape', 'after a blank line')
  assert.equal(after('title: one', '  # a comment', '  two'), 'tasknote_key_shape', 'after a comment')
  assert.equal(after('title: one', 'two'), 'tasknote_key_shape', 'a line at column 0 that is no key')
  assert.equal(after('title: one', '  sub: x'), 'tasknote_key_shape', 'a key under a key with a value')
  assert.equal(after('projects:', '  - one', '    two'), 'tasknote_key_shape', 'an item continued')
  for (const value of ['a: b', 'a:', '- a', '-', '? a', ': a', '?a', ':a', ',a', '%a', '@a', '`a', '&x a', '*x', '!t a', '!!str a', '|x', '>x'])
    assert.equal(after(`title: ${value}`), 'tasknote_key_shape', value)
  for (const value of ['one two', 'a:b', 'http://x.y/z', '2026-12-10T08:30', '-5', 'a#b', 'a # a comment', "it's", 'a "b"', 'a [b] {c}'])
    assert.equal(after(`title: ${value}`), null, value)
  assert.equal(after('title: one', '  # an indented comment', 'more: x'), null)
})

test('anchors, aliases, tags, merge and complex keys, markers and directives refuse the note', () => {
  for (const lines of [['base: &b x'], ['copy: *b'], ['typed: !!str 5'], ['<<: *b'], ['? key', ': value'], [': value'], ['...'], ['--- x'], ['%YAML 1.2'], ['list:', '- &a x']])
    assert.equal(after(...lines), 'tasknote_key_shape', lines.join(' / '))
})

test('a key of Unicode letters, digits, marks, underscore, hyphen and single inner spaces is taken', () => {
  for (const name of ['título', 'mi clave', 'fecha límite', 'año', 'niño_2', '名前', '締め切り 日', 'статус', 'Ελληνικά', 'ステータス', 'ID番号', 'término', 'x²', 'a-b c_d'])
    assert.equal(after(`${name}: x`), null, JSON.stringify(name))
  assert.equal(after('notes_for_me: x', 'kebab-key: x', 'k2: x', '_k: x', '2026: x'), null)
  assert.equal(after('título:', '  - a', 'mi clave: b'), null, 'with lines of its own')
  // Two names YAML tells apart are taken, even when they differ only by how the accent is written.
  assert.equal(after('título: a', 'título: b'), null)
})

test('a key with a space before the colon or twice, a sign of YAML, an invisible or a non-ASCII space refuses the note', () => {
  const names = ['título ', 'mi  clave', ' k', 'k ', 'a.b', '$k', '"k"', "'k'", '-k', '́k', 'a #b', 'a,b', 'a[b]', 'a{b}', 'a&b', 'a*b', 'a!b', 'a|b', 'a>b', 'a%b', 'a@b', 'a`b', 'a?b',
    'k ', ' k', 'mi clave', 'mi　clave', 'mi clave', 'k‍', 'k​', 'k⁠', 'k­', 'k͏', 'k️', 'kㅤ', 'ㅤ', 'k‮', 'k']
  for (const name of names) assert.equal(after(`${name}: x`), 'tasknote_key_shape', JSON.stringify(name))
})

test('a top-level key that could pass for one of the four names without being it refuses the note', () => {
  const names = [
    // The case.
    'Status', 'STATUS', 'datemodified', 'CompletedDate',
    // Compatibility forms and accents.
    'ｓｔａｔｕｓ', '\u{1d42c}\u{1d42d}\u{1d41a}\u{1d42d}\u{1d42e}\u{1d42c}', 'ſtatus', 'completedDaté', 'státus', 'dateMödified',
    // Letters of another script in place of ASCII ones.
    'stаtus', 'ѕtatus', 'сompletedDate', 'dateΜodified', 'recurrеnce', 'statuꜱ',
    // The fourth review: a letter of another script with compatibility letters for the rest.
    '\u0455\u{1d5cd}\u{1d5ba}\u{1d5cd}\u{1d5ce}\u{1d5cc}', '\u0441\u{1d5c8}\u{1d5c6}\u{1d5c9}\u{1d5c5}\u{1d5be}\u{1d5cd}\u{1d5be}\u{1d5bd}\u{1d5a3}\u{1d5ba}\u{1d5cd}\u{1d5be}', '\u0455\uff54\uff41\uff54\uff55\uff53'
  ]
  for (const name of names) assert.equal(after(`${name}: x`), 'tasknote_key_shape', JSON.stringify(name))
  // `recurrence` in another case is taken for one, and the note for one that recurs.
  assert.equal(after('Recurrence: FREQ=DAILY'), 'tasknote_recurs')
  // Nested, the same names are another property's: nothing is written there.
  assert.equal(after('meta:', '  státus: x', '  Status: y'), null)
  // A name of another script that keeps none of the ASCII letters is its own, and so is a longer one.
  assert.equal(after('статус: x', 'statuses: x', 'my status: x', 'státuses: x'), null)
})

test('the structure around the lines: items, the first line, a key twice', () => {
  assert.equal(after('title: x', '- item'), 'tasknote_key_shape', 'an item after a key with a value')
  assert.equal(after('meta:', '  a: b', '- item'), 'tasknote_key_shape', 'an item after a key whose lines are a mapping')
  assert.equal(after('list:', '- a', '-', '  - nested', '- b: c', '  d: e', '- # a comment'), null, 'items at column 0 under a key with no value')
  // To YAML this is one item, "a - b": a plain value goes on to a deeper line.
  assert.equal(after('list:', '- a', '  - b'), 'tasknote_key_shape')
  assert.equal(after('list: # a comment', '  - a'), null)
  assert.equal(taskNoteRefusal('---\n  x: 1\ntags: [task]\nstatus: open\n---\n', true), 'tasknote_key_shape', 'an indented first line')
  assert.equal(after('place: shed', 'place: shed'), 'tasknote_key_shape', 'another key there twice')
  assert.equal(after('a:', '  k: 1', 'b:', '  k: 1'), null, 'the same name under two keys')
})

test('a tab, a control character or a line end of another kind anywhere in the block refuses the note', () => {
  assert.equal(after('title: a\tb'), 'tasknote_key_shape', 'a tab in a value')
  assert.equal(after('meta:', '\tk: x'), 'tasknote_key_shape', 'a tab that indents')
  assert.equal(after('notes: |', '  a\tb'), 'tasknote_key_shape', 'a tab in the text of a block scalar')
  for (const char of ['\u0000', '\u0007', '\u001b', '\u007f', '\u009b', '﻿'])
    assert.equal(after(`title: a${char}b`), 'tasknote_key_shape', JSON.stringify(char))
  for (const char of ['\u0085', ' ', ' '])
    assert.equal(after(`title: a${char}completedDate: x`), 'tasknote_line_ends', JSON.stringify(char))
})

test('the golden notes and the invented vault’s task notes are pressable, and those that recur are not', () => {
  const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
  const note = (folder: string, name: string): string | null => frontMatterBlock(read(`../worker/fixtures/task-notes/${folder}/${name}.md`))
  for (const name of ['A Paint the door', 'F Sharpen the shears']) {
    assert.equal(taskNotePressable(note('before', name)), 'complete', name)
    assert.equal(taskNotePressable(note('after', name)), 'undo', name)
  }
  assert.equal(taskNotePressable(note('before', 'B Order two hinges')), 'complete')
  assert.equal(taskNotePressable(note('after', 'B Order two hinges')), 'complete')
  for (const name of ['C Water the beds', 'D Empty the water butt', 'E Check the traps']) assert.equal(taskNoteRefusal(note('before', name), true), 'tasknote_recurs', name)
  for (const name of ['Paint the door', 'Fence repair']) assert.equal(taskNotePressable(frontMatterBlock(read(`../panel/fixtures/vault/Projects/${name}.md`))), 'complete', name)
  // TaskForge's `id` line, and a note it completed.
  assert.equal(taskNotePressable(block('id: 20261210-k3x9', 'status: done', 'completedDate: 2026-12-10')), 'undo')
})

test('a line end that is not a line feed anywhere in the note refuses it, as the panel is told', () => {
  const front = block('status: open')
  assert.equal(taskNotePressable(front), 'complete')
  assert.equal(taskNotePressable(front, onlyLineFeeds('x\r\n')), null)
  assert.equal(taskNoteRefusal(front, true, onlyLineFeeds(`${front}body\r\nmore\r\n`)), 'tasknote_line_ends')
  assert.equal(taskNoteRefusal(front, true, onlyLineFeeds(`${front}body\nmore\n`)), null)
  assert.deepEqual(editTaskNote(front, true, MOMENT, DAY, false), { refusal: 'tasknote_line_ends' })
})

test('a key nested under another is neither counted nor written', () => {
  const front = block('notes: |', '  status: nested', '  completedDate: nested', 'meta:', '  dateModified: nested', 'status: open')
  assert.equal(edit(front, true), block('notes: |', '  status: nested', '  completedDate: nested', 'meta:', '  dateModified: nested', 'status: done', `completedDate: ${DAY}`))
  // Only a nested one: the note has no status of its own.
  assert.equal(taskNoteRefusal(block('meta:', '  status: open'), true), 'tasknote_status')
})

test('a refused note is not edited, and a moment or a day of another form is a programming error', () => {
  assert.deepEqual(editTaskNote(block('status: cancelled'), true, MOMENT, DAY), { refusal: 'tasknote_status' })
  assert.throws(() => editTaskNote(block('status: open'), true, '2026-12-10 22:50', DAY), (error: unknown) => error instanceof RangeError)
  assert.throws(() => editTaskNote(block('status: open'), true, MOMENT, '2026-12-10\nx: y'), (error: unknown) => error instanceof RangeError)
})

test('edits the golden notes the way TaskNotes left them', () => {
  const read = (folder: string, name: string): string => readFileSync(fileURLToPath(new URL(`../worker/fixtures/task-notes/${folder}/${name}.md`, import.meta.url)), 'utf8')
  const moment = '2026-12-10T22:50:49.756+01:00'
  const front = frontMatterBlock(read('before', 'A Paint the door')) as string
  const result = editTaskNote(front, true, moment, DAY)
  assert.ok('block' in result)
  assert.equal(result.block, frontMatterBlock(read('after', 'A Paint the door')))
})

test('reads no clock and no time zone', () => {
  const source = readFileSync(fileURLToPath(new URL('./task-note-edit.ts', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  assert.ok(!/\bDate\b|\bIntl\b|\bperformance\b|getTimezoneOffset|process\.env|\bTZ\b/.test(source), 'it names the clock or the zone')
})
