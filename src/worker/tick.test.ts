// Writes only in a temporary folder the test makes and removes: every note here is invented.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { allSegments, noteSegments, taskTickable } from '../markdown/segments'
import { MAX_NOTE_BYTES } from './notes'
import { nextOccurrence, seams, tickedLine, tickNote } from './tick'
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

test('ticks a task after a CRLF code block that holds a comment mark, by the line and raw it was read with', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const text = '# T\r\n```\r\n%%\r\n```\r\n- [ ] After\r\n%% end %%'
    writeFileSync(file, text)
    const tasks = noteSegments(text).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))
    assert.deepEqual(tasks.map((task) => [task.line, task.raw]), [[5, '- [ ] After']])
    await tickNote(file, 5, '- [ ] After', true, DAY)
    assert.equal(readFileSync(file, 'utf8'), `# T\r\n\`\`\`\r\n%%\r\n\`\`\`\r\n- [x] After ✅ ${DAY}\r\n%% end %%`)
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

/** The tasks the reader gives a note, those inside folds and blocks included. */
function tasksOf(text: string) {
  return allSegments(noteSegments(text)).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))
}

test('ticks and unticks a task inside a fold and inside a div by the line and raw the reader gives, and changes no other byte', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const lf = '---\ntags: [a]\n---\n# Blocks\n%% a\ncomment %%\n<details>\n<summary>Week</summary>\n\n- [ ] In fold %%x%% 📅 2026-03-04\n\n<details><summary>Inner</summary>\n\n  - [ ] Deeper\n\n</details>\n</details>\n\n<div align="center">\n\n- [ ] In div\n\n</div>\nLast line'
    for (const text of [lf, lf.replace(/\n/g, '\r\n'), `﻿${lf.slice(lf.indexOf('# Blocks'))}`]) {
      const before = Buffer.from(text, 'utf8')
      const tasks = tasksOf(text)
      assert.deepEqual(tasks.map((task) => task.text.split(' 📅')[0]), ['In fold', 'Deeper', 'In div'])
      for (const task of tasks) {
        assert.ok(taskTickable(task), task.text)
        writeFileSync(file, before)
        await tickNote(file, task.line!, task.raw!, true, DAY)
        const lines = text.split('\n')
        const end = lines[task.line! - 1].endsWith('\r') ? '\r' : ''
        lines[task.line! - 1] = tickedLine(task.raw!, true, DAY) + end
        assert.deepEqual(bytesOf(file), Buffer.from(lines.join('\n'), 'utf8'), task.text)
        // Read again, the ticked task is at its line, and unticking it gives the bytes back.
        const ticked = tasksOf(readFileSync(file, 'utf8')).find((item) => item.line === task.line)!
        assert.equal(ticked.status, 'done')
        await tickNote(file, ticked.line!, ticked.raw!, false, DAY)
        assert.deepEqual(bytesOf(file), before, task.text)
      }
    }
  })
})

test('ticking a task that recurs inside a fold writes its next occurrence above it, inside the block, and renumbers a list of the block', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const text = '# Chores\n\n<details>\n<summary>Week</summary>\n\n- [ ] Water 🔁 every week 📅 2026-03-06\n1. [ ] Turn 🔁 every week 📅 2026-03-06\n2. [ ] Rake\n\n</details>\n'
    writeFileSync(file, text)
    const [water] = tasksOf(text)
    assert.deepEqual([water.line, water.raw, taskTickable(water)], [6, '- [ ] Water 🔁 every week 📅 2026-03-06', true])
    await tickNote(file, water.line!, water.raw!, true, DAY)
    assert.equal(nextOccurrence(water.raw!, DAY), '- [ ] Water 🔁 every week 📅 2026-03-13')
    const watered = text.replace(water.raw!, `- [ ] Water 🔁 every week 📅 2026-03-13\n- [x] Water 🔁 every week 📅 2026-03-06 ✅ ${DAY}`)
    assert.equal(readFileSync(file, 'utf8'), watered)
    // Both occurrences are in the fold, each at its own line.
    const [fold] = noteSegments(watered).filter((segment) => segment.kind === 'fold')
    assert.ok(fold && fold.kind === 'fold')
    const turn = tasksOf(watered).find((task) => task.text.startsWith('Turn'))!
    assert.deepEqual([turn.line, turn.renumber, taskTickable(turn)], [8, true, true])
    await tickNote(file, turn.line!, turn.raw!, true, DAY)
    assert.equal(readFileSync(file, 'utf8'), watered.replace(`${turn.raw!}\n2. [ ] Rake`, `1. [ ] Turn 🔁 every week 📅 2026-03-13\n2. [x] Turn 🔁 every week 📅 2026-03-06 ✅ ${DAY}\n3. [ ] Rake`))
  })
})

