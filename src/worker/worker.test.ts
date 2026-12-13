// Runs src/worker/worker.ts's activate(orca) over a mock host and a real temporary vault on disk.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { existsSync, readdirSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import * as main from './worker'
import { cacheIo, inFlightPartials, pruneCache } from './cache'
import { VAULTS_KEY as vaultsKey } from './vault-list'

function makeVault(): string {
  const root = mkdtempSync(join(tmpdir(), 'obsidian-notes-'))
  mkdirSync(join(root, 'Docs'))
  mkdirSync(join(root, '.obsidian'))
  writeFileSync(join(root, 'Docs', 'TODO.md'), '# TODO\nSee [[Release]].\n')
  writeFileSync(join(root, 'Docs', 'Release.md'), '# Release\nTags and builds.\n')
  writeFileSync(join(root, 'Readme.md'), 'Top level note\n')
  writeFileSync(join(root, 'image.png'), 'not a note')
  mkdirSync(join(root, 'assets', 'img'), { recursive: true })
  writeFileSync(join(root, 'assets', 'img', 'pic.png'), 'only images here')
  writeFileSync(join(root, '.obsidian', 'app.md'), 'config, never listed')
  return root
}

test('adds a vault, lists its tree and reads a note', async () => {
  const root = makeVault()
  try {
    const worker = await mountWorker(main, { host: mockHost() })
    assert.deepEqual(await worker.request('vaults.add', { path: root }), { vaults: [root], added: root })
    // Adding it again keeps one entry and answers the stored spelling, also in another case where
    // the file system ignores case (Windows, macOS; on Linux that would be another folder).
    assert.deepEqual(await worker.request('vaults.add', { path: root }), { vaults: [root], added: root })
    if (existsSync(root.toUpperCase())) {
      assert.deepEqual(await worker.request('vaults.add', { path: root.toUpperCase() }), { vaults: [root], added: root })
    }

    const { items, truncated, limit } = await worker.request('notes.tree', { vault: root })
    assert.equal(truncated, false)
    assert.equal(limit, 4000)
    // `assets` holds only images: no note to open, so no folder in the tree.
    assert.deepEqual(items.map((item) => item.key), ['Docs', 'Readme.md'])
    assert.deepEqual(items[0].children?.map((item) => item.label), ['Release', 'TODO'])

    const note = await worker.request('notes.read', { vault: root, path: 'Docs/TODO.md' })
    assert.equal(note.title, 'TODO')
    assert.equal(note.text, '# TODO\nSee [[Release]].\n')

    assert.deepEqual(await worker.request('notes.resolve', { vault: root, targets: ['Release', 'Missing'] }), { paths: ['Docs/Release.md', null] })
    assert.deepEqual(await worker.request('notes.search', { vault: root, query: 'builds' }), {
      results: [{ path: 'Docs/Release.md', name: 'Release', snippet: '# Release Tags and builds.' }],
      truncated: false
    })
    assert.deepEqual(await worker.request('notes.backlinks', { vault: root, path: 'Docs/Release.md' }), {
      results: [{ path: 'Docs/TODO.md', name: 'TODO' }]
    })
    await worker.deactivate()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('refuses a folder that is not an added vault, and a path that climbs out', async () => {
  const root = makeVault()
  try {
    const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [join(root, 'Docs')] } }) })
    // Each refusal carries the code the panel translates (src/panel/i18n.ts WORKER_ERRORS).
    await assert.rejects(() => worker.request('notes.tree', { vault: root }), /not_a_vault/)
    await assert.rejects(() => worker.request('notes.read', { vault: join(root, 'Docs'), path: '../Readme.md' }), /not_a_note/)
    await assert.rejects(() => worker.request('vaults.add', { path: join(root, 'missing') }), /not_a_folder/)
    await worker.deactivate()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('removes a vault from the list only', async () => {
  const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: ['C:\\a', 'C:\\b'] } }) })
  assert.deepEqual(await worker.request('vaults.remove', { path: 'C:\\a' }), { vaults: ['C:\\b'] })
  await worker.deactivate()
})

