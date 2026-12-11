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
  // What stays allowed: plain keys (with a space inside), list items, comments, blank and indented lines.
  assert.equal(key('my key: value', '# a comment', '', 'list:', '- a', '  - b', 'kebab-key: 1'), null)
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