test('a task on a line cut out of a longer one has no line to press, and the worker refuses its piece, writing nothing', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    for (const text of ['<div>- [ ] Cut</div>\n', '<div>\n\n- [ ] Cut</div>\n', '<details><summary>S</summary>- [ ] Cut\n\n</details>\n']) {
      writeFileSync(file, text)
      const [task] = tasksOf(text)
      assert.deepEqual([task.text, task.line, task.raw, taskTickable(task)], ['Cut', undefined, undefined, false], text)
      const line = text.split('\n').findIndex((item) => item.includes('Cut')) + 1
      assert.equal(await refused(tickNote(file, line, '- [ ] Cut', true, DAY)), 'task_line_changed', text)
      assert.equal(readFileSync(file, 'utf8'), text)
    }
  })
})

test('refuses, writing nothing, a line that changed, one that is not there and one that is not a task', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const text = '# T\n- [ ] One\n- [/] Doing\n- [x] Done ✅ 2026-01-01\n- [ ] Again 🔁 every month on the 2nd Tuesday\n- plain\n'
    writeFileSync(file, text)
    assert.equal(await refused(tickNote(file, 2, '- [ ] Other', true, DAY)), 'task_line_changed')
    assert.equal(await refused(tickNote(file, 3, '- [ ] One', true, DAY)), 'task_line_changed')
    assert.equal(await refused(tickNote(file, 9, '- [ ] One', true, DAY)), 'task_line_missing')
    assert.equal(await refused(tickNote(file, 0, '- [ ] One', true, DAY)), 'task_line_missing')
    assert.equal(await refused(tickNote(file, 1.5, '- [ ] One', true, DAY)), 'task_line_missing')
    assert.equal(await refused(tickNote(file, 6, '- plain', true, DAY)), 'task_not_a_task')
    assert.equal(await refused(tickNote(file, 1, '# T', true, DAY)), 'task_not_a_task')
    assert.equal(await refused(tickNote(file, 3, '- [/] Doing', true, DAY)), 'task_other_mark')
    assert.equal(await refused(tickNote(file, 5, '- [ ] Again 🔁 every month on the 2nd Tuesday', true, DAY)), 'task_recurs')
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

// Phase 5: a task that recurs. The golden lines are what Obsidian's Tasks plugin (8.7.0) wrote to an
// invented note on 2026-12-10, ticking each task top to bottom. Its one numbered task (E10) is a task
// since phase 10, whose golden lines are further down.

const GOLDEN_DAY = '2026-12-10'
const GOLDEN_BEFORE = readFileSync(fileURLToPath(new URL('./fixtures/golden-before.md', import.meta.url)), 'utf8').split('\n')
const GOLDEN_TICKED = readFileSync(fileURLToPath(new URL('./fixtures/golden-ticked.md', import.meta.url)), 'utf8').split('\n')

/** The three tasks the Tasks plugin wrote again in its own form: each line keeps its own, with the plugin's days. */
const OWN_FORM: Record<string, string[]> = {
  B04: ['- [ ] B04 Pick the peas 🔁 every week on Tuesday and Friday 📅 2026-12-22', '- [x] B04 Pick the peas 🔁 every week on Tuesday and Friday 📅 2026-12-18 ✅ 2026-12-10'],
  E06: ['- [ ] E06 Net the brassicas ⏫ 🔁 every week 📅 2026-12-21 #garden', '- [x] E06 Net the brassicas ⏫ 🔁 every week 📅 2026-12-14 ✅ 2026-12-10 #garden'],
  E11: ['- [ ] E11 Clean the stove 🔁 Every Week 📅 2026-12-21', '- [x] E11 Clean the stove 🔁 Every Week 📅 2026-12-14 ✅ 2026-12-10']
}
/** The rules not read: what the Tasks plugin wrote for them is no expected value. */
const NOT_READ = ['G01', 'G03']

/** The line (from 1) and text of a golden task by its id, and the note with `lines` in its place. */
function golden(id: string): { line: number; raw: string; instead: (lines: string[]) => string } {
  const index = GOLDEN_BEFORE.findIndex((text) => text.includes(` ${id} `))
  return { line: index + 1, raw: GOLDEN_BEFORE[index], instead: (lines) => [...GOLDEN_BEFORE.slice(0, index), ...lines, ...GOLDEN_BEFORE.slice(index + 1)].join('\n') }
}

test('golden lines: ticking each task of the note writes what the Tasks plugin wrote, line for line', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Recurring.md')
    let asserted = 0
    let refusedNotRead = 0
    for (const text of GOLDEN_BEFORE) {
      const id = /^[ \t]*(?:[-*+]|\d+[.)]) \[ \] ([A-G]\d\d) /.exec(text)?.[1]
      if (!id || id === 'F01') continue
      const task = golden(id)
      writeFileSync(file, GOLDEN_BEFORE.join('\n'))
      if (NOT_READ.includes(id)) {
        assert.equal(await refused(tickNote(file, task.line, task.raw, true, GOLDEN_DAY)), 'task_recurs', id)
        assert.equal(readFileSync(file, 'utf8'), GOLDEN_BEFORE.join('\n'), id)
        refusedNotRead++
        continue
      }
      // The new line is above, open; the ticked line stays where it was.
      const expected = OWN_FORM[id] ?? GOLDEN_TICKED.filter((other) => other.includes(` ${id} `))
      assert.equal(expected.length, 2, id)
      await tickNote(file, task.line, task.raw, true, GOLDEN_DAY)
      assert.equal(readFileSync(file, 'utf8'), task.instead(expected), id)
      asserted++
    }
    // 41 tasks of the note, but F01 (its own test) and G01 and G03 (rules not read): the rest are expected
    // values, the numbered E10 among them (a single numbered task, followed by a bullet).
    assert.equal(asserted, 38)
    assert.equal(refusedNotRead, 2)
  })
})