test('says a note is gone, and refuses a link that leads out of the vault', async () => {
  const root = makeVault()
  const outside = mkdtempSync(join(tmpdir(), 'obsidian-outside-'))
  try {
    writeFileSync(join(outside, 'secret.md'), 'not in the vault')
    let linked = true
    try {
      symlinkSync(join(outside, 'secret.md'), join(root, 'Linked.md'), 'file')
    } catch {
      linked = false // Windows without the right to make links: the rest still runs.
    }
    const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [root] } }) })
    await assert.rejects(() => worker.request('notes.read', { vault: root, path: 'Docs/Gone.md' }), /note_missing/)
    if (linked) {
      await assert.rejects(() => worker.request('notes.read', { vault: root, path: 'Linked.md' }), /not_a_note/)
      const { items } = await worker.request('notes.tree', { vault: root })
      assert.ok(!items.some((item) => item.key === 'Linked.md'))
    }
    await worker.deactivate()
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  }
})

test('tells the panels when a note changes on disk, and lists the new one', async () => {
  const root = makeVault()
  try {
    const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [root] } }) })
    try {
      await worker.request('notes.tree', { vault: root })
      writeFileSync(join(root, 'New.md'), 'Fresh\n')
      const deadline = Date.now() + 5000
      while (!worker.posts.length && Date.now() < deadline) await new Promise((done) => setTimeout(done, 50))
      assert.deepEqual(worker.posts[0], { event: 'notes.changed', payload: { vault: root } })
      const { items } = await worker.request('notes.tree', { vault: root })
      assert.ok(items.some((item) => item.key === 'New.md'))
    } finally {
      await worker.deactivate()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('copies a vault image into the plugin cache, once, and names it for the panel', async () => {
  const root = makeVault()
  const copied: string[] = []
  try {
    mkdirSync(join(root, 'Adjuntos'))
    writeFileSync(join(root, 'Adjuntos', 'pic.png'), 'png bytes')
    const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [root] } }) })
    const first = await worker.request('notes.image', { vault: root, target: 'pic.png' })
    if (first.src) copied.push(join(main.CACHE_DIR, first.src.slice('cache/'.length)))
    assert.ok(first.src && /^cache\/[0-9a-f]{24}\.png$/.test(first.src), String(first.src))
    assert.equal(readFileSync(copied[0], 'utf8'), 'png bytes')
    // Asking again writes nothing: in a development folder any write reloads the plugin.
    // A copy keeps its source's time, so a second write would pass for the first: date the file an hour back and see it stay.
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000)
    utimesSync(copied[0], hourAgo, hourAgo)
    const before = statSync(copied[0]).mtimeMs
    assert.deepEqual(await worker.request('notes.image', { vault: root, target: 'Adjuntos/pic.png' }), first)
    assert.equal(statSync(copied[0]).mtimeMs, before)
    assert.deepEqual(await worker.request('notes.image', { vault: root, target: 'missing.png' }), { src: null })
    await worker.deactivate()
  } finally {
    for (const file of copied) rmSync(file, { force: true })
    rmSync(root, { recursive: true, force: true })
  }
})

