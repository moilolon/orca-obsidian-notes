// Runs src/worker/worker.ts's activate(orca) over a mock host and a real temporary vault on disk.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderPng } from './raster'
import { swatchScene } from './scenes'
import * as main from './worker'
import { VAULTS_KEY as vaultsKey } from './vault-list'

/** The plugin's own folder, which the worker must never write to. */
const PLUGIN_ROOT = fileURLToPath(new URL('../../', import.meta.url))

/**
 * Every file under the plugin's folder, with its size and time, so a file added, changed or
 * removed anywhere in it shows. `node_modules` (the development types, shared by every
 * worktree), `.git` and the agents' worktrees under `.claude/worktrees/` are not the plugin's.
 */
function pluginFiles(dir = PLUGIN_ROOT, prefix = ''): string[] {
  const skipped = new Set(['node_modules', '.git', '.claude/worktrees'])
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => !skipped.has(`${prefix}${entry.name}`))
    .flatMap((entry) => {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) return pluginFiles(path, `${prefix}${entry.name}/`)
      const { size, mtimeMs } = statSync(path)
      return [`${prefix}${entry.name} ${size} ${mtimeMs}`]
    })
    .sort()
}

/** A PNG of one pixel: Orca reads an image's header before it registers it. */
const PIXEL_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

/** The name Orca gives the bytes it registers. */
const nameOf = (bytes: Uint8Array): string => `orca-image:${createHash('sha256').update(bytes).digest('hex')}`

/** The bytes of each image the worker registered with the host, in order. */
const registeredIn = (host: ReturnType<typeof mockHost>): Buffer[] => host.callsOf('images.register').map((params) => Buffer.from((params as { data: ArrayBuffer }).data))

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