test('golden lines: ticked, unticked and ticked again writes a second occurrence, as the Tasks plugin did (F01)', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Recurring.md')
    writeFileSync(file, GOLDEN_BEFORE.join('\n'))
    const task = golden('F01')
    const expected = GOLDEN_TICKED.filter((other) => other.includes(' F01 '))
    assert.equal(expected.length, 3)
    await tickNote(file, task.line, task.raw, true, GOLDEN_DAY)
    // Unticking removes the ✅ and leaves the occurrence written.
    await tickNote(file, task.line + 1, expected[2], false, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), task.instead([expected[0], task.raw]))
    await tickNote(file, task.line + 1, task.raw, true, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), task.instead(expected))
  })
})

test('a rule that waits for the tick follows the day of the tick, as the golden lines of its source do', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const text = '- [ ] D01 🔁 every week when done 📅 2026-12-01\n- [ ] D02 🔁 every 2 days when done 📅 2026-12-01\n- [ ] D04 🔁 every week on Saturday when done 📅 2026-12-01\n'
    const cases: [string, string, string, string][] = [
      // The day of the tick, the line, then its next due day.
      ['2027-03-03', '- [ ] D01 🔁 every week when done 📅 2026-12-01', '- [ ] D01 🔁 every week when done 📅 2027-03-10', '- [x] D01 🔁 every week when done 📅 2026-12-01 ✅ 2027-03-03'],
      ['2027-03-03', '- [ ] D02 🔁 every 2 days when done 📅 2026-12-01', '- [ ] D02 🔁 every 2 days when done 📅 2027-03-05', '- [x] D02 🔁 every 2 days when done 📅 2026-12-01 ✅ 2027-03-03'],
      ['2027-03-03', '- [ ] D04 🔁 every week on Saturday when done 📅 2026-12-01', '- [ ] D04 🔁 every week on Saturday when done 📅 2027-03-06', '- [x] D04 🔁 every week on Saturday when done 📅 2026-12-01 ✅ 2027-03-03']
    ]
    for (const [day, line, next, ticked] of cases) {
      writeFileSync(file, text)
      await tickNote(file, text.split('\n').indexOf(line) + 1, line, true, day)
      assert.equal(readFileSync(file, 'utf8'), text.replace(`${line}\n`, `${next}\n${ticked}\n`), line)
    }
  })
})