test('finds the files a note links to, and opens none that is missing or could run code', async () => {
  const root = makeVault()
  try {
    writeFileSync(join(root, 'Docs', '[V] Hours.json'), '{}')
    writeFileSync(join(root, 'Docs', 'setup.exe'), 'MZ')
    const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [root] } }) })
    assert.deepEqual(await worker.request('notes.resolveFiles', { vault: root, targets: ['[V] Hours.json', 'missing.pdf', 'TODO.md'] }), { paths: ['Docs/[V] Hours.json', null, null] })
    await assert.rejects(() => worker.request('notes.openFile', { vault: root, path: 'missing.pdf' }), /file_missing/)
    await assert.rejects(() => worker.request('notes.openFile', { vault: root, path: 'Docs/setup.exe' }), /file_not_openable/)
    await assert.rejects(() => worker.request('notes.openFile', { vault: root, path: 'Docs/TODO.md' }), /file_missing/)
    await worker.deactivate()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('draws a flowchart and a row of badges as PNG files in the plugin cache, once, and nothing for another diagram', async () => {
  const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [] } }) })
  const copied: string[] = []
  // A drawing is named by what it draws, so one every run draws shares its file with the runs beside
  // it (one removing it while another renames onto it: EPERM on Windows, or a write that is no longer
  // "once"): the flowchart's node and the badge's message (an address's text, never its alt) hold a
  // token of this run's own, and another token must name another file.
  const token = () => randomUUID().replaceAll('-', '')
  const mine = token()
  const flowchart = (id: string) => `flowchart TD\nA${id} --> B`
  const badgeOf = (id: string) => ({ items: [{ alt: 'MIT', url: `https://img.shields.io/badge/license-${id.slice(0, 12)}-blue` }], centre: true })
  try {
    const code = flowchart(mine)
    const first = await worker.request('notes.diagram', { code, scheme: 'dark' })
    // With no system font there is nothing to draw with: the panel shows the code.
    if (first.src === null) return
    copied.push(join(main.CACHE_DIR, first.src.slice('cache/'.length)))
    assert.ok(/^cache\/[0-9a-f]{24}\.png$/.test(first.src), String(first.src))
    assert.ok(first.width > 0)
    assert.equal(readFileSync(copied[0]).toString('latin1', 1, 4), 'PNG')
    // A copy keeps its source's time, so a second write would pass for the first: date the file an hour back and see it stay.
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000)
    utimesSync(copied[0], hourAgo, hourAgo)
    const before = statSync(copied[0]).mtimeMs
    assert.deepEqual(await worker.request('notes.diagram', { code, scheme: 'dark' }), first)
    assert.equal(statSync(copied[0]).mtimeMs, before)
    assert.deepEqual(await worker.request('notes.diagram', { code: 'pie\n"a": 1', scheme: 'dark' }), { src: null, width: 0 })
    const badges = await worker.request('notes.badges', badgeOf(mine))
    if (badges.src) copied.push(join(main.CACHE_DIR, badges.src.slice('cache/'.length)))
    assert.ok(badges.src && /^cache\/[0-9a-f]{24}\.png$/.test(badges.src), String(badges.src))
    assert.notEqual(badges.src, first.src)
    // Another run's token is another file, so no other run makes or removes this one.
    const other = token()
    const otherFlowchart = await worker.request('notes.diagram', { code: flowchart(other), scheme: 'dark' })
    const otherBadges = await worker.request('notes.badges', badgeOf(other))
    for (const drawn of [otherFlowchart, otherBadges]) if (drawn.src) copied.push(join(main.CACHE_DIR, drawn.src.slice('cache/'.length)))
    assert.ok(otherFlowchart.src && otherFlowchart.src !== first.src, String(otherFlowchart.src))
    assert.ok(otherBadges.src && otherBadges.src !== badges.src, String(otherBadges.src))
    await worker.deactivate()
  } finally {
    for (const file of copied) rmSync(file, { force: true })
  }
})

test('finds the notes with a tag in their property, and those nested under it', async () => {
  const root = makeVault()
  try {
    writeFileSync(join(root, 'Docs', 'TODO.md'), '---\ntags:\n  - task\n---\n# TODO\n')
    writeFileSync(join(root, 'Docs', 'Release.md'), '---\ntags: [task/urgent]\n---\n# Release\n')
    writeFileSync(join(root, 'Readme.md'), 'A task with no tag, only #task in its text\n')
    const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [root] } }) })
    const found = await worker.request('notes.search', { vault: root, query: '#Task' })
    assert.deepEqual(found.results.map((hit) => hit.path).sort(), ['Docs/Release.md', 'Docs/TODO.md'])
    const nested = await worker.request('notes.search', { vault: root, query: '#task/urgent' })
    assert.deepEqual(nested.results.map((hit) => hit.path), ['Docs/Release.md'])
    await worker.deactivate()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('the search command posts to the panel, runs the launcher once and keeps the flag until the panel asks', async () => {
  const opened: string[] = []
  main.launch.openPanel = async () => void opened.push('open')
  const worker = await mountWorker(main, { host: mockHost() })
  await worker.command('notes.search')
  assert.deepEqual(opened, ['open'])
  assert.deepEqual(worker.posts.map((post) => post.event), ['notes.searchCommand'])
  assert.deepEqual(await worker.request('notes.searchPending'), { pending: true })
  // Asking clears it: a panel opened later does not jump to the search.
  assert.deepEqual(await worker.request('notes.searchPending'), { pending: false })
  await worker.deactivate()
})

