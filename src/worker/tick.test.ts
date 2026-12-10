// Writes only in a temporary folder the test makes and removes: every note here is invented.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { noteSegments } from '../markdown/segments'
import { MAX_NOTE_BYTES } from './notes'
import { seams, tickedLine, tickNote } from './tick'
import * as main from './worker'

const DAY = '2026-03-10'

/** A temporary folder for one test, removed after it. */
async function inFolder(run: (folder: string) => Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), 'tick-'))
  try {
    await run(folder)
  } finally {
    seams.afterRead = undefined
    rmSync(folder, { recursive: true, force: true })
  }
}

function bytesOf(file: string): Buffer {
  return readFileSync(file)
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

test('writes ✅ and the day after the last field, or the text, and before a block id', () => {
  const ticked = (line: string): string => tickedLine(line, true, DAY)
  assert.equal(ticked('- [ ] Pay 📅 2026-03-04'), `- [x] Pay 📅 2026-03-04 ✅ ${DAY}`)
  assert.equal(ticked('- [ ] Pay 🔼 🔁 every week ⏳ 2026-03-01 📅 2026-03-04'), `- [x] Pay 🔼 🔁 every week ⏳ 2026-03-01 📅 2026-03-04 ✅ ${DAY}`)
  assert.equal(ticked('- [ ] Plain'), `- [x] Plain ✅ ${DAY}`)
  assert.equal(ticked('\t* [ ] Nested'), `\t* [x] Nested ✅ ${DAY}`)
  assert.equal(ticked('- [ ] Pay #home'), `- [x] Pay #home ✅ ${DAY}`)
  assert.equal(ticked('- [ ] Pay 📅 2026-03-04 #home #week'), `- [x] Pay 📅 2026-03-04 ✅ ${DAY} #home #week`)
  assert.equal(ticked('- [ ] Pay 📅 2026-03-04 ^abc-1'), `- [x] Pay 📅 2026-03-04 ✅ ${DAY} ^abc-1`)
  assert.equal(ticked('- [ ] Pay ^abc'), `- [x] Pay ✅ ${DAY} ^abc`)
  assert.equal(ticked('- [ ] Pay #home ^abc'), `- [x] Pay #home ✅ ${DAY} ^abc`)
  // The spaces that end the line stay where they were.
  assert.equal(ticked('- [ ] Pay   '), `- [x] Pay ✅ ${DAY}   `)
  assert.equal(ticked('- [ ] Pay ^abc  '), `- [x] Pay ✅ ${DAY} ^abc  `)
  // A sign inside the words is not a field: the day goes after the text.
  assert.equal(ticked('- [ ] Say 📅 2026-03-04 is a date'), `- [x] Say 📅 2026-03-04 is a date ✅ ${DAY}`)
  // A line that has its ✅ keeps it, and its day.
  assert.equal(ticked('- [ ] Pay ✅ 2026-01-01'), '- [x] Pay ✅ 2026-01-01')
  assert.equal(ticked('- [ ] Pay ✅️ 2026-01-01 📅 2026-03-04'), '- [x] Pay ✅️ 2026-01-01 📅 2026-03-04')
})

test('removes ✅ and its day on unticking, and the space before it', () => {
  const unticked = (line: string): string => tickedLine(line, false, DAY)
  assert.equal(unticked(`- [x] Pay 📅 2026-03-04 ✅ ${DAY}`), '- [ ] Pay 📅 2026-03-04')
  assert.equal(unticked(`- [X] Plain ✅ ${DAY}`), '- [ ] Plain')
  assert.equal(unticked(`- [x] Pay ✅ ${DAY} ^abc`), '- [ ] Pay ^abc')
  assert.equal(unticked(`- [x] Pay ✅ ${DAY} 📅 2026-03-04`), '- [ ] Pay 📅 2026-03-04')
  assert.equal(unticked(`- [x] Pay 📅 2026-03-04 ✅ ${DAY} #home`), '- [ ] Pay 📅 2026-03-04 #home')
  assert.equal(unticked(`- [x] Pay ✅ ${DAY}   `), '- [ ] Pay   ')
  assert.equal(unticked('- [x] Pay'), '- [ ] Pay')
  // A ✅ that is words, not a field, stays.
  assert.equal(unticked('- [x] Ship ✅ 2026-03-10 soon'), '- [ ] Ship ✅ 2026-03-10 soon')
  // Ticking and unticking come back to the line, with fields or without.
  for (const line of ['- [ ] Plain', '- [ ] Pay 📅 2026-03-04 #home ^abc', '  - [ ] Nested 🔼 ⏳ 2026-03-01']) {
    assert.equal(tickedLine(tickedLine(line, true, DAY), false, DAY), line)
  }
})

test('keeps every byte but the line: LF, CRLF and a byte-order mark', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const cases: [string, Buffer, Buffer][] = []
    for (const eol of ['\n', '\r\n']) {
      for (const bom of ['', '﻿']) {
        const make = (task: string): Buffer => Buffer.from(`${bom}# Title${eol}${eol}- [ ] First${eol}${task}${eol}trailing  ${eol}Última línea sin fin`, 'utf8')
        cases.push([`${JSON.stringify(eol)} ${bom ? 'bom' : 'no bom'}`, make('- [ ] Pay 📅 2026-03-04 ^id1'), make(`- [x] Pay 📅 2026-03-04 ✅ ${DAY} ^id1`)])
      }
    }
    for (const [name, before, after] of cases) {
      writeFileSync(file, before)
      await tickNote(file, 4, '- [ ] Pay 📅 2026-03-04 ^id1', true, DAY)
      assert.deepEqual(bytesOf(file), after, name)
      // And back.
      await tickNote(file, 4, `- [x] Pay 📅 2026-03-04 ✅ ${DAY} ^id1`, false, DAY)
      assert.deepEqual(bytesOf(file), before, name)
    }
    // The last line of a file with no line end, and one ending in spaces.
    writeFileSync(file, '- [ ] One\n- [ ] Last  ')
    await tickNote(file, 2, '- [ ] Last  ', true, DAY)
    assert.equal(readFileSync(file, 'utf8'), `- [ ] One\n- [x] Last ✅ ${DAY}  `)
  })
})