test('the new line has the indentation, the list marker and the line end of the old one, and no block id', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const task = '    * [ ] Wash 🔁 every week 📅 2026-12-14 ^trays'
    for (const eol of ['\n', '\r\n']) {
      for (const bom of ['', '﻿']) {
        writeFileSync(file, `${bom}# T${eol}- [ ] Before${eol}${task}${eol}After  ${eol}`)
        await tickNote(file, 3, task, true, GOLDEN_DAY)
        assert.equal(readFileSync(file, 'utf8'), `${bom}# T${eol}- [ ] Before${eol}    * [ ] Wash 🔁 every week 📅 2026-12-21${eol}    * [x] Wash 🔁 every week 📅 2026-12-14 ✅ 2026-12-10 ^trays${eol}After  ${eol}`, JSON.stringify([eol, bom]))
      }
    }
    // Spaces that end the line stay on both lines.
    writeFileSync(file, '- [ ] Wash 🔁 every day 📅 2026-12-14  \nNext')
    await tickNote(file, 1, '- [ ] Wash 🔁 every day 📅 2026-12-14  ', true, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), '- [ ] Wash 🔁 every day 📅 2026-12-15  \n- [x] Wash 🔁 every day 📅 2026-12-14 ✅ 2026-12-10  \nNext')
    // An open task that already had a ✅ day does not copy it.
    writeFileSync(file, '- [ ] Wash 🔁 every day 📅 2026-12-14 ✅ 2026-01-01\n')
    await tickNote(file, 1, '- [ ] Wash 🔁 every day 📅 2026-12-14 ✅ 2026-01-01', true, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), '- [ ] Wash 🔁 every day 📅 2026-12-15\n- [x] Wash 🔁 every day 📅 2026-12-14 ✅ 2026-01-01\n')
  })
})

test('a ticked last line with no line end gets the first line end of the note, or a line feed', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const task = '- [ ] Wash 🔁 every week 📅 2026-12-14'
    writeFileSync(file, `# T\r\n\r\n${task}`)
    await tickNote(file, 3, task, true, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), '# T\r\n\r\n- [ ] Wash 🔁 every week 📅 2026-12-21\r\n- [x] Wash 🔁 every week 📅 2026-12-14 ✅ 2026-12-10')
    writeFileSync(file, task)
    await tickNote(file, 1, task, true, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), '- [ ] Wash 🔁 every week 📅 2026-12-21\n- [x] Wash 🔁 every week 📅 2026-12-14 ✅ 2026-12-10')
    // A line feed first, a carriage return last: the first line end counts.
    writeFileSync(file, `# T\n${task}`)
    await tickNote(file, 2, task, true, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), '# T\n- [ ] Wash 🔁 every week 📅 2026-12-21\n- [x] Wash 🔁 every week 📅 2026-12-14 ✅ 2026-12-10')
  })
})

