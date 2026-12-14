// Writes only in a temporary folder the test makes and removes: every note here is invented.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { frontMatterBlock } from '../markdown/front-matter'
import { MAX_NOTE_BYTES } from './notes'
import { completeTaskNote, localMoment } from './task-note-write'
import { seams } from './tick'
import * as main from './worker'

/** The folders of golden notes: S5's invented task notes as they were, and as TaskNotes left them (A, B and F). */
const GOLDEN = fileURLToPath(new URL('./fixtures/task-notes/', import.meta.url))
const golden = (folder: 'before' | 'after', name: string): Buffer => readFileSync(join(GOLDEN, folder, `${name}.md`))

const A = 'A Paint the door'
const B = 'B Order two hinges'
const F = 'F Sharpen the shears'
/** The clock and the zone of the golden files: the evening of 2026-12-10 at +01:00. */
const ZONE = 60
const at = (iso: string): Date => new Date(iso)

/** A temporary folder for one test, removed after it. */
async function inFolder(run: (folder: string) => Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), 'tasknote-'))
  try {
    await run(folder)
  } finally {
    seams.afterRead = undefined
    rmSync(folder, { recursive: true, force: true })
  }
}

/** The error code of a refusal. */
async function refused(work: Promise<unknown>): Promise<string> {
  try {
    await work
  } catch (error) {
    return (error as Error).message
  }
  return 'accepted'
}

/** The front matter block of a file, as the panel would send it. */
const blockOf = (bytes: Buffer): string | null => frontMatterBlock(bytes.toString('utf8'))

/** Writes a note and completes it at a given moment and zone. */
async function complete(file: string, done: boolean, when: string, zone = ZONE): Promise<void> {
  await completeTaskNote(file, blockOf(readFileSync(file)), done, at(when), zone)
}

test('the moment and the day, in the machine’s zone given: UTC, a half hour, behind UTC and across midnight', () => {
  assert.deepEqual(localMoment(at('2026-12-10T21:50:49.756Z'), 60), { moment: '2026-12-10T22:50:49.756+01:00', day: '2026-12-10' })
  assert.deepEqual(localMoment(at('2026-12-10T21:50:49.756Z'), 0), { moment: '2026-12-10T21:50:49.756+00:00', day: '2026-12-10' })
  assert.deepEqual(localMoment(at('2026-12-10T21:50:49.056Z'), 330), { moment: '2026-12-11T03:20:49.056+05:30', day: '2026-12-11' })
  assert.deepEqual(localMoment(at('2026-12-10T01:05:00.000Z'), -300), { moment: '2026-12-09T20:05:00.000-05:00', day: '2026-12-09' })
  // The day is the local one near midnight, not the UTC one: 23:59 at +01:00 and 00:00 the next day.
  assert.equal(localMoment(at('2026-12-10T22:59:59.999Z'), 60).day, '2026-12-10')
  assert.equal(localMoment(at('2026-12-10T23:00:00.000Z'), 60).day, '2026-12-11')
  // Across the change of hour: a day at +02:00 (summer) and the one after it at +01:00 (winter) are told apart.
  assert.equal(localMoment(at('2026-10-24T21:30:00.000Z'), 120).moment, '2026-10-24T23:30:00.000+02:00')
  assert.equal(localMoment(at('2026-10-25T23:30:00.000Z'), 60).moment, '2026-10-26T00:30:00.000+01:00')
  // With no zone given, the machine's.
  const now = new Date()
  assert.equal(localMoment(now).moment.slice(-6), `${now.getTimezoneOffset() <= 0 ? '+' : '-'}${String(Math.floor(Math.abs(now.getTimezoneOffset()) / 60)).padStart(2, '0')}:${String(Math.abs(now.getTimezoneOffset()) % 60).padStart(2, '0')}`)
})