test('finds the line through the front matter and comments the reader leaves out', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const text = '---\ntags:\n  - plan\n---\n# Plan\n%% a note\nover lines %%\nBefore %%gone%% here\n\n- [ ] Not this\n%%\nhidden\n%%\n- [ ] This one %%inline%% 📅 2026-03-04\n```\n- [ ] in code\n```\n- [ ] Last\n'
    writeFileSync(file, text)
    const tasks = noteSegments(text).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))
    assert.deepEqual(tasks.map((task) => [task.line, task.raw]), [
      [10, '- [ ] Not this'],
      [14, '- [ ] This one %%inline%% 📅 2026-03-04'],
      [18, '- [ ] Last']
    ])
    const [, second] = tasks
    await tickNote(file, second.line!, second.raw!, true, DAY)
    assert.equal(readFileSync(file, 'utf8'), text.replace('- [ ] This one %%inline%% 📅 2026-03-04', `- [x] This one %%inline%% 📅 2026-03-04 ✅ ${DAY}`))
  })
})

test('refuses, writing nothing, a line that changed, one that is not there and one that is not a task', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const text = '# T\n- [ ] One\n- [/] Doing\n- [x] Done ✅ 2026-01-01\n- [ ] Again 🔁 every week\n- plain\n'
    writeFileSync(file, text)
    assert.equal(await refused(tickNote(file, 2, '- [ ] Other', true, DAY)), 'task_line_changed')
    assert.equal(await refused(tickNote(file, 3, '- [ ] One', true, DAY)), 'task_line_changed')
    assert.equal(await refused(tickNote(file, 9, '- [ ] One', true, DAY)), 'task_line_missing')
    assert.equal(await refused(tickNote(file, 0, '- [ ] One', true, DAY)), 'task_line_missing')
    assert.equal(await refused(tickNote(file, 1.5, '- [ ] One', true, DAY)), 'task_line_missing')
    assert.equal(await refused(tickNote(file, 6, '- plain', true, DAY)), 'task_not_a_task')
    assert.equal(await refused(tickNote(file, 1, '# T', true, DAY)), 'task_not_a_task')
    assert.equal(await refused(tickNote(file, 3, '- [/] Doing', true, DAY)), 'task_other_mark')
    assert.equal(await refused(tickNote(file, 5, '- [ ] Again 🔁 every week', true, DAY)), 'task_recurs')
    assert.equal(await refused(tickNote(file, 2, '- [ ] One', false, DAY)), 'task_already')
    assert.equal(await refused(tickNote(file, 4, '- [x] Done ✅ 2026-01-01', true, DAY)), 'task_already')
    assert.equal(readFileSync(file, 'utf8'), text)
    // A line number one past the last line end is an empty line: not a task.
    assert.equal(await refused(tickNote(file, 7, '', true, DAY)), 'task_not_a_task')
    assert.equal(readFileSync(file, 'utf8'), text)
  })
})