test('refuses, writing nothing, a rule not read, the fields the Tasks plugin acts on, a quote and a numbered line with a rule not read', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const lines = [
      '- [ ] A 🔁 every month on the 2nd Tuesday 📅 2026-12-14',
      '- [ ] B 🔁 every month on the last Friday 📅 2026-12-14',
      '- [ ] C 🔁 every week on Monday, Wednesday and Friday 📅 2026-12-14',
      '- [ ] D 🔁 every 2 weeks on Monday and Friday 📅 2026-12-14',
      '- [ ] E 🔁 every day when done 📅 2026-12-14',
      '- [ ] F 🔁 every month when done 📅 2026-12-14',
      '- [ ] G 🔁 every 2 months on the last 📅 2026-12-14',
      '- [ ] H 🔁 every month on the 15st 📅 2026-12-14',
      '- [ ] J 🔁 every week 🆔 abc 📅 2026-12-14',
      '- [ ] K 🔁 every week ⛔ abc 📅 2026-12-14',
      '- [ ] L 🔁 every week ➕ 2026-12-01',
      '- [ ] M 🔁 every week ❌ 2026-12-01',
      '- [ ] N 🔁 every week 🏁 delete',
      // A number counts months and years from the base day: one that lands on a day that is not there is refused.
      '- [ ] O 🔁 every 2 months 📅 2026-12-31',
      '- [ ] P 🔁 every 2 years 📅 2028-02-29',
      '- [ ] Q 🔁 every 2 months on the 31st 📅 2026-12-31',
      '- [ ] R 🔁 every month on the last when done',
      '- [ ] S 🔁 every 1 week 📅 2026-12-14',
      '1. [ ] V 🔁 every month on the 2nd Tuesday 📅 2026-12-14',
      '2) [ ] W 🔁 every week 🆔 abc 📅 2026-12-14'
    ]
    const text = `${lines.join('\n')}\n> - [ ] T 🔁 every week 📅 2026-12-14\n`
    writeFileSync(file, text)
    for (const [index, line] of lines.entries()) assert.equal(await refused(tickNote(file, index + 1, line, true, GOLDEN_DAY)), 'task_recurs', line)
    assert.equal(await refused(tickNote(file, lines.length + 1, '> - [ ] T 🔁 every week 📅 2026-12-14', true, GOLDEN_DAY)), 'task_not_a_task')
    assert.equal(readFileSync(file, 'utf8'), text)
  })
})

test('a ticked task that recurs is one write: a failed write puts every byte back, and a note too large is refused', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const task = '- [ ] Wash 🔁 every week 📅 2026-12-14'
    const before = Buffer.from(`# T\r\n${task}\r\nAfter\r\n`)
    writeFileSync(file, before)
    const real = seams.write
    let writes = 0
    seams.write = async (handle, bytes, position) => {
      writes++
      await real(handle, bytes.subarray(0, Math.floor(bytes.length / 2)), position)
      await handle.truncate(position + 3)
      throw new Error('disk full')
    }
    try {
      assert.equal(await refused(tickNote(file, 2, task, true, GOLDEN_DAY)), 'note_write_failed')
    } finally {
      seams.write = real
    }
    assert.equal(writes, 1)
    assert.deepEqual(bytesOf(file), before)
    // A change under the worker between the two looks writes nothing.
    const other = Buffer.from(`# T\r\n${task}\r\nAfter\r\nand a line another program added\r\n`)
    seams.afterRead = () => writeFileSync(file, other)
    assert.equal(await refused(tickNote(file, 2, task, true, GOLDEN_DAY)), 'note_changed')
    assert.deepEqual(bytesOf(file), other)
    seams.afterRead = undefined
    // The new line takes the note past the limit: refused, as phase 4 refuses a tick that does.
    const fill = (size: number): Buffer => {
      const bytes = Buffer.alloc(size, 0x61)
      bytes.write(`${task}\n`)
      bytes[size - 1] = 0x0a
      return bytes
    }
    const big = fill(MAX_NOTE_BYTES - 40)
    writeFileSync(file, big)
    assert.equal(await refused(tickNote(file, 1, task, true, GOLDEN_DAY)), 'note_too_large')
    assert.deepEqual(bytesOf(file), big)
    const room = fill(MAX_NOTE_BYTES - 120)
    writeFileSync(file, room)
    await tickNote(file, 1, task, true, GOLDEN_DAY)
    assert.ok(bytesOf(file).length <= MAX_NOTE_BYTES)
    assert.ok(bytesOf(file).toString('utf8').startsWith('- [ ] Wash 🔁 every week 📅 2026-12-21\n- [x] Wash 🔁 every week 📅 2026-12-14 ✅ 2026-12-10\n'))
  })
})