test('golden: A and F completed are the files TaskNotes left, byte for byte', async () => {
  await inFolder(async (folder) => {
    for (const [name, when] of [[A, '2026-12-10T21:50:49.756Z'], [F, '2026-12-10T21:52:18.359Z']]) {
      const file = join(folder, `${name}.md`)
      writeFileSync(file, golden('before', name))
      await complete(file, true, when)
      assert.deepEqual(readFileSync(file), golden('after', name), name)
    }
  })
})

test('golden: B completed and then undone is the file TaskNotes left', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, `${B}.md`)
    writeFileSync(file, golden('before', B))
    await complete(file, true, '2026-12-10T21:50:58.000Z')
    const done = readFileSync(file, 'utf8')
    assert.match(done, /\nstatus: done\n/)
    assert.match(done, /\ndateModified: 2026-12-10T22:50:58\.000\+01:00\n/)
    assert.match(done, /\ncompletedDate: 2026-12-10\n---\n/)
    await complete(file, false, '2026-12-10T21:51:08.177Z')
    assert.deepEqual(readFileSync(file), golden('after', B))
  })
})

test('the undo of A and F, and a note with no dateModified, are what the contract says', async () => {
  await inFolder(async (folder) => {
    for (const name of [A, F]) {
      const file = join(folder, `${name}.md`)
      writeFileSync(file, golden('after', name))
      await complete(file, false, '2026-12-11T08:00:00.000Z')
      const want = golden('before', name).toString('utf8').replace('dateModified: 2026-12-01T09:00:00.000+01:00', 'dateModified: 2026-12-11T09:00:00.000+01:00')
      assert.equal(readFileSync(file, 'utf8'), want, name)
    }
    const bare = join(folder, 'Bare.md')
    writeFileSync(bare, '---\ntags:\n  - task\nstatus: in-progress\n---\nBody\n')
    await complete(bare, true, '2026-12-10T21:50:49.756Z')
    assert.equal(readFileSync(bare, 'utf8'), '---\ntags:\n  - task\nstatus: done\ncompletedDate: 2026-12-10\n---\nBody\n')
    await complete(bare, false, '2026-12-10T21:50:49.756Z')
    assert.equal(readFileSync(bare, 'utf8'), '---\ntags:\n  - task\nstatus: open\n---\nBody\n')
  })
})

test('a note in UTC gets +00:00, and the day is the local one near midnight', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Utc.md')
    writeFileSync(file, '---\ntags: [task]\nstatus: open\ndateModified: 2026-12-01T09:00:00.000+00:00\n---\n')
    await complete(file, true, '2026-12-10T23:59:59.999Z', 0)
    assert.equal(readFileSync(file, 'utf8'), '---\ntags: [task]\nstatus: done\ndateModified: 2026-12-10T23:59:59.999+00:00\ncompletedDate: 2026-12-10\n---\n')
    writeFileSync(file, '---\ntags: [task]\nstatus: open\n---\n')
    await complete(file, true, '2026-12-10T23:30:00.000Z', 60)
    assert.match(readFileSync(file, 'utf8'), /completedDate: 2026-12-11\n/)
  })
})

test('writes only the changed lines: the rest of the file, with its line ends, comes back identical', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Mixed.md')
    // The body has trailing spaces, a fence of its own and no final line end.
    const body = '\n# Body\n- [ ] a task   \n---\nno final line end'
    const front = '---\ntags: [task]\nstatus: ready\nplace: café\n---\n'
    writeFileSync(file, front + body)
    await complete(file, true, '2026-12-10T21:50:49.756Z')
    assert.equal(readFileSync(file, 'utf8'), '---\ntags: [task]\nstatus: done\nplace: café\ncompletedDate: 2026-12-10\n---\n' + body)
  })
})

test('refuses a note with a line end that is not a line feed anywhere, the body too, writing nothing', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Body.md')
    const front = '---\ntags: [task]\nstatus: open\n---\n'
    for (const body of ['# Body\r\nmore\r\n', 'a lone CR\rhere\n']) {
      writeFileSync(file, front + body)
      assert.equal(await refused(completeTaskNote(file, front, true, at('2026-12-10T21:50:49.756Z'), ZONE)), 'tasknote_line_ends', JSON.stringify(body))
      assert.equal(readFileSync(file, 'utf8'), front + body)
    }
  })
})