test('refuses a note that is not UTF-8, one over the limit and one that is gone', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const bad = Buffer.concat([Buffer.from('- [ ] One\n'), Buffer.from([0xff, 0xfe, 0x0a])])
    writeFileSync(file, bad)
    assert.equal(await refused(tickNote(file, 1, '- [ ] One', true, DAY)), 'note_not_utf8')
    assert.deepEqual(bytesOf(file), bad)

    const big = Buffer.alloc(MAX_NOTE_BYTES + 1, 0x61)
    big.write('- [ ] One\n')
    writeFileSync(file, big)
    assert.equal(await refused(tickNote(file, 1, '- [ ] One', true, DAY)), 'note_too_large')
    assert.deepEqual(bytesOf(file), big)

    assert.equal(await refused(tickNote(join(folder, 'Gone.md'), 1, '- [ ] One', true, DAY)), 'note_missing')
  })
})

test('writes nothing when the file changed between the read and the write', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    writeFileSync(file, '- [ ] One\n')
    const other = Buffer.from('- [ ] One\nand a line another program added\n')
    seams.afterRead = () => writeFileSync(file, other)
    assert.equal(await refused(tickNote(file, 1, '- [ ] One', true, DAY)), 'note_changed')
    assert.deepEqual(bytesOf(file), other)
    // The same size with another time counts too.
    seams.afterRead = () => {
      utimesSync(file, new Date(2001, 0, 1), new Date(2001, 0, 1))
    }
    assert.equal(await refused(tickNote(file, 1, '- [ ] One', true, DAY)), 'note_changed')
    assert.deepEqual(bytesOf(file), other)
  })
})

test('puts the bytes back when a write fails once the file is open', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const before = Buffer.from(`# T\r\n- [x] Pay 📅 2026-03-04 ✅ ${DAY} ^id1\r\n- [ ] Next\r\n`)
    writeFileSync(file, before)
    const real = seams.write
    // Half of the bytes go in, then the disk fails: the note would be left cut short.
    seams.write = async (handle, bytes, position) => {
      await real(handle, bytes.subarray(0, Math.floor(bytes.length / 2)), position)
      await handle.truncate(position + 3)
      throw new Error('disk full')
    }
    try {
      assert.equal(await refused(tickNote(file, 2, `- [x] Pay 📅 2026-03-04 ✅ ${DAY} ^id1`, false, DAY)), 'note_write_failed')
    } finally {
      seams.write = real
    }
    assert.deepEqual(bytesOf(file), before)
  })
})

test('leaves a file that cannot be opened to write as it was', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    writeFileSync(file, '- [ ] One\n')
    chmodSync(file, 0o444)
    try {
      let writable = true
      try {
        writeFileSync(file, '- [ ] One\n', { flag: 'r+' })
      } catch {
        writable = false
      }
      if (!writable) assert.equal(await refused(tickNote(file, 1, '- [ ] One', true, DAY)), 'note_cannot_write')
      // (Run as an administrator, the file opens: the refusal cannot be shown, and the test says nothing more.)
    } finally {
      chmodSync(file, 0o644)
    }
    assert.equal(readFileSync(file, 'utf8'), '- [ ] One\n')
  })
})

test('runs ticks one after another: two at once on one note both land, and a refused one holds back none', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const text = '# T\n- [ ] one\nmiddle text that is long enough\n- [ ] two 📅 2026-03-04\ntail\n'
    writeFileSync(file, text)
    // Each tick waits after its read, as a slow disk would: both would read the file before either wrote it.
    seams.afterRead = () => new Promise((done) => setTimeout(done, 30))
    const results = await Promise.allSettled([
      tickNote(file, 2, '- [ ] one', true, DAY),
      tickNote(file, 4, '- [ ] two 📅 2026-03-04', true, DAY),
      tickNote(file, 3, '- [ ] not a task', true, DAY),
      tickNote(file, 1, '# T', true, DAY)
    ])
    assert.deepEqual(results.map((result) => result.status), ['fulfilled', 'fulfilled', 'rejected', 'rejected'])
    assert.equal(readFileSync(file, 'utf8'), `# T\n- [x] one ✅ ${DAY}\nmiddle text that is long enough\n- [x] two 📅 2026-03-04 ✅ ${DAY}\ntail\n`)
    // After a refusal the next one still runs.
    seams.afterRead = undefined
    await tickNote(file, 2, `- [x] one ✅ ${DAY}`, false, DAY)
    assert.match(readFileSync(file, 'utf8'), /^# T\n- \[ \] one\n/)
  })
})