test('when the launcher fails the command still tells the panel, logs why and leaves no flag', async () => {
  main.launch.openPanel = async () => {
    throw new Error('launcher exited with 1')
  }
  const worker = await mountWorker(main, { host: mockHost() })
  await worker.command('notes.search')
  assert.deepEqual(worker.posts.map((post) => post.event), ['notes.searchCommand'])
  assert.ok(worker.logs.some((line) => line.includes('launcher exited with 1')), worker.logs.join(' | '))
  assert.deepEqual(await worker.request('notes.searchPending'), { pending: false })
  await worker.deactivate()
})

test('one launcher runs at a time: a press while it runs joins it, and its failure leaves no flag a later run needs', async () => {
  let runs = 0
  let finish: (error?: Error) => void = () => {}
  main.launch.openPanel = () => {
    runs++
    return new Promise<void>((done, fail) => {
      finish = (error) => (error ? fail(error) : done())
    })
  }
  const worker = await mountWorker(main, { host: mockHost() })
  const first = worker.command('notes.search')
  const second = worker.command('notes.search')
  await new Promise((tick) => setTimeout(tick, 5))
  assert.equal(runs, 1)
  finish(new Error('launcher exited with 1'))
  await Promise.all([first, second])
  assert.deepEqual(await worker.request('notes.searchPending'), { pending: false })
  // A press after it ended is a new run, and its flag stays.
  const third = worker.command('notes.search')
  await new Promise((tick) => setTimeout(tick, 5))
  assert.equal(runs, 2)
  finish()
  await third
  assert.deepEqual(await worker.request('notes.searchPending'), { pending: true })
  await worker.deactivate()
})

test("the worker's storage keys are the one vault list, and none starts with panel., where the panel keeps what it remembers", () => {
  const dir = new URL('.', import.meta.url)
  const keys = new Set<string>()
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.ts') || file.includes('.test.')) continue
    const source = readFileSync(new URL(file, dir), 'utf8')
    for (const [, key] of source.matchAll(/storage\.(?:get|set|delete)\(\s*([^,)\s]+)/g)) keys.add(key)
  }
  assert.deepEqual([...keys], ['VAULTS_KEY'])
  assert.equal(vaultsKey, 'vaults')
  assert.ok(!vaultsKey.startsWith('panel.'))
})

/**
 * Counts the renames that finish a cache write, fails the first `failures` of them, and names
 * the files this test's own writes made (`made`: each partial and each target), so a test removes
 * only those: other runs may share the folder, and what is new in it is not all this test's.
 */
function watchCacheWrites(failures = 0): { renames: number; made: string[]; restore: () => void } {
  const real = cacheIo.rename
  const watch = {
    renames: 0,
    made: [] as string[],
    restore: () => void (cacheIo.rename = real)
  }
  let left = failures
  cacheIo.rename = async (from, to) => {
    watch.renames++
    watch.made.push(String(from), String(to))
    if (left-- > 0) throw new Error('planted failure')
    return real(from, to)
  }
  return watch
}

/** The partial files of this test's own writes still in the folder. */
const partialsLeft = (watch: { made: string[] }) => watch.made.filter((file) => file.endsWith('.part') && existsSync(file))
const removeMade = (watch: { made: string[] }) => {
  for (const file of watch.made) rmSync(file, { force: true })
}

test('requests that come at once for one new drawing all answer the same file, written once', async () => {
  const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [] } }) })
  const watch = watchCacheWrites()
  try {
    const code = `flowchart TD\nA${process.pid}x${Date.now()} --> B`
    const answers = await Promise.all(Array.from({ length: 6 }, () => worker.request('notes.diagram', { code, scheme: 'dark' })))
    // With no system font there is nothing to draw with: every answer is the code.
    if (answers[0].src === null) return
    for (const answer of answers) assert.deepEqual(answer, answers[0])
    assert.equal(readFileSync(join(main.CACHE_DIR, answers[0].src.slice('cache/'.length))).toString('latin1', 1, 4), 'PNG')
    assert.equal(watch.renames, 1)
    assert.deepEqual(partialsLeft(watch), [])
    assert.equal(inFlightPartials.size, 0)
  } finally {
    watch.restore()
    await worker.deactivate()
    removeMade(watch)
  }
})