test('refuses a key written in another YAML form, writing nothing, with the code of what it could be', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Form.md')
    const forms: [string, string[], string][] = [
      ['completedDate with a space before the colon', ['completedDate : 2026-12-01'], 'tasknote_key_shape'],
      ['a quoted completedDate', ['"completedDate": 2026-12-01'], 'tasknote_key_shape'],
      ['a complex completedDate', ['? completedDate', ': 2026-12-01'], 'tasknote_key_shape'],
      ['dateModified with a space before the colon', ['dateModified : 2026-12-01T09:00:00.000+01:00'], 'tasknote_key_shape'],
      ['a quoted status above the plain one', ["'status': cancelled"], 'tasknote_key_shape'],
      ['a quoted recurrence', ['"recurrence": FREQ=DAILY'], 'tasknote_recurs'],
      ['a spaced recurrence', ['recurrence : FREQ=DAILY'], 'tasknote_recurs'],
      ['a complex recurrence', ['? recurrence', ': FREQ=DAILY'], 'tasknote_recurs'],
      ['a name in another case', ['completeddate: 2026-12-01'], 'tasknote_key_shape'],
      ['a flow mapping at the top level', ['{a: b}'], 'tasknote_key_shape']
    ]
    for (const [name, lines, code] of forms) {
      const text = `---\ntags: [task]\nstatus: open\n${lines.join('\n')}\n---\n`
      writeFileSync(file, text)
      assert.equal(await refused(completeTaskNote(file, text, true, at('2026-12-10T21:50:49.756Z'), ZONE)), code, name)
      assert.equal(readFileSync(file, 'utf8'), text, name)
    }
  })
})

test('refuses a front matter line the reader is not sure of, writing nothing: a value that goes on to the next line and the rest', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Lines.md')
    // The second review's reproductions (Q1 to Q5: YAML before, broken by a write) and its look-alike keys, then a form of each kind.
    const forms: [string, string, string[], boolean][] = [
      ['Q1', 'open', ['list: [a,', 'dateModified: x]'], true],
      ['Q2', 'open', ['m: {a: 1,', 'dateModified: x}'], true],
      ['Q3', 'open', ["title: 'it", "dateModified: x'"], true],
      ['Q4', 'done', ['title: "a', 'completedDate: x"'], false],
      ['Q5', 'done', ['list: [a,', 'completedDate: x]'], false],
      ['N3', 'open', ['﻿completedDate: 2026-12-01'], true],
      ['N4', 'open', ['completedDate​: 2026-12-01'], true],
      ['N5', 'open', ['сompletedDate: 2026-12-01'], true],
      ['a plain value continued', 'done', ['title: one', '  completedDate: x'], false],
      ['a block scalar with an indentation indicator', 'open', ['notes: |2', '  dateModified: x'], true],
      ['an alias', 'open', ['copy: *base'], true],
      ['a tab', 'open', ['title: a\tb'], true],
      ['a space before the colon', 'open', ['título : x'], true],
      ['a no-break space in a key', 'open', ['mi\u00a0clave: x'], true],
      ['a look-alike of completedDate', 'open', ['completedDátе: x'], true]
    ]
    for (const [name, status, lines, done] of forms) {
      const text = `---\ntags: [task]\nstatus: ${status}\n${lines.join('\n')}\n---\nBody\n`
      writeFileSync(file, text)
      assert.equal(await refused(completeTaskNote(file, blockOf(Buffer.from(text)), done, at('2026-12-10T21:50:49.756Z'), ZONE)), 'tasknote_key_shape', name)
      assert.equal(readFileSync(file, 'utf8'), text, name)
    }
  })
})