test('refuses a tick that would make the note too large to read again', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const fill = (size: number): Buffer => {
      const bytes = Buffer.alloc(size, 0x61)
      bytes.write('- [ ] a\n')
      bytes[size - 1] = 0x0a
      return bytes
    }
    // At the limit: ticking adds the day and the mark, so it would pass it.
    const atLimit = fill(MAX_NOTE_BYTES)
    writeFileSync(file, atLimit)
    assert.equal(await refused(tickNote(file, 1, '- [ ] a', true, DAY)), 'note_too_large')
    assert.deepEqual(bytesOf(file), atLimit)
    // With room for what it adds, it is written, and the note stays at or under the limit.
    const room = fill(MAX_NOTE_BYTES - 20)
    writeFileSync(file, room)
    await tickNote(file, 1, '- [ ] a', true, DAY)
    const after = bytesOf(file)
    assert.equal(after.length, MAX_NOTE_BYTES - 20 + Buffer.byteLength(` ✅ ${DAY}`))
    assert.equal(after.subarray(0, Buffer.byteLength(`- [x] a ✅ ${DAY}`)).toString(), `- [x] a ✅ ${DAY}`)
    assert.deepEqual(after.subarray(after.length - 5), room.subarray(room.length - 5))
  })
})

test('notes.tick writes through the guard, at the real path of a link, and refuses the rest', async () => {
  await inFolder(async (folder) => {
    const root = join(folder, 'vault')
    mkdirSync(join(root, 'Docs'), { recursive: true })
    const real = join(root, 'Docs', 'Tasks.md')
    const text = '---\ntags: [x]\n---\n# Tasks\n- [ ] One 📅 2026-03-04\n'
    writeFileSync(real, text)
    const outside = join(folder, 'Outside.md')
    writeFileSync(outside, '- [ ] Secret\n')
    let linked = true
    try {
      symlinkSync(real, join(root, 'Alias.md'), 'file')
      symlinkSync(outside, join(root, 'Out.md'), 'file')
    } catch {
      linked = false // Windows without the right to make links: the rest still runs.
    }
    const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [root] } }) })
    try {
      const raw = '- [ ] One 📅 2026-03-04'
      // A vault that is not in the list, and a note outside the vault.
      assert.equal(await refused(worker.request('notes.tick', { vault: folder, path: 'vault/Docs/Tasks.md', line: 5, raw, done: true })), 'not_a_vault')
      assert.equal(await refused(worker.request('notes.tick', { vault: root, path: '../Outside.md', line: 1, raw: '- [ ] Secret', done: true })), 'not_a_note')
      assert.equal(await refused(worker.request('notes.tick', { vault: root, path: 'Docs/Gone.md', line: 1, raw, done: true })), 'note_missing')
      assert.equal(await refused(worker.request('notes.tick', { vault: root, path: 'Docs/Tasks.md', line: 5, raw, done: 'yes' as unknown as boolean })), 'task_already')
      if (linked) {
        assert.equal(await refused(worker.request('notes.tick', { vault: root, path: 'Out.md', line: 1, raw: '- [ ] Secret', done: true })), 'not_a_note')
        assert.equal(readFileSync(outside, 'utf8'), '- [ ] Secret\n')
        assert.deepEqual(await worker.request('notes.tick', { vault: root, path: 'Alias.md', line: 5, raw, done: true }), { done: true })
        assert.equal(lstatSync(join(root, 'Alias.md')).isSymbolicLink(), true)
      } else {
        assert.deepEqual(await worker.request('notes.tick', { vault: root, path: 'Docs/Tasks.md', line: 5, raw, done: true }), { done: true })
      }
      // The local day of the worker, in place, and nothing else of the note.
      const after = readFileSync(real, 'utf8')
      assert.match(after, /^---\ntags: \[x\]\n---\n# Tasks\n- \[x\] One 📅 2026-03-04 ✅ \d{4}-\d{2}-\d{2}\n$/)
      assert.equal(after.replace(/ ✅ \d{4}-\d{2}-\d{2}/, '').replace('[x] One', '[ ] One'), text)
      // The line is no longer the one the panel read.
      assert.equal(await refused(worker.request('notes.tick', { vault: root, path: 'Docs/Tasks.md', line: 5, raw, done: true })), 'task_line_changed')
    } finally {
      await worker.deactivate()
    }
  })
})