test('registers a vault image with Orca each time it is asked for, and sends nothing for a missing, unshown, too large or refused one', async () => {
  const root = makeVault()
  try {
    mkdirSync(join(root, 'Adjuntos'))
    writeFileSync(join(root, 'Adjuntos', 'pic.png'), PIXEL_PNG)
    writeFileSync(join(root, 'Adjuntos', 'anim.gif'), 'gif bytes')
    writeFileSync(join(root, 'Adjuntos', 'huge.jpg'), Buffer.alloc(8 * 1024 * 1024 + 1))
    writeFileSync(join(root, 'Adjuntos', 'broken.png'), 'not the bytes of a PNG')
    const before = pluginFiles()
    const host = mockHost({ storage: { vaults: [root] } })
    const worker = await mountWorker(main, { host })
    const first = await worker.request('notes.image', { vault: root, target: 'pic.png' })
    assert.equal(first.src, nameOf(PIXEL_PNG))
    // Asked again, registered again: Orca may have dropped it since, and the name is the same.
    assert.deepEqual(await worker.request('notes.image', { vault: root, target: 'Adjuntos/pic.png' }), first)
    assert.deepEqual(registeredIn(host), [PIXEL_PNG, PIXEL_PNG])
    assert.deepEqual(await worker.request('notes.image', { vault: root, target: 'missing.png' }), { src: null })
    assert.deepEqual(await worker.request('notes.image', { vault: root, target: 'anim.gif' }), { src: null })
    assert.deepEqual(await worker.request('notes.image', { vault: root, target: 'huge.jpg' }), { src: null })
    // None of those reached Orca; one that does and is refused there is named by the panel too.
    assert.equal(host.callsOf('images.register').length, 2)
    assert.deepEqual(await worker.request('notes.image', { vault: root, target: 'broken.png' }), { src: null })
    assert.equal(host.callsOf('images.register').length, 3)
    // Nothing written to the plugin's folder: an installed copy is checked against its hash.
    assert.deepEqual(pluginFiles(), before)
    await worker.deactivate()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('two vaults with an image of the same name answer each its own picture', async () => {
  const roots = [makeVault(), makeVault()]
  const pictures = [PIXEL_PNG, renderPng(swatchScene('#3366cc'), null)]
  try {
    roots.forEach((root, index) => writeFileSync(join(root, 'same.png'), pictures[index]))
    const host = mockHost({ storage: { vaults: roots } })
    const worker = await mountWorker(main, { host })
    const answers = [await worker.request('notes.image', { vault: roots[0], target: 'same.png' }), await worker.request('notes.image', { vault: roots[1], target: 'same.png' })]
    assert.deepEqual(answers, pictures.map((bytes) => ({ src: nameOf(bytes) })))
    assert.notEqual(answers[0].src, answers[1].src)
    await worker.deactivate()
  } finally {
    for (const root of roots) rmSync(root, { recursive: true, force: true })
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

test('draws a flowchart, a row of badges and section lines as PNGs registered with Orca, and nothing for another diagram', async () => {
  const before = pluginFiles()
  const host = mockHost({ storage: { vaults: [] } })
  const worker = await mountWorker(main, { host })
  try {
    /** Whether the name is the one of a PNG the worker registered. */
    const png = (src: string | null): boolean => registeredIn(host).some((bytes) => nameOf(bytes) === src && bytes.toString('latin1', 1, 4) === 'PNG')
    const rules = await worker.request('notes.rules', { colors: ['#3366cc', 'red'] })
    assert.ok(png(rules.srcs[0]), String(rules.srcs[0]).slice(0, 40))
    assert.equal(rules.srcs[1], null)
    assert.ok(png((await worker.request('notes.swatches', { colors: ['#3366cc'] })).srcs[0]))
    const code = 'flowchart TD\nA --> B'
    const first = await worker.request('notes.diagram', { code, scheme: 'dark' })
    assert.deepEqual(await worker.request('notes.diagram', { code: 'pie\n"a": 1', scheme: 'dark' }), { src: null, width: 0 })
    // With no system font there is nothing to draw text with: the panel shows the code.
    if (first.src === null) return
    assert.ok(png(first.src))
    assert.ok(first.width > 0)
    // Drawn once, registered each time its name is sent: Orca may have dropped it since.
    const registered = host.callsOf('images.register').length
    assert.deepEqual(await worker.request('notes.diagram', { code, scheme: 'dark' }), first)
    assert.equal(host.callsOf('images.register').length, registered + 1)
    const badges = await worker.request('notes.badges', { items: [{ alt: 'MIT', url: 'https://img.shields.io/badge/license-MIT-blue' }], centre: true })
    assert.ok(png(badges.src))
    assert.notEqual(badges.src, first.src)
    // Another drawing is another picture, under another name.
    const otherFlowchart = await worker.request('notes.diagram', { code: 'flowchart TD\nC --> D', scheme: 'dark' })
    const otherBadges = await worker.request('notes.badges', { items: [{ alt: 'MIT', url: 'https://img.shields.io/badge/license-Apache-blue' }], centre: true })
    assert.ok(png(otherFlowchart.src) && otherFlowchart.src !== first.src, String(otherFlowchart.src))
    assert.ok(png(otherBadges.src) && otherBadges.src !== badges.src, String(otherBadges.src))
  } finally {
    await worker.deactivate()
    assert.deepEqual(pluginFiles(), before)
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

test('requests that come at once for one drawing all answer the same name, and each registers it', async () => {
  const host = mockHost({ storage: { vaults: [] } })
  const worker = await mountWorker(main, { host })
  try {
    // A section line: shapes alone, drawn with or without a system font.
    const answers = await Promise.all(Array.from({ length: 6 }, () => worker.request('notes.rules', { colors: ['#3366cc'] })))
    assert.ok(answers[0].srcs[0], String(answers[0].srcs[0]))
    for (const answer of answers) assert.deepEqual(answer, answers[0])
    const registered = registeredIn(host)
    assert.equal(registered.length, 6)
    for (const bytes of registered) assert.equal(nameOf(bytes), answers[0].srcs[0])
  } finally {
    await worker.deactivate()
  }
})

test('requests that come at once for one vault image all answer the same name, and each registers it', async () => {
  const root = makeVault()
  const host = mockHost({ storage: { vaults: [root] } })
  const worker = await mountWorker(main, { host })
  try {
    writeFileSync(join(root, 'once.png'), PIXEL_PNG)
    const answers = await Promise.all(Array.from({ length: 6 }, () => worker.request('notes.image', { vault: root, target: 'once.png' })))
    for (const answer of answers) assert.deepEqual(answer, { src: nameOf(PIXEL_PNG) })
    assert.deepEqual(registeredIn(host), Array.from({ length: 6 }, () => PIXEL_PNG))
  } finally {
    await worker.deactivate()
    rmSync(root, { recursive: true, force: true })
  }
})