test('a block scalar, a closed flow collection and a quoted value are kept, byte for byte, around the lines written', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Kept.md')
    const kept = ['notes: |', '  status: nested', '', '  "a [b', 'list: [a, "b, c", {d: e}]', "quip: 'it''s: fine'", 'projects:', '- "[[Garden shed]]"']
    writeFileSync(file, `---\ntags: [task]\nstatus: open\n${kept.join('\n')}\n---\nBody\n`)
    await complete(file, true, '2026-12-10T21:50:49.756Z')
    assert.equal(readFileSync(file, 'utf8'), `---\ntags: [task]\nstatus: done\n${kept.join('\n')}\ncompletedDate: 2026-12-10\n---\nBody\n`)
  })
})

test('refuses a note that recurs (S5’s C, D and E) and leaves it unchanged', async () => {
  await inFolder(async (folder) => {
    for (const name of ['C Water the beds', 'D Empty the water butt', 'E Check the traps']) {
      const file = join(folder, `${name}.md`)
      const before = golden('before', name)
      writeFileSync(file, before)
      assert.equal(await refused(complete(file, true, '2026-12-10T21:50:49.756Z')), 'tasknote_recurs', name)
      assert.deepEqual(readFileSync(file), before, name)
    }
  })
})

test('refuses, writing nothing, each shape of the contract with its own code', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const cases: [string, string, boolean, string][] = [
      ['not a task note', '---\ntags: [note]\nstatus: open\n---\n', true, 'tasknote_not_task'],
      ['not a closed block', '---\ntags: [task]\nstatus: open\n', true, 'tasknote_front_matter'],
      ['no front matter', '# Plain\n', true, 'tasknote_front_matter'],
      ['CRLF', '---\r\ntags: [task]\r\nstatus: open\r\n---\r\n', true, 'tasknote_line_ends'],
      ['a byte-order mark', '﻿---\ntags: [task]\nstatus: open\n---\n', true, 'tasknote_line_ends'],
      ['status twice', '---\ntags: [task]\nstatus: open\nstatus: open\n---\n', true, 'tasknote_key_shape'],
      ['dateModified twice', '---\ntags: [task]\nstatus: open\ndateModified: 2026-12-01\ndateModified: 2026-12-02\n---\n', true, 'tasknote_key_shape'],
      ['completedDate twice', '---\ntags: [task]\nstatus: done\ncompletedDate: 2026-12-01\ncompletedDate: 2026-12-02\n---\n', false, 'tasknote_key_shape'],
      ['quoted status', '---\ntags: [task]\nstatus: "open"\n---\n', true, 'tasknote_key_shape'],
      ['a comment after the value', '---\ntags: [task]\nstatus: open # now\n---\n', true, 'tasknote_key_shape'],
      ['a list', '---\ntags: [task]\nstatus:\n  - open\n---\n', true, 'tasknote_key_shape'],
      ['a line that continues it', '---\ntags: [task]\nstatus: open\n  and more\n---\n', true, 'tasknote_key_shape'],
      ['no value', '---\ntags: [task]\nstatus:\n---\n', true, 'tasknote_key_shape'],
      ['cancelled', '---\ntags: [task]\nstatus: cancelled\n---\n', true, 'tasknote_status'],
      ['no status', '---\ntags: [task]\n---\n', true, 'tasknote_status'],
      ['undoing an open note', '---\ntags: [task]\nstatus: open\n---\n', false, 'tasknote_status'],
      ['a completedDate there when completing', '---\ntags: [task]\nstatus: open\ncompletedDate: 2026-12-01\n---\n', true, 'tasknote_completed_there'],
      ['a recurrence key', '---\ntags: [task]\nstatus: open\nrecurrence: FREQ=DAILY\n---\n', true, 'tasknote_recurs']
    ]
    for (const [name, text, done, code] of cases) {
      writeFileSync(file, text)
      assert.equal(await refused(completeTaskNote(file, blockOf(Buffer.from(text)), done, at('2026-12-10T21:50:49.756Z'), ZONE)), code, name)
      assert.equal(readFileSync(file, 'utf8'), text, name)
    }
  })
})