test('two ticks of tasks that recur, one after another, both land and each reads the file the other wrote', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const one = '- [ ] One 🔁 every day 📅 2026-12-14'
    const two = '- [ ] Two 🔁 every week 📅 2026-12-14'
    writeFileSync(file, `${one}\n${two}\n`)
    seams.afterRead = () => new Promise((done) => setTimeout(done, 30))
    // The second was asked for line 2 of a note that the first makes longer: it is refused, not misplaced.
    const results = await Promise.allSettled([tickNote(file, 1, one, true, GOLDEN_DAY), tickNote(file, 2, two, true, GOLDEN_DAY)])
    assert.deepEqual(results.map((result) => result.status), ['fulfilled', 'rejected'])
    assert.equal(readFileSync(file, 'utf8'), `- [ ] One 🔁 every day 📅 2026-12-15\n- [x] One 🔁 every day 📅 2026-12-14 ✅ ${GOLDEN_DAY}\n${two}\n`)
    seams.afterRead = undefined
    await tickNote(file, 3, two, true, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), `- [ ] One 🔁 every day 📅 2026-12-15\n- [x] One 🔁 every day 📅 2026-12-14 ✅ ${GOLDEN_DAY}\n- [ ] Two 🔁 every week 📅 2026-12-21\n- [x] Two 🔁 every week 📅 2026-12-14 ✅ ${GOLDEN_DAY}\n`)
  })
})

test('refuses, writing nothing, a 🔁 the reader does not take as the rule, several rules, a day twice and a day off the calendar', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const lines = [
      // A 🔁 left in the text: ticked as a plain task, the series would end without a word.
      '- [ ] A 🔁 every week until 2027-01-01 📅 2026-12-14',
      '- [ ] B 🔁 every week until 2027-01-01',
      '- [ ] C 🔁 every 1.5 weeks 📅 2026-12-14',
      '- [ ] D 🔁 every -1 weeks 📅 2026-12-14',
      '- [ ] E 🔁 every week; when done 📅 2026-12-14',
      '- [ ] F 🔁 every week 📅 2026-12-14 [[Other]]',
      '- [ ] G 🔁 every week 📅 2026-12-14 %%c%%',
      '- [ ] H 🔁 every week %%c%% 📅 2026-12-14',
      // Several rules, a day twice.
      '- [ ] I 🔁 every week 🔁 every day 📅 2026-12-14',
      '- [ ] J 🔁 every week 📅 2026-12-01 📅 2026-12-14',
      '- [ ] K 🔁 every week ⏳ 2026-12-01 ⏳ 2026-12-14 📅 2026-12-14',
      // A day that is not real, or out of range: not copied.
      '- [ ] L 🔁 every week 📅 2026-02-30',
      '- [ ] M 🔁 every year 📅 0099-01-01',
      '- [ ] N 🔁 every year 📅 0999-01-01',
      '- [ ] O 🔁 every day 📅 9999-12-31'
    ]
    const text = `${lines.join('\n')}\n`
    writeFileSync(file, text)
    for (const [index, line] of lines.entries()) assert.equal(await refused(tickNote(file, index + 1, line, true, GOLDEN_DAY)), 'task_recurs', line)
    assert.equal(readFileSync(file, 'utf8'), text)
    // Unticking is refused the same way: the answer does not depend on the state wanted, and nothing is written.
    const ticked = '- [x] A 🔁 every week until 2027-01-01 📅 2026-12-14 ✅ 2026-12-10'
    writeFileSync(file, `${ticked}\n`)
    assert.equal(await refused(tickNote(file, 1, ticked, false, GOLDEN_DAY)), 'task_recurs')
    assert.equal(readFileSync(file, 'utf8'), `${ticked}\n`)
  })
})

// Phase 10: numbered tasks. The golden lines are what the Tasks plugin (8.7.0) wrote to an invented note on
// 2026-12-10 with five numbered lists, ticking H02, J01, K03, L02 and M01. Their fixtures are kept byte for byte.

const NUMBERED_BEFORE = readFileSync(fileURLToPath(new URL('./fixtures/golden-numbered-before.md', import.meta.url)), 'utf8')
const NUMBERED_TICKED = readFileSync(fileURLToPath(new URL('./fixtures/golden-numbered-ticked.md', import.meta.url)), 'utf8')

/** The task of a numbered golden note by its id: its line (from 1) and text. */
function numberedTask(text: string, id: string): { line: number; raw: string } {
  const lines = text.split('\n')
  const index = lines.findIndex((line) => /^[ \t]*\d+[.)] \[ \] /.test(line) && line.includes(` ${id} `))
  return { line: index + 1, raw: lines[index] }
}