test('requests that come at once for one new vault image all answer the same file, copied once', async () => {
  const root = makeVault()
  const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [root] } }) })
  const watch = watchCacheWrites()
  try {
    writeFileSync(join(root, 'once.png'), `png bytes of ${root}`)
    const answers = await Promise.all(Array.from({ length: 6 }, () => worker.request('notes.image', { vault: root, target: 'once.png' })))
    assert.ok(answers[0].src, String(answers[0].src))
    for (const answer of answers) assert.deepEqual(answer, answers[0])
    assert.equal(readFileSync(join(main.CACHE_DIR, answers[0].src.slice('cache/'.length)), 'utf8'), `png bytes of ${root}`)
    assert.equal(watch.renames, 1)
    assert.deepEqual(partialsLeft(watch), [])
    assert.equal(inFlightPartials.size, 0)
  } finally {
    watch.restore()
    await worker.deactivate()
    removeMade(watch)
    rmSync(root, { recursive: true, force: true })
  }
})

test('a cache write that fails is answered as an error to every request waiting on it, leaves no partial file, and the next request tries again', async () => {
  const root = makeVault()
  const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [root] } }) })
  const watch = watchCacheWrites(1)
  try {
    writeFileSync(join(root, 'retry.png'), `png bytes of ${root}`)
    const failed = await Promise.allSettled(Array.from({ length: 4 }, () => worker.request('notes.image', { vault: root, target: 'retry.png' })))
    for (const result of failed) assert.equal(result.status, 'rejected')
    assert.equal(watch.renames, 1)
    assert.deepEqual(partialsLeft(watch), [])
    assert.equal(inFlightPartials.size, 0)
    const again = await Promise.all(Array.from({ length: 4 }, () => worker.request('notes.image', { vault: root, target: 'retry.png' })))
    assert.ok(again[0].src, String(again[0].src))
    for (const answer of again) assert.deepEqual(answer, again[0])
    assert.equal(readFileSync(join(main.CACHE_DIR, again[0].src.slice('cache/'.length)), 'utf8'), `png bytes of ${root}`)
    assert.equal(watch.renames, 2)
    assert.equal(inFlightPartials.size, 0)
  } finally {
    watch.restore()
    await worker.deactivate()
    removeMade(watch)
    rmSync(root, { recursive: true, force: true })
  }
})

test('a vault image copied now is dated now, whatever the age of the original, so a prune does not take it first', async () => {
  const root = makeVault()
  const worker = await mountWorker(main, { host: mockHost({ storage: { vaults: [root] } }) })
  const watch = watchCacheWrites()
  try {
    writeFileSync(join(root, 'old.png'), `old png of ${root}`)
    const longAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
    utimesSync(join(root, 'old.png'), longAgo, longAgo)
    const { src } = await worker.request('notes.image', { vault: root, target: 'old.png' })
    assert.ok(src, String(src))
    const copy = join(main.CACHE_DIR, src.slice('cache/'.length))
    assert.ok(Date.now() - statSync(copy).mtimeMs < 60 * 1000, 'the copy keeps the original time')
    // Asking again still writes nothing and does not touch it (it is a day before it would).
    const dated = statSync(copy).mtimeMs
    await worker.request('notes.image', { vault: root, target: 'old.png' })
    assert.equal(statSync(copy).mtimeMs, dated)
    assert.equal(watch.renames, 1)
  } finally {
    watch.restore()
    await worker.deactivate()
    removeMade(watch)
    rmSync(root, { recursive: true, force: true })
  }
})

test('the prune counts and drops a stale partial file, spares the one of a write under way and the file just written', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'obsidian-prune-'))
  try {
    const put = (name: string, daysAgo: number) => {
      writeFileSync(join(dir, name), '0123456789')
      const when = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000)
      utimesSync(join(dir, name), when, when)
    }
    put('crashed.png.1.2.part', 9)
    put('live.png.3.4.part', 8)
    put('old.png', 7)
    put('fresh.png', 6)
    put('newest.png', 0)
    inFlightPartials.add('live.png.3.4.part')
    try {
      // counted 40 (the live partial is not counted), 20 allowed: the crashed partial and `old.png` go.
      await pruneCache('fresh.png', 20, dir)
    } finally {
      inFlightPartials.delete('live.png.3.4.part')
    }
    assert.deepEqual(readdirSync(dir).sort(), ['fresh.png', 'live.png.3.4.part', 'newest.png'])
    // The file just written is kept even when it alone is over the limit.
    await pruneCache('newest.png', 1, dir)
    assert.ok(readdirSync(dir).includes('newest.png'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