test('refuses when the front matter changed on disk, with nothing written', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const shown = '---\ntags: [task]\nstatus: open\n---\nBody\n'
    writeFileSync(file, '---\ntags: [task]\nstatus: in-progress\n---\nBody\n')
    assert.equal(await refused(completeTaskNote(file, blockOf(Buffer.from(shown)), true, at('2026-12-10T21:50:49.756Z'), ZONE)), 'tasknote_front_changed')
    assert.equal(readFileSync(file, 'utf8'), '---\ntags: [task]\nstatus: in-progress\n---\nBody\n')
    // A change to the body only is not a change to the front matter: it is written, and the body kept.
    writeFileSync(file, '---\ntags: [task]\nstatus: open\n---\nBody that changed\n')
    await completeTaskNote(file, blockOf(Buffer.from(shown)), true, at('2026-12-10T21:50:49.756Z'), ZONE)
    assert.equal(readFileSync(file, 'utf8'), '---\ntags: [task]\nstatus: done\ncompletedDate: 2026-12-10\n---\nBody that changed\n')
  })
})

test('refuses a note that is not UTF-8, one over the limit and one that is gone', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const bad = Buffer.concat([Buffer.from('---\ntags: [task]\nstatus: open\n---\n'), Buffer.from([0xff, 0xfe, 0x0a])])
    writeFileSync(file, bad)
    assert.equal(await refused(completeTaskNote(file, '---\ntags: [task]\nstatus: open\n---\n', true)), 'note_not_utf8')
    assert.deepEqual(readFileSync(file), bad)
    const big = Buffer.alloc(MAX_NOTE_BYTES + 1, 0x61)
    big.write('---\ntags: [task]\nstatus: open\n---\n')
    writeFileSync(file, big)
    assert.equal(await refused(completeTaskNote(file, '---\ntags: [task]\nstatus: open\n---\n', true)), 'note_too_large')
    assert.deepEqual(readFileSync(file), big)
    assert.equal(await refused(completeTaskNote(join(folder, 'Gone.md'), '---\n---\n', true)), 'note_missing')
    // A note the change would make too large to read again is not written.
    const front = '---\ntags: [task]\nstatus: open\n---\n'
    const full = Buffer.alloc(MAX_NOTE_BYTES - 5, 0x61)
    full.write(front)
    writeFileSync(file, full)
    assert.equal(await refused(completeTaskNote(file, front, true)), 'note_too_large')
    assert.deepEqual(readFileSync(file), full)
  })
})

test('writes nothing when the file changed between the read and the write', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const text = '---\ntags: [task]\nstatus: open\n---\nBody\n'
    writeFileSync(file, text)
    const other = Buffer.from(`${text}and a line another program added\n`)
    seams.afterRead = () => writeFileSync(file, other)
    assert.equal(await refused(completeTaskNote(file, blockOf(Buffer.from(text)), true)), 'note_changed')
    assert.deepEqual(readFileSync(file), other)
    seams.afterRead = () => {
      utimesSync(file, new Date(2001, 0, 1), new Date(2001, 0, 1))
    }
    assert.equal(await refused(completeTaskNote(file, blockOf(Buffer.from(text)), true)), 'note_changed')
    assert.deepEqual(readFileSync(file), other)
  })
})

test('puts the bytes back when a write fails once the file is open', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const before = Buffer.from('---\ntags: [task]\nstatus: open\ndateModified: 2026-12-01T09:00:00.000+01:00\n---\nBody\n')
    writeFileSync(file, before)
    const real = seams.write
    seams.write = async (handle, bytes, position) => {
      await real(handle, bytes.subarray(0, Math.floor(bytes.length / 2)), position)
      await handle.truncate(position + 3)
      throw new Error('disk full')
    }
    try {
      assert.equal(await refused(completeTaskNote(file, blockOf(before), true, at('2026-12-10T21:50:49.756Z'), ZONE)), 'note_write_failed')
    } finally {
      seams.write = real
    }
    assert.deepEqual(readFileSync(file), before)
  })
})