test('golden lines: ticking a numbered task that recurs writes what the Tasks plugin wrote, the numbers after it included', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Numbered.md')
    const ids = ['H02', 'J01', 'K03', 'L02', 'M01']
    // From the top down, each tick has the lines of the ones above it written already: one line more each.
    writeFileSync(file, NUMBERED_BEFORE)
    for (const [index, id] of ids.entries()) {
      const task = numberedTask(NUMBERED_BEFORE, id)
      await tickNote(file, task.line + index, task.raw, true, GOLDEN_DAY)
    }
    assert.equal(readFileSync(file, 'utf8'), NUMBERED_TICKED)
    // From the bottom up, the lines of the others have not moved: the five ticks make the golden note, byte for byte.
    writeFileSync(file, NUMBERED_BEFORE)
    for (const id of [...ids].reverse()) {
      const task = numberedTask(NUMBERED_BEFORE, id)
      await tickNote(file, task.line, task.raw, true, GOLDEN_DAY)
    }
    assert.equal(readFileSync(file, 'utf8'), NUMBERED_TICKED)
  })
})

test('golden lines: the reader says each of the five tasks can be pressed, and their lists are the ones the worker renumbered', () => {
  const tasks = noteSegments(NUMBERED_BEFORE).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))
  for (const id of ['H02', 'J01', 'K03', 'L02', 'M01']) {
    const task = tasks.find((other) => other.raw?.includes(` ${id} `))!
    assert.equal(task.renumber, true, id)
    assert.equal(taskTickable(task), true, id)
  }
})

test('a numbered task that does not recur ticks and unticks, and no number changes', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const text = '# T\n1. [ ] One\n2. [ ] Two 📅 2026-12-14\n3. Three\n    1) [ ] Deep\n'
    writeFileSync(file, text)
    await tickNote(file, 3, '2. [ ] Two 📅 2026-12-14', true, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), '# T\n1. [ ] One\n2. [x] Two 📅 2026-12-14 ✅ 2026-12-10\n3. Three\n    1) [ ] Deep\n')
    await tickNote(file, 3, '2. [x] Two 📅 2026-12-14 ✅ 2026-12-10', false, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), text)
    await tickNote(file, 5, '    1) [ ] Deep', true, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), '# T\n1. [ ] One\n2. [ ] Two 📅 2026-12-14\n3. Three\n    1) [x] Deep ✅ 2026-12-10\n')
    // Where a recurring one cannot be renumbered, one that does not recur still ticks.
    const odd = '9. [ ] Nine\nstray text\n10. [ ] Ten\n'
    writeFileSync(file, odd)
    await tickNote(file, 1, '9. [ ] Nine', true, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), '9. [x] Nine ✅ 2026-12-10\nstray text\n10. [ ] Ten\n')
  })
})

test('unticking a numbered task that recurs leaves the numbers as they are, wherever it is', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    const text = '4. [ ] Wash 🔁 every week 📅 2026-12-21\n5. [x] Wash 🔁 every week 📅 2026-12-14 ✅ 2026-12-10\nstray\n'
    writeFileSync(file, text)
    await tickNote(file, 2, '5. [x] Wash 🔁 every week 📅 2026-12-14 ✅ 2026-12-10', false, GOLDEN_DAY)
    assert.equal(readFileSync(file, 'utf8'), '4. [ ] Wash 🔁 every week 📅 2026-12-21\n5. [ ] Wash 🔁 every week 📅 2026-12-14\nstray\n')
  })
})

const WASH = (marker: string, indent = ''): string => `${indent}${marker} [ ] Wash 🔁 every week 📅 2026-12-14`
const WASH_NEXT = (marker: string, indent = ''): string => `${indent}${marker} [ ] Wash 🔁 every week 📅 2026-12-21`
const WASH_DONE = (marker: string, indent = ''): string => `${indent}${marker} [x] Wash 🔁 every week 📅 2026-12-14 ✅ 2026-12-10`