test('leaves a file that cannot be opened to write as it was', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const text = '---\ntags: [task]\nstatus: open\n---\n'
    writeFileSync(file, text)
    chmodSync(file, 0o444)
    try {
      let writable = true
      try {
        writeFileSync(file, text, { flag: 'r+' })
      } catch {
        writable = false
      }
      if (!writable) assert.equal(await refused(completeTaskNote(file, text, true)), 'note_cannot_write')
      // (Run as an administrator, the file opens: the refusal cannot be shown, and the test says nothing more.)
    } finally {
      chmodSync(file, 0o644)
    }
    assert.equal(readFileSync(file, 'utf8'), text)
  })
})

test('notes.completeTask writes through the guard, at the real path of a link, and refuses the rest', async () => {
  await inFolder(async (folder) => {
    const root = join(folder, 'vault')
    mkdirSync(join(root, 'Docs'), { recursive: true })
    const real = join(root, 'Docs', 'Task.md')
    const text = '---\ntags: [task]\nstatus: open\n---\n# Task\n'
    const front = '---\ntags: [task]\nstatus: open\n---\n'
    writeFileSync(real, text)
    const outside = join(folder, 'Outside.md')
    writeFileSync(outside, text)
    let linked = true
    try {
      symlinkSync(real, join(root, 'Alias.md'), 'file')
      symlinkSync(outside, join(root, 'Out.md'), 'file')
    } catch {
      linked = false // Windows without the right to make links: the rest still runs.
    }
    const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [root] } }) })
    try {
      const ask = (vault: string, path: string, done: boolean | string = true, frontMatter: string | null = front) => worker.request('notes.completeTask', { vault, path, frontMatter, done: done as boolean })
      assert.equal(await refused(ask(folder, 'vault/Docs/Task.md')), 'not_a_vault')
      assert.equal(await refused(ask(root, '../Outside.md')), 'not_a_note')
      assert.equal(await refused(ask(root, 'Docs/Gone.md')), 'note_missing')
      assert.equal(await refused(ask(root, 'Docs/Task.md', 'yes')), 'tasknote_status')
      assert.equal(await refused(ask(root, 'Docs/Task.md', true, 7 as unknown as string)), 'tasknote_front_changed')
      assert.equal(readFileSync(real, 'utf8'), text)
      if (linked) {
        assert.equal(await refused(ask(root, 'Out.md')), 'not_a_note')
        assert.equal(readFileSync(outside, 'utf8'), text)
        assert.deepEqual(await ask(root, 'Alias.md'), { done: true })
        assert.equal(lstatSync(join(root, 'Alias.md')).isSymbolicLink(), true)
      } else {
        assert.deepEqual(await ask(root, 'Docs/Task.md'), { done: true })
      }
      assert.match(readFileSync(real, 'utf8'), /^---\ntags: \[task\]\nstatus: done\ncompletedDate: \d{4}-\d{2}-\d{2}\n---\n# Task\n$/)
      // The front matter is no longer the one the panel was shown.
      assert.equal(await refused(ask(root, 'Docs/Task.md')), 'tasknote_front_changed')
      // No file was made beside it.
      assert.deepEqual(readdirSync(join(root, 'Docs')), ['Task.md'])
    } finally {
      await worker.deactivate()
    }
  })
})

test('two writes at once, a tick and a completion, run one after another', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    writeFileSync(file, '---\ntags: [task]\nstatus: open\n---\n- [ ] one\n')
    const { tickNote } = await import('./tick')
    seams.afterRead = () => new Promise((done) => setTimeout(done, 30))
    const results = await Promise.allSettled([
      tickNote(file, 5, '- [ ] one', true, '2026-12-10'),
      completeTaskNote(file, '---\ntags: [task]\nstatus: open\n---\n', true, at('2026-12-10T21:50:49.756Z'), ZONE)
    ])
    assert.deepEqual(results.map((result) => result.status), ['fulfilled', 'fulfilled'])
    assert.equal(readFileSync(file, 'utf8'), '---\ntags: [task]\nstatus: done\ncompletedDate: 2026-12-10\n---\n- [x] one ✅ 2026-12-10\n')
  })
})