test('a numbered task that recurs is renumbered in the shapes the golden lines hold, and in no other: the reader and the worker agree', async () => {
  await inFolder(async (folder) => {
    const file = join(folder, 'Note.md')
    // [name, the lines of the note (the task is the first), the lines that follow the new and the ticked line, or null when the shape is not held].
    const shapes: [string, string[], string[] | null][] = [
      ['alone', [WASH('3.')], []],
      ['a numbered item after it', [WASH('3.'), '4. Plain'], ['5. Plain']],
      ['a run of tasks and items', [WASH('3.'), '4. [ ] B', '5. C', '6. [x] D'], ['5. [ ] B', '6. C', '7. [x] D']],
      ['a blank line ends the run', [WASH('3.'), '4. B', '', 'stray', '9. X'], ['5. B', '', 'stray', '9. X']],
      ['a bullet at its indentation ends the run', [WASH('3.'), '4. B', '- bullet', 'stray'], ['5. B', '- bullet', 'stray']],
      ['a less indented line ends the run', [WASH('3.', '    '), '    4. B', '5. C', 'stray'], ['    5. B', '5. C', 'stray']],
      ['a heading ends the run', [WASH('3.'), '4. B', '', '# Next', '1. Z'], ['5. B', '', '# Next', '1. Z']],
      ['the other delimiter, throughout', [WASH('3)'), '4) B'], ['5) B']],
      ['tabs, as the task has them', [WASH('3.', '\t'), '\t4. B'], ['\t5. B']],
      ['digits that do not grow', [WASH('7.'), '8. B'], ['9. B']],
      ['a line of text at its indentation', [WASH('3.'), 'stray'], null],
      ['a wrapped line, deeper', [WASH('3.'), '   wrapped'], null],
      ['a sub-list, deeper', [WASH('3.'), '    - sub'], null],
      ['a sub-list after an item', [WASH('3.'), '4. B', '    - sub'], null],
      ['a number that is not the next', [WASH('3.'), '5. B'], null],
      ['the same number again', [WASH('3.'), '3. B'], null],
      ['the other delimiter after it', [WASH('3.'), '4) B'], null],
      ['an item that gains a digit', [WASH('8.'), '9. B', '10. C'], null],
      ['the task itself gains a digit', [WASH('9.')], null],
      ['an indentation of other characters', [WASH('3.', '    '), '\t4. B'], null],
      ['an indentation of other width, deeper', [WASH('3.', '  '), '    4. B'], null],
      ['a code fence at its indentation', [WASH('3.'), '```', 'code', '```'], null],
      ['a number with a leading zero', [WASH('03.')], null],
      ['a comment line', [WASH('3.'), '%% note %%', 'x'], null]
    ]
    for (const [name, lines, rest] of shapes) {
      for (const eol of ['\n', '\r\n']) {
        // The last line has its end in one note and none in the other.
        for (const end of [eol, '']) {
          const text = lines.join(eol) + end
          writeFileSync(file, text)
          const raw = lines[0]
          const tasks = noteSegments(text).flatMap((segment) => (segment.kind === 'tasks' ? segment.items : []))
          const task = tasks.find((other) => other.raw === raw)
          assert.ok(task, `${name}: ${JSON.stringify(noteSegments(text))}`)
          assert.equal(task.renumber, rest !== null, name)
          assert.equal(taskTickable(task), rest !== null, name)
          if (rest === null) {
            assert.equal(await refused(tickNote(file, 1, raw, true, GOLDEN_DAY)), 'task_renumber', name)
            assert.equal(readFileSync(file, 'utf8'), text, name)
            continue
          }
          await tickNote(file, 1, raw, true, GOLDEN_DAY)
          const marker = /^([ \t]*)(\d+)([.)])/.exec(raw)!
          const expected = [WASH_NEXT(`${marker[2]}${marker[3]}`, marker[1]), WASH_DONE(`${Number(marker[2]) + 1}${marker[3]}`, marker[1]), ...rest]
          // A note of one line and no line end has none to copy: the new line is above with a line feed.
          const joined = lines.length === 1 && end === '' ? expected.join('\n') : expected.join(eol) + end
          assert.equal(readFileSync(file, 'utf8'), joined, `${name} ${JSON.stringify(eol)} ${JSON.stringify(end)}`)
        }
      }
    }
  })
})
