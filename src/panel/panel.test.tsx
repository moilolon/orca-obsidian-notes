// `orca plugin test .` runs this in Node with the same runtime and checks Orca uses.
import { assert, hostError, mockHost, mount, test } from 'orca/testing'
import type { TreeItem } from 'orca'
import * as panel from './panel'
import { messagesFor } from './i18n'
import { treeWork } from './rules/tree'

const VAULT = 'C:\\vault'
/** A name as Orca gives an image the worker registered. */
const REGISTERED = `orca-image:${'ab'.repeat(32)}`
const NOTES: Record<string, string> = {
  'Docs/TODO.md': '---\ntags:\n  - todo\n---\n# TODO\n\n- One\n    - Nested\n\n> [!warning] Careful\n> Only one client.\n\nSee [[Release]] and [[Missing]].\n',
  'Docs/Release.md': '# Release\n'
}

/** What the panel searched for, in order. */
const searched: string[] = []

/** What the worker answers when the panel asks whether the search command opened it. */
let commandPending = false
/** How many times the panel asked, so the flag it clears is counted. */
let commandAsks = 0

/** Whether the worker refuses to open a note in Obsidian, so the panel has an error to show. */
let obsidianFails = false

/** What the panel asked the worker to draw for the section lines, in order. */
const drawn: string[] = []

/** What the panel asked the worker to open, in order. */
const opened: unknown[] = []

const DOCS: TreeItem[] = [{ key: 'Docs', label: 'Docs', icon: 'folder', children: [{ key: 'Docs/Release.md', label: 'Release' }, { key: 'Docs/TODO.md', label: 'TODO' }] }]

/** The requests a test adds to the host's, or answers differently. */
type Requests = NonNullable<NonNullable<Parameters<typeof mockHost>[0]>['requests']>

function host(vaults: string[] = [VAULT], notes: Record<string, string> = NOTES, listVaults?: () => { vaults: string[] }, items: TreeItem[] = DOCS, more: Requests = {}, storage: Record<string, never> = {}) {
  return mockHost({
    storage,
    requests: {
      'vaults.list': listVaults || (() => ({ vaults })),
      'vaults.add': ({ path }) => ({ vaults: [...vaults, path], added: path }),
      'vaults.pick': () => ({ vaults: [...vaults, 'C:\\picked'], added: 'C:\\picked' }),
      'notes.tree': () => ({
        truncated: false,
        limit: 4000,
        items
      }),
      'notes.read': ({ path }) => {
        if (!(path in notes)) throw hostError('invalid_params', 'note_missing')
        return { path, title: path.split('/').pop()!.replace('.md', ''), text: notes[path] }
      },
      'notes.resolve': ({ targets }) => ({ paths: targets.map((target) => (`Docs/${target}.md` in notes ? `Docs/${target}.md` : null)) }),
      'notes.backlinks': ({ path }) => ({ results: path === 'Docs/Release.md' ? [{ path: 'Docs/TODO.md', name: 'TODO' }] : [] }),
      'notes.search': ({ query }) => (searched.push(query), { results: [{ path: 'Docs/Release.md', name: 'Release', snippet: '…Tags and builds…' }], truncated: true }),
      'notes.resolveFiles': ({ targets }) => ({ paths: targets.map((target) => (target === 'hours.json' ? 'Docs/hours.json' : null)) }),
      'notes.openFile': (params) => (opened.push(params), { opened: true }),
      'notes.tags': () => ({ tags: Array.from({ length: 30 }, (_unused, index) => ({ tag: index === 29 ? 'zeta' : `tag-${String(index).padStart(2, '0')}`, count: 30 - index })) }),
      'notes.openInObsidian': () => {
        if (obsidianFails) throw hostError('invalid_params', 'not_a_vault')
        return { opened: true }
      },
      'notes.searchPending': () => {
        commandAsks++
        const pending = commandPending
        commandPending = false
        return { pending }
      },
      'notes.rules': ({ colors }) => (drawn.push('rules'), { srcs: colors.map((color) => `orca-image:section-rule-${color.slice(1)}`) }),
      'notes.swatches': ({ colors }) => (drawn.push('swatches'), { srcs: colors.map((color) => `orca-image:section-swatch-${color.slice(1)}`) }),
      ...more
    }
  })
}

test('asks for a vault in English when none is added', async () => {
  const view = await mount(panel, { host: host([]), locale: 'en-US' })
  const summary = view.summary().join(' | ')
  assert.ok(summary.includes('Add a vault'), summary)
  assert.ok(view.find({ text: 'Browse…' }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('speaks Spanish when Orca does', async () => {
  const view = await mount(panel, { host: host([]), locale: 'es-ES' })
  const summary = view.summary().join(' | ')
  assert.ok(summary.includes('Añade una bóveda'), summary)
  assert.ok(view.find({ text: 'Examinar…' }))
  await view.unmount()
})

test('speaks Korean when Orca does', async () => {
  const view = await mount(panel, { host: host([]), locale: 'ko-KR' })
  const summary = view.summary().join(' | ')
  assert.ok(summary.includes('보관함 추가'), summary)
  assert.ok(view.find({ text: '찾아보기…' }))
  await view.unmount()
})

test('speaks Japanese when Orca does', async () => {
  const view = await mount(panel, { host: host([]), locale: 'ja-JP' })
  const summary = view.summary().join(' | ')
  assert.ok(summary.includes('保管庫を追加'), summary)
  assert.ok(view.find({ text: '参照…' }))
  await view.unmount()
})

test('adds the folder picked in the system dialog and shows its notes', async () => {
  const testHost = host([])
  const view = await mount(panel, { host: testHost, locale: 'en' })
  await view.press({ text: 'Browse…' })
  assert.ok(view.find({ label: 'Notes tree' }), view.summary().join(' | '))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('opens a note from the tree over the whole panel, with its properties, callout and links', async () => {
  const view = await mount(panel, { host: host(), locale: 'en' })
  assert.deepEqual(view.find({ label: 'Notes tree' })?.props.items, [{ ...DOCS[0], description: '2' }])
  await view.selectItem({ label: 'Notes tree' }, 'Docs/TODO.md')
  const summary = view.summary().join(' | ')
  assert.ok(summary.includes('Careful'), summary)
  assert.ok(view.find({ text: '#todo' }), summary)
  assert.equal(view.find({ label: 'Notes tree' }), null)
  // A link to no note is drawn, but cannot be pressed.
  const missing = view.find({ type: 'ListItem', text: /Missing/ })
  assert.equal(missing?.disabled, true)
  await view.press({ type: 'ListItem', text: /^Release/ })
  await view.settled()
  assert.ok(view.find({ type: 'Heading', text: 'Release' }))
  // Release is linked from TODO: its backlink leads back.
  await view.press({ type: 'ListItem', text: /^TODO/ })
  assert.ok(view.find({ type: 'Heading', text: 'TODO' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('reopens the last note when the panel opens again', async () => {
  const view = await mount(panel, { host: host(), persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Release.md' } } })
  assert.ok(view.find({ type: 'Heading', text: 'Release' }))
  await view.unmount()
})

test('starts from the tree, with no error, when the last note is gone', async () => {
  const view = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Gone.md' } } })
  await view.settled()
  assert.ok(view.find({ label: 'Notes tree' }), view.summary().join(' | '))
  assert.equal(view.find({ text: 'Something went wrong' }), null)
  assert.equal(view.persisted.storage['panel.lastNote'], '')
  await view.unmount()
})

test('shows the error, not an endless spinner, when the tree cannot be read', async () => {
  const failing = mockHost({
    requests: {
      'vaults.list': () => ({ vaults: [VAULT] }),
      'notes.tree': () => {
        throw hostError('invalid_params', 'not_a_vault')
      }
    }
  })
  const view = await mount(panel, { host: failing, locale: 'en' })
  await view.settled()
  assert.ok(view.find({ text: /That folder is not in the vault list/ }), view.summary().join(' | '))
  assert.equal(view.find({ label: 'Reading the vault' }), null)
  assert.equal(view.find({ label: 'No notes' }), null)
  await view.unmount()
})

/** Waits, on the real clock, until `found` holds or `ms` have passed. */
async function eventually(view: { settled(): Promise<void> }, found: () => boolean, ms: number): Promise<void> {
  const end = Date.now() + ms
  await view.settled()
  while (!found() && Date.now() < end) {
    await new Promise((done) => setTimeout(done, 100))
    await view.settled()
  }
}

test('asks for the vault list again when the worker is starting, rather than ask for a vault', async () => {
  let calls = 0
  const waking = host([VAULT], NOTES, () => {
    calls++
    if (calls === 1) throw hostError('unavailable', 'worker starting')
    return { vaults: [VAULT] }
  })
  const view = await mount(panel, { host: waking, locale: 'en' })
  await eventually(view, () => view.find({ label: 'Notes tree' }) !== null, 3000)
  assert.ok(view.find({ label: 'Notes tree' }), view.summary().join(' | '))
  assert.equal(view.find({ text: 'Add a vault' }), null)
  await view.unmount()
})

test('shows the error while the vault list keeps failing, and loads on its own once it answers', async () => {
  let failing = true
  const broken = host([VAULT], NOTES, () => {
    if (failing) throw hostError('unavailable', 'worker down')
    return { vaults: [VAULT] }
  })
  const view = await mount(panel, { host: broken, locale: 'en' })
  await eventually(view, () => view.find({ text: 'Try again' }) !== null, 10000)
  assert.ok(view.find({ text: 'Try again' }), view.summary().join(' | '))
  assert.equal(view.find({ text: 'Browse…' }), null)
  failing = false
  await eventually(view, () => view.find({ label: 'Notes tree' }) !== null, 7000)
  assert.ok(view.find({ label: 'Notes tree' }), view.summary().join(' | '))
  assert.equal(view.find({ text: /Something went wrong/ }), null)
  await view.unmount()
})

test('the retry button asks for the vault list at once', async () => {
  let failing = true
  const broken = host([VAULT], NOTES, () => {
    if (failing) throw hostError('unavailable', 'worker down')
    return { vaults: [VAULT] }
  })
  const view = await mount(panel, { host: broken, locale: 'en' })
  await eventually(view, () => view.find({ text: 'Try again' }) !== null, 10000)
  failing = false
  const pressed = Date.now()
  await view.press({ text: 'Try again' })
  await eventually(view, () => view.find({ label: 'Notes tree' }) !== null, 3000)
  assert.ok(view.find({ label: 'Notes tree' }), view.summary().join(' | '))
  assert.ok(Date.now() - pressed < 2000, `took ${Date.now() - pressed} ms`)
  await view.unmount()
})

test('follows a change on disk: the open note is read again', async () => {
  const notes = { ...NOTES }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Release.md' } } })
  notes['Docs/Release.md'] = '# Release\nShipped on Friday.\n'
  await view.post('notes.changed', { vault: VAULT })
  await view.settled()
  assert.ok(view.find({ text: /Shipped on Friday/ }), view.summary().join(' | '))
  await view.unmount()
})

test('shows where each search hit matched and says when the list is cut', async () => {
  const view = await mount(panel, { host: host(), locale: 'en' })
  await view.press({ type: 'Button', text: 'Search' })
  await view.type({ label: 'Search', type: 'Input' }, 'builds', { submit: true })
  assert.ok(view.find({ type: 'ListItem', text: /Tags and builds/ }), view.summary().join(' | '))
  assert.ok(view.find({ text: 'Only the first 1 results are shown.' }))
  await view.unmount()
})

test('draws an image of the note under the name the worker sent, and names one it could not', async () => {
  const notes: Record<string, string> = { ...NOTES, 'Docs/Release.md': '# Release\n![[pic.png]]\n![[huge.png]]\n' }
  const asked: string[] = []
  const view = await mount(panel, {
    host: mockHost({
      requests: {
        'vaults.list': () => ({ vaults: [VAULT] }),
        'notes.read': ({ path }) => ({ path, title: 'Release', text: notes[path] }),
        'notes.tree': () => ({ truncated: false, limit: 4000, items: [] }),
        'notes.backlinks': () => ({ results: [{ path: 'Docs/Release.md', name: 'Release' }] }),
        'notes.image': ({ target }) => (asked.push(target), { src: target === 'pic.png' ? REGISTERED : null })
      }
    }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Release.md' } }
  })
  await view.settled()
  assert.equal(view.find({ type: 'Image' })?.props.src, REGISTERED)
  assert.ok(view.find({ text: '(huge.png)' }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(asked, ['pic.png', 'huge.png'])
  // Opened again, its pictures are asked for again, so the worker registers them again: Orca
  // may have dropped them. What was shown stays meanwhile.
  await view.press({ type: 'ListItem', text: /^Release/ })
  await view.settled()
  assert.deepEqual(asked, ['pic.png', 'huge.png', 'pic.png', 'huge.png'])
  assert.equal(view.find({ type: 'Image' })?.props.src, REGISTERED)
  await view.unmount()
})

test('lists the vaults with a button to open each and one to remove it', async () => {
  const other = 'C:\\other'
  const view = await mount(panel, { host: host([VAULT, other]), locale: 'en' })
  await view.press({ label: 'Vaults' })
  assert.deepEqual(view.errors, [])
  assert.equal(view.find({ label: 'Use vault' }), null)
  await view.press({ label: 'Use other' })
  assert.deepEqual(view.errors, [])
  assert.equal(view.persisted.storage['panel.vault'], other)
  await view.unmount()
})

test('heads the note with its folders, its title once and its tags; other properties fold away', async () => {
  const notes: Record<string, string> = {
    'Docs/TODO.md': '---\ntags: [todo, "#work"]\nstatus: open\n---\n# My list\n\n## Today\nSomething\n'
  }
  const testHost = host([VAULT], notes)
  const view = await mount(panel, { host: testHost, locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  assert.equal(view.findAll({ type: 'Heading', text: 'My list' }).length, 1)
  assert.ok(view.find({ text: '#todo' }) && view.find({ text: '#work' }))
  assert.ok(view.find({ type: 'Button', text: 'Properties (1)' }), view.summary().join(' | '))
  assert.equal(view.find({ text: 'Docs/TODO.md' }), null)
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.errors, [])
  // A folder of the path opens the notes tree, unfolded down to it.
  await view.press({ text: 'Docs' })
  assert.ok(view.find({ label: 'Notes tree' }), view.summary().join(' | '))
  assert.deepEqual(view.expandedOf({ label: 'Notes tree' }), ['Docs'])
  await view.unmount()
})

test('narrows the tree to the notes whose name matches, with their folders open', async () => {
  const view = await mount(panel, { host: host(), locale: 'en' })
  await view.type({ label: 'Filter notes', type: 'Input' }, 'rele')
  assert.deepEqual(view.expandedOf({ label: 'Notes tree' }), ['Docs'])
  const items = view.find({ label: 'Notes tree' })?.props.items as { children: { key: string }[] }[]
  assert.deepEqual(items[0].children.map((item) => item.key), ['Docs/Release.md'])
  await view.type({ label: 'Filter notes', type: 'Input' }, 'nothing like it', { replace: true })
  assert.ok(view.find({ text: 'No note matches.' }), view.summary().join(' | '))
  await view.unmount()
})

test('lists the files a note links to and opens one in its app; a missing one cannot be pressed', async () => {
  const testHost = host([VAULT], { ...NOTES, 'Docs/Release.md': '# Release\n![[hours.json]] [[gone.pdf]]\n' })
  const view = await mount(panel, { host: testHost, locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Release.md' } } })
  await view.settled()
  assert.equal(view.find({ type: 'ListItem', text: /gone\.pdf/ })?.disabled, true)
  await view.press({ type: 'ListItem', text: /^hours\.json/ })
  assert.deepEqual(opened, [{ vault: VAULT, path: 'Docs/hours.json' }])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('shows a list too long for a row whole: its count in its row of the list, each value a badge under it', async () => {
  const dates = Array.from({ length: 40 }, (_unused, day) => `2026-10-${String(day + 1).padStart(2, '0')}`)
  const notes: Record<string, string> = { 'Docs/TODO.md': `---\nstatus: open\ndone:\n${dates.map((date) => `  - ${date}`).join('\n')}\n---\n# List\n` }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  await view.press({ type: 'Button', text: 'Properties (2)' })
  const items = view.find({ type: 'KeyValue' })?.props.items as { label: string; value: string }[]
  assert.deepEqual(items, [{ label: 'status', value: 'open' }, { label: 'done', value: '40' }])
  assert.ok(view.find({ type: 'Badge', text: '2026-10-40' }), view.summary().join(' | '))
  assert.equal(view.find({ text: /…/ }), null)
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('draws a property that links to files as rows that open them', async () => {
  const notes: Record<string, string> = { 'Docs/TODO.md': '---\nstatus: open\nattachments: "[[hours.json]]"\n---\n# List\n' }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  await view.press({ type: 'Button', text: 'Properties (2)' })
  const items = view.find({ type: 'KeyValue' })?.props.items as { label: string; value: string }[]
  assert.deepEqual(items, [{ label: 'status', value: 'open' }, { label: 'attachments', value: '1' }])
  opened.length = 0
  await view.press({ type: 'ListItem', text: /^hours\.json/ })
  assert.deepEqual(opened, [{ vault: VAULT, path: 'Docs/hours.json' }])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('every way of linking one note is drawn as a found link when the note exists, and a note linked twice is listed once', async () => {
  const notes = {
    'Note.md': 'A note [[Release]], with an alias [[Release|the release]], to a heading [[Release#Tools]], as a file [Release file](Release.md), encoded [encoded](Release%20Notes.md) and [from a folder](Sub/Other.md) and [[No such note]].',
    'Release.md': '# Release\n',
    'Release Notes.md': '# Notes\n',
    'Sub/Other.md': '# Other\n'
  }
  // The worker resolves a target as a name or as a file, with or without `.md`, and as a path.
  const resolve = ({ targets }: { targets: string[] }) => ({ paths: targets.map((target) => [target, `${target}.md`].find((path) => path in notes) ?? null) })
  const view = await mount(panel, { host: host([VAULT], notes, undefined, DOCS, { 'notes.resolve': resolve }), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Note.md' } } })
  await view.settled()
  for (const label of ['Release', 'the release', 'Release file', 'encoded', 'from a folder']) assert.equal(view.find({ type: 'Button', text: label })?.disabled, false, label + ' ' + view.summary().join(' | '))
  assert.equal(view.find({ type: 'Button', text: 'No such note' })?.disabled, true)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('an image inside a link is handed to Markdown as the image when it is registered, and as its alt text, still linked, when it is not', async () => {
  const notes = { 'Note.md': 'A linked image: [![A linked swatch](Pictures/swatch.png)](https://example.com/linked)\n\nA badge [![b](https://img.shields.io/x.svg)](https://e.com) in text' }
  const shown = async (src: string | null): Promise<string[]> => {
    const view = await mount(panel, { host: host([VAULT], notes, undefined, DOCS, { 'notes.image': () => ({ src }) }), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Note.md' } } })
    await view.settled()
    const content = view.findAll({ type: 'Markdown' }).map((node) => String(node.props.content))
    await view.unmount()
    return content
  }
  assert.deepEqual(await shown(REGISTERED), [`A linked image: [![A linked swatch](${REGISTERED})](https://example.com/linked)\n\nA badge [*(b)*](https://e.com) in text`])
  assert.deepEqual(await shown(null), ['A linked image: [*(A linked swatch)*](https://example.com/linked)\n\nA badge [*(b)*](https://e.com) in text'])
})

test('opens a note from its box inside the text; a link to no note is drawn, but cannot be pressed', async () => {
  const view = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  assert.equal(view.find({ type: 'Button', text: 'Missing' })?.disabled, true)
  await view.press({ type: 'Button', text: 'Release' })
  await view.settled()
  assert.ok(view.find({ type: 'Heading', text: 'Release' }), view.summary().join(' | '))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('opens the note an embed points at from its box, marked as an embed; one that points at no note cannot be pressed', async () => {
  const notes: Record<string, string> = { ...NOTES, 'Docs/Embeds.md': '# Embeds\n\nSee ![[Release|the release]] and ![[Missing]].\n' }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Embeds.md' } } })
  await view.settled()
  assert.equal(view.find({ type: 'Button', text: 'the release' })?.props.icon, 'layers')
  assert.equal(view.find({ type: 'Button', text: 'Missing' })?.disabled, true)
  await view.press({ type: 'Button', text: 'the release' })
  await view.settled()
  assert.ok(view.find({ type: 'Heading', text: 'Release' }), view.summary().join(' | '))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('goes back and forward through the views and the notes opened, like a browser', async () => {
  const view = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  assert.equal(view.find({ type: 'Button', text: '←' })?.disabled, true)
  await view.press({ type: 'Button', text: 'Release' })
  await view.settled()
  await view.press({ type: 'Button', text: 'Search' })
  assert.ok(view.find({ label: 'Search', type: 'Input' }))
  assert.deepEqual(view.persisted.storage['panel.steps'], ['note:Docs/TODO.md', 'note:Docs/Release.md', 'search'])
  // Back from the search to the note before it, then to the first one.
  await view.press({ type: 'Button', text: '←' })
  await view.settled()
  assert.ok(view.find({ type: 'Heading', text: 'Release' }), view.summary().join(' | '))
  await view.press({ type: 'Button', text: '←' })
  await view.settled()
  assert.ok(view.find({ type: 'Heading', text: 'TODO' }), view.summary().join(' | '))
  assert.equal(view.find({ type: 'Button', text: '←' })?.disabled, true)
  // Forward twice lands on the search again.
  await view.press({ type: 'Button', text: '→' })
  await view.settled()
  await view.press({ type: 'Button', text: '→' })
  await view.settled()
  assert.ok(view.find({ label: 'Search', type: 'Input' }))
  assert.equal(view.find({ type: 'Button', text: '→' })?.disabled, true)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('searches for the notes that share a tag when the tag is pressed', async () => {
  const view = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  searched.length = 0
  await view.press({ type: 'Button', text: '#todo' })
  await view.settled()
  assert.deepEqual(searched, ['#todo'])
  assert.ok(view.find({ type: 'ListItem', text: /Tags and builds/ }), view.summary().join(' | '))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('lists the notes read last in the search view, and clears them when asked', async () => {
  const view = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  await view.press({ type: 'Button', text: 'Release' })
  await view.settled()
  await view.press({ type: 'Button', text: 'Search' })
  await view.settled()
  // The open note is left out: TODO, read before it, is the recent one.
  assert.ok(view.find({ type: 'ListItem', text: /^TODO/ }), view.summary().join(' | '))
  assert.equal(view.find({ type: 'ListItem', text: /^Release/ }), null)
  await view.press({ label: 'Clear the recent notes' })
  assert.equal(view.find({ type: 'ListItem', text: /^TODO/ }), null)
  assert.deepEqual(view.persisted.storage['panel.recent'], [])
  // Back and forward keep their trail.
  assert.equal(view.find({ type: 'Button', text: '←' })?.disabled, false)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('lists the tags, the most used first or from A to Z under their initials, and only those typed while typing', async () => {
  const view = await mount(panel, { host: host(), locale: 'en' })
  await view.press({ type: 'Button', text: 'Search' })
  await view.settled()
  assert.ok(view.find({ type: 'Button', text: '#tag-00 · 30' }), view.summary().join(' | '))
  assert.ok(view.find({ type: 'Button', text: '#zeta · 1' }))
  assert.equal(view.find({ text: 'Z' }), null)
  await view.press({ type: 'Button', text: 'A–Z' })
  assert.ok(view.find({ text: 'Z' }), view.summary().join(' | '))
  assert.equal(view.persisted.storage['panel.tagOrder'], 'az')
  // Typing narrows the tags to the ones that hold it, with or without the #.
  await view.type({ label: 'Search', type: 'Input' }, '#ZET')
  assert.ok(view.find({ type: 'Button', text: '#zeta · 1' }), view.summary().join(' | '))
  assert.equal(view.find({ type: 'Button', text: '#tag-00 · 30' }), null)
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('folds and unfolds the tree while it is filtered, and the folders of the search results', async () => {
  const view = await mount(panel, { host: host(), locale: 'en' })
  await view.type({ label: 'Filter notes', type: 'Input' }, 'rele')
  // What the panel tells the tree to show open.
  const open = (): unknown => view.find({ label: 'Notes tree' })?.props.expanded
  assert.deepEqual(open(), ['Docs'])
  await view.press({ label: 'Collapse all folders' })
  assert.deepEqual(open(), [])
  await view.press({ label: 'Expand all folders' })
  assert.deepEqual(open(), ['Docs'])
  // The search results fold by folder: one by one, and all at once.
  await view.press({ type: 'Button', text: 'Search' })
  await view.type({ label: 'Search', type: 'Input' }, 'builds', { submit: true })
  assert.ok(view.find({ type: 'ListItem', text: /^Release/ }), view.summary().join(' | '))
  await view.press({ label: 'Collapse Docs' })
  assert.equal(view.find({ type: 'ListItem', text: /^Release/ }), null)
  await view.press({ label: 'Expand all folders' })
  assert.ok(view.find({ type: 'ListItem', text: /^Release/ }))
  await view.press({ label: 'Collapse all folders' })
  assert.equal(view.find({ type: 'ListItem', text: /^Release/ }), null)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('the search command moves the panel to the search view, from the tree and from a note, and clears the flag', async () => {
  const view = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT } } })
  await view.settled()
  assert.ok(!view.find({ label: 'Search', type: 'Input' }))
  commandAsks = 0
  await view.post('notes.searchCommand', {})
  await view.settled()
  assert.ok(view.find({ label: 'Search', type: 'Input' }), view.summary().join(' | '))
  assert.equal(commandAsks, 1)
  await view.unmount()

  const open = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await open.settled()
  assert.ok(open.find({ type: 'Heading', text: 'TODO' }))
  await open.post('notes.searchCommand', {})
  await open.settled()
  assert.ok(open.find({ label: 'Search', type: 'Input' }), open.summary().join(' | '))
  assert.ok((open.persisted.storage['panel.steps'] as string[]).includes('search'))
  assert.deepEqual(open.errors, [])
  await open.unmount()
})

test('a panel the search command had to open starts on the search view; one opened later does not', async () => {
  commandPending = true
  const view = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  assert.ok(view.find({ label: 'Search', type: 'Input' }), view.summary().join(' | '))
  assert.equal(commandPending, false)
  await view.unmount()
  // The flag is gone: the next panel starts on the note it had.
  const later = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await later.settled()
  assert.ok(later.find({ type: 'Heading', text: 'TODO' }), later.summary().join(' | '))
  await later.unmount()
})

type Drawn = { key?: string; props?: { scroll?: string }; children?: unknown[] }

/** The box the views scroll in, from the drawn tree: null when the panel draws none. */
function bodyBox(view: { tree(): unknown }): Drawn | null {
  const walk = (node: unknown): Drawn | null => {
    if (!node || typeof node === 'string') return null
    const drawn = node as Drawn
    if (drawn.props?.scroll === 'y' && drawn.key?.startsWith('body-')) return drawn
    for (const child of drawn.children || []) {
      const found = walk(child)
      if (found) return found
    }
    return null
  }
  return walk(view.tree())
}

/** The number in the box's key: a new one means Orca draws the box again, at its top. Fails when there is no box. */
function bodyKeyNumber(view: { tree(): unknown }): number {
  const box = bodyBox(view)
  assert.ok(box, 'the panel draws no keyed scroll box')
  const number = Number((box.key as string).slice('body-'.length))
  assert.ok(Number.isInteger(number), `the box's key is not a number: ${box.key}`)
  return number
}

/** Whether a node titled so is drawn inside another. */
function titled(node: unknown, title: string): boolean {
  if (!node || typeof node === 'string') return false
  const drawn = node as Drawn & { props?: { title?: string } }
  return drawn.props?.title === title || (drawn.children || []).some((child) => titled(child, title))
}

/** Every text drawn inside a node. */
function textsIn(node: unknown): string[] {
  if (typeof node === 'string') return [node]
  if (!node) return []
  return ((node as Drawn).children || []).flatMap(textsIn)
}

test('keeps the head in place and takes what is below it back to the top', async () => {
  const view = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  // Orca gives a panel no way to scroll: the box below the head is drawn again, at its top.
  const first = bodyKeyNumber(view)
  const inside = textsIn(bodyBox(view))
  for (const arrow of ['←', '→', '↑']) {
    assert.ok(view.find({ type: 'Button', text: arrow }), `the head has ${arrow}`)
    assert.ok(!inside.includes(arrow), `${arrow} is outside the scroll box`)
  }
  assert.ok(inside.includes('TODO'), `the note is inside the scroll box: ${inside.join(' | ')}`)
  await view.press({ type: 'Button', text: '↑' })
  assert.equal(bodyKeyNumber(view), first + 1)
  assert.ok(view.find({ type: 'Heading', text: 'TODO' }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('draws the line in each section’s color until the person turns it off', async () => {
  const notes: Record<string, string> = { 'Docs/TODO.md': '# TODO\n\n## Goal\n\nText\n\n### Detail\n\nMore\n' }
  drawn.length = 0
  const testHost = host([VAULT], notes)
  const view = await mount(panel, { host: testHost, locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  const lines = () => view.findAll({ type: 'Image' }).filter((image) => String(image.props.src).startsWith('orca-image:section-'))
  assert.equal(lines().length, 2, view.summary().join(' | '))
  assert.ok(drawn.length > 0)
  drawn.length = 0
  await view.press({ label: 'Vaults' })
  await view.toggle({ label: 'A line in each section’s color under its heading' })
  assert.equal(view.persisted.storage['panel.sectionLines'], false)
  await view.press({ label: 'Vaults' })
  assert.ok(view.find({ type: 'Heading', text: 'Goal' }), view.summary().join(' | '))
  assert.equal(lines().length, 0)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('a followed link and a switched view are drawn from their top', async () => {
  const view = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  const first = bodyKeyNumber(view)
  await view.press({ type: 'ListItem', text: /^Release/ })
  await view.settled()
  assert.ok(view.find({ type: 'Heading', text: 'Release' }), view.summary().join(' | '))
  assert.equal(bodyKeyNumber(view), first + 1)
  await view.press({ type: 'Button', text: 'Search' })
  assert.equal(bodyKeyNumber(view), first + 2)
  await view.press({ type: 'Button', text: '←' })
  await view.settled()
  assert.equal(bodyKeyNumber(view), first + 3)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('an error from a head action is drawn above the scroll box, not inside it', async () => {
  const view = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } } })
  await view.settled()
  assert.equal(view.find({ label: 'Something went wrong' }), null)
  obsidianFails = true
  try {
    await view.press({ label: 'Open in Obsidian' })
    await view.settled()
  } finally {
    obsidianFails = false
  }
  assert.ok(view.find({ label: 'Something went wrong' }), view.summary().join(' | '))
  const inside = bodyBox(view)
  assert.ok(inside, 'the box is drawn')
  assert.equal(titled(inside, 'Something went wrong'), false, 'the error is not inside the scroll box')
  await view.unmount()
})

test('switching the vault and searching a tag draw the scroll box again, at its top', async () => {
  const view = await mount(panel, { host: host([VAULT, 'C:\\other']), locale: 'en', persisted: { plugin: { vault: VAULT } } })
  await view.settled()
  const first = bodyKeyNumber(view)
  await view.select({ label: 'Vault' }, 'C:\\other')
  await view.settled()
  assert.equal(bodyKeyNumber(view), first + 1, view.summary().join(' | '))
  // Already on the search view, a tag pressed still shows new results from their top.
  await view.press({ type: 'Button', text: 'Search' })
  await view.settled()
  const before = bodyKeyNumber(view)
  await view.press({ type: 'Button', text: '#tag-00 · 30' })
  await view.settled()
  assert.equal(bodyKeyNumber(view), before + 1, view.summary().join(' | '))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('with the lines off from the start, a note is read without asking the worker for them', async () => {
  const notes: Record<string, string> = { 'Docs/TODO.md': '# TODO\n\n## Goal\n\nText\n\n### Detail\n\nMore\n\n## Next\n\nMore\n' }
  drawn.length = 0
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md', sectionLines: false } } })
  await view.settled()
  assert.ok(view.find({ type: 'Heading', text: 'Goal' }), view.summary().join(' | '))
  assert.equal(view.findAll({ type: 'Image' }).filter((image) => String(image.props.src).startsWith('orca-image:section-')).length, 0)
  assert.deepEqual(drawn, [], 'with the lines off the worker is not asked for them')
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('heads a task note with its fields as chips and not as rows; pressing a project opens its note', async () => {
  const notes: Record<string, string> = {
    ...NOTES,
    'Docs/Chores.md':
      '---\ntags: [Task]\nstatus: in-progress\npriority: high\ndue: 2000-01-01\nrecurrence: FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE\ncontexts: [home]\nprojects:\n  - "[[Release]]"\n  - Allotment\nestimate: 30\n---\n# Chores\n'
  }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chores.md' } } })
  await view.settled()
  for (const chip of ['in-progress', 'high', 'Overdue: 2000-01-01', 'Repeats every 2 weeks, on Monday and Wednesday', 'Not done today', 'home', 'Allotment']) {
    assert.ok(view.find({ type: 'Badge', text: chip }), `${chip}: ${view.summary().join(' | ')}`)
  }
  // Only the property that is no field of a task stays in the list.
  assert.ok(view.find({ type: 'Button', text: 'Properties (1)' }), view.summary().join(' | '))
  await view.press({ type: 'Button', text: 'Properties (1)' })
  assert.deepEqual(view.find({ type: 'KeyValue' })?.props.items, [{ label: 'estimate', value: '30' }])
  await view.press({ type: 'Button', text: 'Release' })
  await view.settled()
  assert.ok(view.find({ type: 'Heading', text: 'Release' }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('speaks the recurrence in Spanish, and shows a rule it does not read as written', async () => {
  const notes: Record<string, string> = {
    'Docs/A.md': '---\ntags: [task]\nrecurrence: FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=15\ncomplete_instances: [2000-01-01]\n---\n# A\n',
    'Docs/B.md': '---\ntags: [task]\nrecurrence: FREQ=WEEKLY;COUNT=3\n---\n# B\n'
  }
  const first = await mount(panel, { host: host([VAULT], notes), locale: 'es', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/A.md' } } })
  await first.settled()
  assert.ok(first.find({ type: 'Badge', text: 'Se repite cada 2 meses, el día 15' }), first.summary().join(' | '))
  assert.ok(first.find({ type: 'Badge', text: 'No hecha hoy' }), first.summary().join(' | '))
  await first.unmount()
  const second = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/B.md' } } })
  await second.settled()
  assert.ok(second.find({ type: 'Badge', text: 'Repeats: FREQ=WEEKLY;COUNT=3' }), second.summary().join(' | '))
  await second.unmount()
})

test('a note that is not a task lists its properties as before, whatever fields it has', async () => {
  const notes: Record<string, string> = {
    'Docs/Plain.md': '---\ntags: [tasks, work]\nstatus: open\npriority: high\ndue: 2000-01-01\nprojects: "[[Release]]"\n---\n# Plain\n'
  }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Plain.md' } } })
  await view.settled()
  assert.ok(view.find({ type: 'Button', text: 'Properties (4)' }), view.summary().join(' | '))
  await view.press({ type: 'Button', text: 'Properties (4)' })
  assert.deepEqual(view.find({ type: 'KeyValue' })?.props.items, [
    { label: 'status', value: 'open' },
    { label: 'priority', value: 'high' },
    { label: 'due', value: '2000-01-01' },
    { label: 'projects', value: 'Release' }
  ])
  assert.equal(view.find({ type: 'Badge', text: 'open' }), null)
  assert.equal(view.find({ type: 'Button', text: 'Release' }), null)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('a status or priority named as an Object.prototype member gets the plain tone and no warning', async () => {
  const notes: Record<string, string> = { 'Docs/A.md': '---\ntags: [task]\nstatus: constructor\npriority: toString\n---\n# A\n' }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/A.md' } } })
  await view.settled()
  assert.ok(view.find({ type: 'Badge', text: 'constructor' }) && view.find({ type: 'Badge', text: 'toString' }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('a project that links to no note is drawn but cannot be pressed, as a link in the text is; one that does is a button', async () => {
  const notes: Record<string, string> = { ...NOTES, 'Docs/A.md': '---\ntags: [task]\nprojects:\n  - "[[Missing]]"\n  - "[[Release]]"\n---\n# A\n' }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/A.md' } } })
  await view.settled()
  assert.equal(view.find({ type: 'Button', text: 'Missing' })?.disabled, true, view.summary().join(' | '))
  assert.notEqual(view.find({ type: 'Button', text: 'Release' })?.disabled, true)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('says several days of the week and of the month as a list, and the singular as one', async () => {
  const notes: Record<string, string> = {
    'Docs/A.md': '---\ntags: [task]\nrecurrence: FREQ=MONTHLY;BYMONTHDAY=1,15\n---\n# A\n',
    'Docs/B.md': '---\ntags: [task]\nrecurrence: FREQ=WEEKLY;BYDAY=MO,WE,FR\n---\n# B\n',
    'Docs/C.md': '---\ntags: [task]\nrecurrence: FREQ=MONTHLY;BYMONTHDAY=15\n---\n# C\n'
  }
  const shown = async (note: string, locale: string): Promise<string> => {
    const view = await mount(panel, { host: host([VAULT], notes), locale, persisted: { plugin: { vault: VAULT, lastNote: note } } })
    await view.settled()
    const found = view.find({ type: 'Badge', text: /^(Repeats|Se repite|반복)/ })
    const summary = view.summary().join(' | ')
    await view.unmount()
    assert.ok(found, summary)
    return String(found.text)
  }
  assert.equal(await shown('Docs/A.md', 'en'), 'Repeats every month, on days 1 and 15')
  assert.equal(await shown('Docs/A.md', 'es'), 'Se repite cada mes, los días 1 y 15')
  assert.equal(await shown('Docs/B.md', 'en'), 'Repeats every week, on Monday, Wednesday and Friday')
  assert.equal(await shown('Docs/C.md', 'es'), 'Se repite cada mes, el día 15')
})

test('says the repeat chip in Japanese with its own separators, and no ASCII comma', async () => {
  const notes: Record<string, string> = {
    'Docs/A.md': '---\ntags: [task]\nrecurrence: FREQ=WEEKLY;BYDAY=MO\n---\n# A\n',
    'Docs/B.md': '---\ntags: [task]\nrecurrence: FREQ=WEEKLY;BYDAY=MO,WE,FR\n---\n# B\n',
    'Docs/C.md': '---\ntags: [task]\nrecurrence: FREQ=MONTHLY;BYMONTHDAY=15\n---\n# C\n',
    'Docs/D.md': '---\ntags: [task]\nrecurrence: FREQ=MONTHLY;BYMONTHDAY=1,15\n---\n# D\n',
    'Docs/E.md': '---\ntags: [task]\nrecurrence: FREQ=WEEKLY;INTERVAL=2;BYDAY=MO\n---\n# E\n'
  }
  const shown = async (note: string): Promise<string> => {
    const view = await mount(panel, { host: host([VAULT], notes), locale: 'ja', persisted: { plugin: { vault: VAULT, lastNote: note } } })
    await view.settled()
    const found = view.find({ type: 'Badge', text: /^繰り返し/ })
    const summary = view.summary().join(' | ')
    await view.unmount()
    assert.ok(found, summary)
    return String(found.text)
  }
  assert.equal(await shown('Docs/A.md'), '繰り返し：毎週 月曜日')
  assert.equal(await shown('Docs/B.md'), '繰り返し：毎週 月曜日・水曜日・金曜日')
  assert.equal(await shown('Docs/C.md'), '繰り返し：毎月 15日')
  assert.equal(await shown('Docs/D.md'), '繰り返し：毎月 1・15日')
  assert.equal(await shown('Docs/E.md'), '繰り返し：2 週間ごと 月曜日')
})

test('English, Spanish and Korean still join the repeat chip with a comma', async () => {
  const notes: Record<string, string> = { 'Docs/B.md': '---\ntags: [task]\nrecurrence: FREQ=WEEKLY;BYDAY=MO,WE,FR\n---\n# B\n' }
  const shown = async (locale: string): Promise<string> => {
    const view = await mount(panel, { host: host([VAULT], notes), locale, persisted: { plugin: { vault: VAULT, lastNote: 'Docs/B.md' } } })
    await view.settled()
    const found = view.find({ type: 'Badge', text: /^(Repeats|Se repite|반복)/ })
    const summary = view.summary().join(' | ')
    await view.unmount()
    assert.ok(found, summary)
    return String(found.text)
  }
  assert.equal(await shown('en'), 'Repeats every week, on Monday, Wednesday and Friday')
  assert.equal(await shown('es'), 'Se repite cada semana, los lunes, miércoles y viernes')
  assert.equal(await shown('ko'), '반복: 매주, 월요일, 수요일, 금요일')
})

test('a day with a time due today says both, from one text of the language', async () => {
  const now = new Date()
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const notes: Record<string, string> = { 'Docs/A.md': `---\ntags: [task]\ndue: ${day}T09:30\n---\n# A\n` }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'es', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/A.md' } } })
  await view.settled()
  assert.ok(view.find({ type: 'Badge', text: 'Vence hoy 09:30' }), view.summary().join(' | '))
  await view.unmount()
})

test('a note named in the text and in the projects, with or without an alias, is listed once under Links', async () => {
  const notes: Record<string, string> = {
    ...NOTES,
    'Docs/A.md': '---\ntags: [task]\nprojects:\n  - "[[Release|Rel]]"\n  - "[[Release]]"\n---\n# A\n\nSee [[Release]].\n'
  }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/A.md' } } })
  await view.settled()
  const summary = view.summary().join(' | ')
  assert.ok(summary.includes('List "Links": 1 item(s)'), summary)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('draws a tree of more items than Orca takes in one Tree, folders loaded as they open', async () => {
  // Four folders of 1,000 notes each, as the worker sends a large vault: 4,004 items, past the
  // 2,000 Orca draws in one Tree.
  const folders = ['00_HOME', '01_INBOX', '02_NOTES', '03_OUTPUTS'].map((folder) => ({
    key: folder,
    label: folder,
    icon: 'folder' as const,
    children: Array.from({ length: 1000 }, (_unused, index) => ({ key: `${folder}/note ${index}.md`, label: `note ${index}`, icon: 'file-text' as const }))
  }))
  const view = await mount(panel, { host: host([VAULT], NOTES, undefined, folders), locale: 'en' })
  const tree = () => view.find({ label: 'Notes tree' })?.props.items as { key: string; hasChildren?: boolean; children?: unknown[] }[] | undefined
  assert.deepEqual(view.warnings, [])
  assert.ok(tree(), view.summary().join(' | '))
  assert.deepEqual(tree()!.map((item) => [item.key, item.hasChildren, item.children]), folders.map((folder) => [folder.key, true, undefined]))
  await view.expand({ label: 'Notes tree' }, '02_NOTES')
  assert.equal(tree()!.find((item) => item.key === '02_NOTES')?.children?.length, 1000)
  assert.deepEqual(view.warnings, [])
  await view.selectItem({ label: 'Notes tree' }, '02_NOTES/note 7.md')
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('expands every folder of a vault past what Orca draws in one Tree, and says some rows are left out', async () => {
  const folders = ['A', 'B', 'C'].map((folder) => ({
    key: folder,
    label: folder,
    icon: 'folder' as const,
    children: Array.from({ length: 1500 }, (_unused, index) => ({ key: `${folder}/note ${index}.md`, label: `note ${index}`, icon: 'file-text' as const }))
  }))
  const view = await mount(panel, { host: host([VAULT], NOTES, undefined, folders), locale: 'en' })
  const count = (items: { children?: unknown[] }[]): number => items.reduce((sum, item) => sum + 1 + count((item.children ?? []) as { children?: unknown[] }[]), 0)
  assert.ok(!view.find({ type: 'Text', text: /Orca draws at most/ }))
  // Expand all opens A whole and B with the 497 rows left; C finds none and stays closed.
  await view.press({ label: 'Expand all folders' })
  assert.deepEqual(view.warnings, [])
  assert.equal(count(view.find({ label: 'Notes tree' })!.props.items as { children?: unknown[] }[]), 2000)
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['A', 'B'])
  assert.ok(view.find({ type: 'Text', text: /Orca draws at most 2000 rows/ }), view.summary().join(' | '))
  // C found no row left: pressing it leaves it closed and changes nothing else.
  await view.expand({ label: 'Notes tree' }, 'C')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['A', 'B'])
  assert.deepEqual(view.find({ label: 'Notes tree' })!.props.expanded, ['A', 'B'])
  assert.ok(view.find({ type: 'Text', text: /Orca draws at most 2000 rows/ }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

/**
 * Opens a folder as a press in Orca does. The test kit keeps its own record of the folders it
 * expanded, apart from the `expanded` the panel gives, and skips a press on a folder it holds
 * open: when it holds one the panel kept closed, it is folded in that record first.
 */
async function pressOpen(view: Awaited<ReturnType<typeof mount>>, key: string): Promise<void> {
  const shown = view.find({ label: 'Notes tree' })!.props.expanded as string[]
  if (view.expandedOf({ label: 'Notes tree' }).includes(key) && !shown.includes(key)) await view.collapse({ label: 'Notes tree' }, key)
  await view.expand({ label: 'Notes tree' }, key)
}

/** A folder of the tree the worker sends, its subfolders first, then notes named `note 0` and on. */
function bigFolder(key: string, count: number, folders: TreeItem[] = []): TreeItem {
  return { key, label: key.split('/').pop()!, icon: 'folder', children: [...folders, ...Array.from({ length: count }, (_unused, index) => ({ key: `${key}/note ${index}.md`, label: `note ${index}`, icon: 'file-text' as const }))] }
}

/** `count` notes on the vault's top level, named `top 0` and on. */
function topNotes(count: number): TreeItem[] {
  return Array.from({ length: count }, (_unused, index) => ({ key: `top ${index}.md`, label: `top ${index}`, icon: 'file-text' as const }))
}

/** Every row the Tree is given, at every level. */
function treeRows(items: readonly TreeItem[]): number {
  return items.reduce((sum, item) => sum + 1 + treeRows(item.children ?? []), 0)
}

const TREE_NOTE = /Orca draws at most 2000 rows/
/** The note when folding a folder would show rows left out, and when only the search reaches them. */
const FOLD_NOTE = /fold folders to see others, or search/
const SEARCH_NOTE = /some are not shown: search to find them/

test('keeps a folder that finds no row closed, changes nothing else, and drops the note once the reason is gone', async () => {
  // A of 5 notes, then B of 1,998: 2,005 rows in all. B open takes every row but A's.
  const items = [bigFolder('A', 5), bigFolder('B', 1998)]
  const view = await mount(panel, { host: host([VAULT], NOTES, undefined, items), locale: 'en' })
  const tree = () => view.find({ label: 'Notes tree' })!
  const note = () => view.find({ type: 'Text', text: TREE_NOTE })
  await pressOpen(view, 'B')
  assert.equal(treeRows(tree().props.items as TreeItem[]), 2000)
  assert.ok(!note(), view.summary().join(' | '))
  // A would take B's rows: it stays closed, B stays whole, and the note says to fold one; twice.
  await pressOpen(view, 'A')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['B'])
  assert.deepEqual(tree().props.expanded, ['B'])
  assert.ok(view.find({ type: 'Text', text: FOLD_NOTE }), view.summary().join(' | '))
  await pressOpen(view, 'A')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['B'])
  assert.ok(note(), view.summary().join(' | '))
  // Collapse all: two rows drawn, nothing hidden, so no note.
  await view.press({ label: 'Collapse all folders' })
  assert.deepEqual(view.persisted.storage['panel.expanded'], [])
  assert.equal(treeRows(tree().props.items as TreeItem[]), 2)
  assert.ok(!note(), view.summary().join(' | '))
  // Refused again, then the filter: what it shows fits, so no note.
  await pressOpen(view, 'B')
  await pressOpen(view, 'A')
  assert.ok(note(), view.summary().join(' | '))
  await view.type({ label: 'Filter notes' }, 'note 1')
  assert.ok(!note(), view.summary().join(' | '))
  // Cleared, the tree is again as it was at the press, and A would still take B's rows.
  await view.type({ label: 'Filter notes' }, '', { replace: true })
  assert.ok(note(), view.summary().join(' | '))
  // Closing B lets A open: no note.
  await view.collapse({ label: 'Notes tree' }, 'B')
  assert.ok(!note(), view.summary().join(' | '))
  assert.deepEqual(view.persisted.storage['panel.expanded'], [])
  // Expand all with B open: A would take B's rows, so it stays closed and the note is back.
  await pressOpen(view, 'B')
  await view.press({ label: 'Expand all folders' })
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['B'])
  assert.deepEqual(tree().props.expanded, ['B'])
  assert.ok(view.find({ type: 'Text', text: FOLD_NOTE }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('drops the note when a change on disk makes room for the folder that found none', async () => {
  const items = [bigFolder('A', 5), bigFolder('B', 1998)]
  const view = await mount(panel, { host: host([VAULT], NOTES, undefined, items), locale: 'en' })
  await pressOpen(view, 'B')
  await pressOpen(view, 'A')
  assert.ok(view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  // Ten notes of B deleted: A would now fit beside B, but stays closed until the person opens it.
  ;(items[1].children as TreeItem[]).splice(-10, 10)
  await view.post('notes.changed', { vault: VAULT })
  assert.ok(!view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['B'])
  await pressOpen(view, 'A')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['B', 'A'])
  assert.deepEqual(view.find({ label: 'Notes tree' })!.props.expanded, ['B', 'A'])
  await view.unmount()
})

test('loses no saved open folder when one finds no row, those saved but not drawn included', async () => {
  // A takes every row left on the top level: B, and Z saved as open, find none.
  const items = [bigFolder('A', 1997), bigFolder('B', 0, [bigFolder('B/X', 3)]), bigFolder('Z', 3)]
  const view = await mount(panel, { host: host([VAULT], NOTES, undefined, items), locale: 'en', persisted: { plugin: { vault: VAULT, expanded: ['B/X', 'Z', 'A'] } } })
  const tree = () => view.find({ label: 'Notes tree' })!
  assert.deepEqual(tree().props.expanded, ['A'])
  assert.ok(view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  await pressOpen(view, 'B')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['B/X', 'Z', 'A'])
  assert.deepEqual(tree().props.expanded, ['A'])
  // Closing A makes room: Z, saved open, is drawn open again, and B then opens with B/X.
  await view.collapse({ label: 'Notes tree' }, 'A')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['B/X', 'Z'])
  assert.deepEqual(tree().props.expanded, ['Z'])
  await pressOpen(view, 'B')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['B/X', 'Z', 'B'])
  assert.deepEqual(tree().props.expanded, ['B', 'B/X', 'Z'])
  assert.ok(!view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  await view.unmount()
})

test('never closes the folder of the open note to make room for another', async () => {
  const items = ['A', 'B', 'C'].map((key) => bigFolder(key, 1500))
  const view = await mount(panel, { host: host([VAULT], { ...NOTES, 'A/note 3.md': '# Three\n' }, undefined, items), locale: 'en' })
  await pressOpen(view, 'A')
  await view.selectItem({ label: 'Notes tree' }, 'A/note 3.md')
  assert.ok(view.find({ type: 'Heading', text: 'Three' }), view.summary().join(' | '))
  await view.press({ type: 'Button', text: '←' })
  const tree = () => view.find({ label: 'Notes tree' })!
  await pressOpen(view, 'B')
  await pressOpen(view, 'C')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['A', 'B'])
  assert.deepEqual(tree().props.expanded, ['A', 'B'])
  assert.equal(tree().props.selected, 'A/note 3.md')
  const a = (tree().props.items as TreeItem[]).find((item) => item.key === 'A')!
  assert.ok(a.children?.some((item) => item.key === 'A/note 3.md'))
  assert.ok(view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('hands exactly 2000 rows over whole, and switches to the open folders at 2001', async () => {
  const exact = await mount(panel, { host: host([VAULT], NOTES, undefined, [bigFolder('A', 1999)]), locale: 'en' })
  assert.equal(treeRows(exact.find({ label: 'Notes tree' })!.props.items as TreeItem[]), 2000)
  await pressOpen(exact, 'A')
  assert.ok(!exact.find({ type: 'Text', text: TREE_NOTE }), exact.summary().join(' | '))
  assert.deepEqual(exact.warnings, [])
  await exact.unmount()
  const over = await mount(panel, { host: host([VAULT], NOTES, undefined, [bigFolder('A', 2000)]), locale: 'en' })
  assert.equal(treeRows(over.find({ label: 'Notes tree' })!.props.items as TreeItem[]), 1)
  await pressOpen(over, 'A')
  assert.equal(treeRows(over.find({ label: 'Notes tree' })!.props.items as TreeItem[]), 2000)
  assert.ok(over.find({ type: 'Text', text: TREE_NOTE }), over.summary().join(' | '))
  assert.deepEqual(over.warnings, [])
  await over.unmount()
})

test('opens one folder of 2,500 notes with the rows that fit, and opens a note of it', async () => {
  const view = await mount(panel, { host: host([VAULT], { ...NOTES, 'Big/note 1998.md': '# Last drawn\n' }, undefined, [bigFolder('Big', 2500)]), locale: 'en' })
  await pressOpen(view, 'Big')
  const big = (view.find({ label: 'Notes tree' })!.props.items as TreeItem[])[0]
  assert.equal(big.children?.length, 1999)
  assert.ok(view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  await view.selectItem({ label: 'Notes tree' }, 'Big/note 1998.md')
  assert.ok(view.find({ type: 'Heading', text: 'Last drawn' }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  await view.unmount()
})

test('opens nested folders one by one in a vault past the limit, and a note three levels down', async () => {
  const items = [bigFolder('N', 0, [bigFolder('N/M', 0, [bigFolder('N/M/O', 2)])]), ...topNotes(1996)]
  const view = await mount(panel, { host: host([VAULT], { ...NOTES, 'N/M/O/note 0.md': '# Deep\n' }, undefined, items), locale: 'en' })
  await pressOpen(view, 'N')
  await pressOpen(view, 'N/M')
  await pressOpen(view, 'N/M/O')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['N', 'N/M', 'N/M/O'])
  assert.deepEqual(view.find({ label: 'Notes tree' })!.props.expanded, ['N', 'N/M', 'N/M/O'])
  await view.selectItem({ label: 'Notes tree' }, 'N/M/O/note 0.md')
  assert.ok(view.find({ type: 'Heading', text: 'Deep' }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('while filtering, a folder that finds no row stays closed and the saved open folders stay as they were', async () => {
  const items = ['A', 'B', 'C'].map((key) => bigFolder(key, 1500))
  const view = await mount(panel, { host: host([VAULT], NOTES, undefined, items), locale: 'en', persisted: { plugin: { vault: VAULT, expanded: ['B'] } } })
  const tree = () => view.find({ label: 'Notes tree' })!
  await view.type({ label: 'Filter notes' }, 'note')
  // Every folder matches: A takes 1,500 rows, B the 497 left, C none.
  assert.deepEqual(tree().props.expanded, ['A', 'B'])
  assert.ok(view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  await pressOpen(view, 'C')
  assert.deepEqual(tree().props.expanded, ['A', 'B'])
  // Folding A gives its rows to B and C; opening A again would take them back, so it is refused.
  await view.collapse({ label: 'Notes tree' }, 'A')
  assert.deepEqual(tree().props.expanded, ['B', 'C'])
  await pressOpen(view, 'A')
  assert.deepEqual(tree().props.expanded, ['B', 'C'])
  assert.ok(view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['B'])
  assert.deepEqual(view.warnings, [])
  await view.unmount()
})

test('refuses a folder above open ones that would close or shorten them, and keeps the open note drawn', async () => {
  const items = ['A', 'B', 'C'].map((key) => bigFolder(key, 1500))
  const view = await mount(panel, { host: host([VAULT], { ...NOTES, 'C/note 3.md': '# Three\n' }, undefined, items), locale: 'en' })
  const tree = () => view.find({ label: 'Notes tree' })!
  const drawnRows = (key: string) => (tree().props.items as TreeItem[]).find((item) => item.key === key)?.children?.length
  await pressOpen(view, 'B')
  await pressOpen(view, 'C')
  assert.deepEqual(tree().props.expanded, ['B', 'C'])
  assert.equal(drawnRows('C'), 497)
  await view.selectItem({ label: 'Notes tree' }, 'C/note 3.md')
  assert.ok(view.find({ type: 'Heading', text: 'Three' }), view.summary().join(' | '))
  await view.press({ type: 'Button', text: '←' })
  // A would take the rows of B and C: refused, twice, and nothing changes.
  await pressOpen(view, 'A')
  await pressOpen(view, 'A')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['B', 'C'])
  assert.deepEqual(tree().props.expanded, ['B', 'C'])
  assert.equal(drawnRows('B'), 1500)
  assert.equal(drawnRows('C'), 497)
  assert.equal(tree().props.selected, 'C/note 3.md')
  assert.ok(view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  // Expand all opens nothing that would take their rows either.
  await view.press({ label: 'Expand all folders' })
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['B', 'C'])
  assert.deepEqual(tree().props.expanded, ['B', 'C'])
  assert.ok(view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  // Once C is closed, A still cannot open: it would take B's rows.
  await view.collapse({ label: 'Notes tree' }, 'C')
  await pressOpen(view, 'A')
  assert.deepEqual(tree().props.expanded, ['B'])
  // Once B is closed too, A opens whole.
  await view.collapse({ label: 'Notes tree' }, 'B')
  await pressOpen(view, 'A')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['A'])
  assert.deepEqual(tree().props.expanded, ['A'])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('opens a folder that fits exactly with no note, and a folder nested in an open one only with rows to spare', async () => {
  const items = [bigFolder('A', 1500), bigFolder('B', 497), bigFolder('C', 5)]
  const view = await mount(panel, { host: host([VAULT], NOTES, undefined, items), locale: 'en' })
  const tree = () => view.find({ label: 'Notes tree' })!
  await pressOpen(view, 'A')
  await pressOpen(view, 'B')
  assert.deepEqual(tree().props.expanded, ['A', 'B'])
  assert.equal(treeRows(tree().props.items as TreeItem[]), 2000)
  assert.ok(!view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  await pressOpen(view, 'C')
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['A', 'B'])
  assert.ok(view.find({ type: 'Text', text: TREE_NOTE }), view.summary().join(' | '))
  await view.unmount()
  // P holds P/X and ten notes; Q below it is open with 1,500 rows. P/X would take Q's rows.
  const nested = [bigFolder('P', 10, [bigFolder('P/X', 600)]), bigFolder('Q', 1500)]
  const inner = await mount(panel, { host: host([VAULT], NOTES, undefined, nested), locale: 'en' })
  const innerTree = () => inner.find({ label: 'Notes tree' })!
  await pressOpen(inner, 'P')
  await pressOpen(inner, 'Q')
  await pressOpen(inner, 'P/X')
  assert.deepEqual(inner.persisted.storage['panel.expanded'], ['P', 'Q'])
  assert.deepEqual(innerTree().props.expanded, ['P', 'Q'])
  assert.ok(inner.find({ type: 'Text', text: TREE_NOTE }), inner.summary().join(' | '))
  // With Q closed, P/X opens with the rows that are free.
  await inner.collapse({ label: 'Notes tree' }, 'Q')
  await pressOpen(inner, 'P/X')
  assert.deepEqual(innerTree().props.expanded, ['P', 'P/X'])
  assert.deepEqual(inner.warnings, [])
  await inner.unmount()
})

test('opens the folders of a root of more than 2,000 notes, and says to search when no fold helps', async () => {
  const items = [bigFolder('Templates', 5), bigFolder('Daily', 5), ...topNotes(2100)]
  const view = await mount(panel, { host: host([VAULT], NOTES, undefined, items), locale: 'en' })
  const tree = () => view.find({ label: 'Notes tree' })!
  const drawnTop = () => (tree().props.items as TreeItem[]).length
  // Nothing is open: the root's notes fill the rows, and only the search reaches the others.
  assert.equal(treeRows(tree().props.items as TreeItem[]), 2000)
  assert.ok(view.find({ type: 'Text', text: SEARCH_NOTE }), view.summary().join(' | '))
  assert.ok(!view.find({ type: 'Text', text: FOLD_NOTE }), view.summary().join(' | '))
  // Templates opens with its five notes, taken from the root's last notes.
  await pressOpen(view, 'Templates')
  assert.deepEqual(tree().props.expanded, ['Templates'])
  assert.equal((tree().props.items as TreeItem[])[0].children?.length, 5)
  assert.equal(drawnTop(), 2 + 1993)
  assert.ok(view.find({ type: 'Text', text: FOLD_NOTE }), view.summary().join(' | '))
  await pressOpen(view, 'Daily')
  assert.deepEqual(tree().props.expanded, ['Templates', 'Daily'])
  assert.equal(drawnTop(), 2 + 1988)
  // Folding them gives the rows back to the root.
  await view.press({ label: 'Collapse all folders' })
  assert.equal(drawnTop(), 2 + 1998)
  assert.ok(view.find({ type: 'Text', text: SEARCH_NOTE }), view.summary().join(' | '))
  // Expand all opens both.
  await view.press({ label: 'Expand all folders' })
  assert.deepEqual(view.persisted.storage['panel.expanded'], ['Templates', 'Daily'])
  assert.deepEqual(tree().props.expanded, ['Templates', 'Daily'])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('opens a folder inside one of 2,500 notes from the rows of its last notes, and gives them back when it folds', async () => {
  const items = [bigFolder('Big', 2500, [bigFolder('Big/Sub', 3)])]
  const view = await mount(panel, { host: host([VAULT], NOTES, undefined, items), locale: 'en' })
  const tree = () => view.find({ label: 'Notes tree' })!
  const big = () => (tree().props.items as TreeItem[])[0]
  await pressOpen(view, 'Big')
  assert.equal(big().children?.length, 1 + 1998)
  // Only Big is open, and folding it shows nothing else: the note says to search.
  assert.ok(view.find({ type: 'Text', text: SEARCH_NOTE }), view.summary().join(' | '))
  await pressOpen(view, 'Big/Sub')
  assert.deepEqual(tree().props.expanded, ['Big', 'Big/Sub'])
  assert.equal(big().children?.[0].children?.length, 3)
  assert.equal(big().children?.length, 1 + 1995)
  assert.equal(treeRows(tree().props.items as TreeItem[]), 2000)
  assert.ok(view.find({ type: 'Text', text: FOLD_NOTE }), view.summary().join(' | '))
  await view.collapse({ label: 'Notes tree' }, 'Big/Sub')
  assert.equal(big().children?.length, 1 + 1998)
  assert.ok(view.find({ type: 'Text', text: SEARCH_NOTE }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('stays within a few passes over the vault on each render after Expand all refused thousands of folders', async () => {
  // 2,100 folders at the root: their rows alone fill the tree, so Expand all opens none.
  const items = Array.from({ length: 2100 }, (_unused, index) => bigFolder(`F${index}`, 1))
  const view = await mount(panel, { host: host([VAULT], NOTES, undefined, items), locale: 'en' })
  treeWork.steps = 0
  await view.press({ label: 'Expand all folders' })
  assert.ok(treeWork.steps <= 20 * treeRows(items), String(treeWork.steps))
  assert.deepEqual(view.persisted.storage['panel.expanded'], [])
  // No fold would make room: the note says to search.
  assert.ok(view.find({ type: 'Text', text: SEARCH_NOTE }), view.summary().join(' | '))
  treeWork.steps = 0
  await view.rerender()
  assert.ok(treeWork.steps <= 10 * treeRows(items), String(treeWork.steps))
  assert.ok(view.find({ type: 'Text', text: SEARCH_NOTE }), view.summary().join(' | '))
  assert.deepEqual(view.warnings, [])
  await view.unmount()
})

const TASKS_NOTE = '# Chores\n\n- [ ] Buy milk\n- [x] Sent the form ✅ 2026-03-01\n- [ ] Water the beds 🔁 every month on the 2nd Tuesday\n- [/] Paint the door\n- [-] Drop the plan\n\n<div align="center">- [ ] Cut from its line\n\n</div>\n'

test('pressing the box of a task asks the worker to tick it with the raw line, and shows the note it wrote', async () => {
  const notes: Record<string, string> = { 'Docs/Chores.md': TASKS_NOTE }
  const ticks: unknown[] = []
  const view = await mount(panel, {
    host: host([VAULT], notes, undefined, DOCS, {
      'notes.tick': (params) => {
        ticks.push(params)
        notes[params.path] = notes[params.path].replace(params.raw, params.done ? '- [x] Buy milk ✅ 2026-03-10' : '- [ ] Sent the form')
        return { done: params.done }
      }
    }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chores.md' } }
  })
  // Only an open task of a mark and a whole line of the file the reader can give has a button; the others keep their box as text.
  assert.equal(view.findAll({ type: 'Button', text: '⬜' }).length, 1)
  assert.equal(view.findAll({ type: 'Button', text: '✅' }).length, 1)
  for (const box of ['🔄', '❌']) assert.equal(view.findAll({ type: 'Button', text: box }).length, 0, box)
  assert.equal(view.findAll({ type: 'Text', text: '⬜' }).length, 2)
  await view.press(view.find({ type: 'Button', text: '⬜' })!)
  assert.deepEqual(ticks, [{ vault: VAULT, path: 'Docs/Chores.md', line: 3, raw: '- [ ] Buy milk', done: true }])
  // The note is read again: the task is done and its box can untick it.
  assert.equal(view.findAll({ type: 'Button', text: '✅' }).length, 2)
  await view.press(view.findAll({ type: 'Button', text: '✅' })[1])
  assert.deepEqual(ticks[1], { vault: VAULT, path: 'Docs/Chores.md', line: 4, raw: '- [x] Sent the form ✅ 2026-03-01', done: false })
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('a task inside a fold is pressed as one outside it, and the fold stays open when the note is read again', async () => {
  const notes: Record<string, string> = { 'Docs/Chores.md': '# Chores\n\n<details>\n<summary>Weekly</summary>\n\n- [ ] Water the beds\n\n</details>\n' }
  const ticks: unknown[] = []
  const view = await mount(panel, {
    host: host([VAULT], notes, undefined, DOCS, {
      'notes.tick': (params) => {
        ticks.push(params)
        notes[params.path] = notes[params.path].replace(params.raw, '- [x] Water the beds ✅ 2026-03-10')
        return { done: params.done }
      }
    }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chores.md' } }
  })
  const fold = () => view.find({ type: 'Collapsible', label: 'Weekly' })
  assert.equal(fold()?.props.open, false)
  await view.toggle({ type: 'Collapsible', label: 'Weekly' })
  assert.equal(fold()?.props.open, true)
  await view.press(view.find({ type: 'Button', text: '⬜' })!)
  assert.deepEqual(ticks, [{ vault: VAULT, path: 'Docs/Chores.md', line: 6, raw: '- [ ] Water the beds', done: true }])
  // The note is read again: the task is done, its box can untick it, and the fold is as the person left it.
  assert.equal(view.findAll({ type: 'Button', text: '✅' }).length, 1)
  assert.equal(fold()?.props.open, true)
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('a refused tick shows why, and reads the note again', async () => {
  const notes: Record<string, string> = { 'Docs/Chores.md': TASKS_NOTE }
  let reads = 0
  const view = await mount(panel, {
    host: host([VAULT], notes, undefined, DOCS, {
      'notes.read': ({ path }) => (reads++, { path, title: 'Chores', text: notes[path] }),
      'notes.tick': () => {
        notes['Docs/Chores.md'] = notes['Docs/Chores.md'].replace('Buy milk', 'Buy oat milk')
        throw hostError('invalid_params', 'task_line_changed')
      }
    }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chores.md' } }
  })
  const before = reads
  await view.press(view.find({ type: 'Button', text: '⬜' })!)
  await view.settled()
  assert.ok(view.find({ text: /That task changed in the note/ }), view.summary().join(' | '))
  assert.ok(reads > before)
  assert.ok(view.find({ text: /Buy oat milk/ }))
  await view.unmount()
})

test('a task with a recurrence the panel shows has no pressable box, even when a comment hides it from the raw line', async () => {
  const notes: Record<string, string> = { 'Docs/Chores.md': '# Chores\n\n- [ ] Water 🔁 every week %%c%%\n- [ ] Plain\n' }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chores.md' } } })
  assert.ok(view.find({ text: /Repeats/ }) || view.find({ text: /every week/ }), view.summary().join(' | '))
  // Only the plain task has a button.
  assert.equal(view.findAll({ type: 'Button', text: '⬜' }).length, 1)
  assert.equal(view.findAll({ type: 'Text', text: '⬜' }).length, 1)
  await view.unmount()
})

test('a task that recurs can be pressed when its rule is read, and not when it is not or it has a field the Tasks plugin acts on', async () => {
  const notes: Record<string, string> = {
    'Docs/Chores.md': [
      '# Chores',
      '',
      '- [ ] Read 🔁 every 2 weeks on Wednesday 📅 2026-12-16',
      '- [ ] Skip 🔁 every month on the 2nd Tuesday 📅 2026-12-08',
      '- [ ] Id 🔁 every week 🆔 abc 📅 2026-12-14',
      '- [ ] Land 🔁 every 2 months 📅 2026-12-31',
      '- [ ] Plain',
      ''
    ].join('\n')
  }
  const ticks: unknown[] = []
  const view = await mount(panel, {
    host: host([VAULT], notes, undefined, DOCS, {
      'notes.tick': (params) => {
        ticks.push(params)
        return { done: params.done }
      }
    }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chores.md' } }
  })
  // The one with a rule that is read and the plain one have a button; the other three keep their box as text.
  assert.equal(view.findAll({ type: 'Button', text: '⬜' }).length, 2, view.summary().join(' | '))
  assert.equal(view.findAll({ type: 'Text', text: '⬜' }).length, 3)
  // The chip of a rule that is not read says so; the others show it as it is.
  assert.equal(view.findAll({ text: /rule not read/ }).length, 2, view.summary().join(' | '))
  assert.ok(view.find({ text: 'Repeats: every 2 weeks on Wednesday' }))
  await view.press(view.findAll({ type: 'Button', text: '⬜' })[0])
  assert.deepEqual(ticks, [{ vault: VAULT, path: 'Docs/Chores.md', line: 3, raw: '- [ ] Read 🔁 every 2 weeks on Wednesday 📅 2026-12-16', done: true }])
  await view.unmount()
})

test('a task with a 🔁 the reader does not take as its rule, several rules, a day twice or a day off the calendar has no pressable box', async () => {
  const notes: Record<string, string> = {
    'Docs/Chores.md': [
      '# Chores',
      '',
      '- [ ] Until 🔁 every week until 2027-01-01 📅 2026-12-14',
      '- [ ] Half 🔁 every 1.5 weeks 📅 2026-12-14',
      '- [ ] Negative 🔁 every -1 weeks 📅 2026-12-14',
      '- [ ] Link 🔁 every week 📅 2026-12-14 [[Release]]',
      '- [ ] Hidden 🔁 every week %%c%% 📅 2026-12-14',
      '- [ ] Twice 🔁 every week 🔁 every day 📅 2026-12-14',
      '- [ ] Days 🔁 every week 📅 2026-12-01 📅 2026-12-14',
      '- [ ] Off 🔁 every week 📅 2026-02-30',
      '- [ ] Fine 🔁 every week 📅 2026-12-14',
      ''
    ].join('\n')
  }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chores.md' } } })
  // Only the last has a button.
  assert.equal(view.findAll({ type: 'Button', text: '⬜' }).length, 1, view.summary().join(' | '))
  assert.equal(view.findAll({ type: 'Text', text: '⬜' }).length, 8)
  // The chip of each of the first five says its rule is not read, where a task is shown with the rule or without one.
  assert.ok(view.findAll({ text: /rule not read/ }).length >= 5, view.summary().join(' | '))
  await view.unmount()
})

test('a press while a tick is in flight is ignored', async () => {
  const notes: Record<string, string> = { 'Docs/Chores.md': '# Chores\n\n- [ ] One\n- [ ] Two\n' }
  const ticks: unknown[] = []
  let release: () => void = () => undefined
  const gate = new Promise<void>((done) => (release = done))
  const view = await mount(panel, {
    host: host([VAULT], notes, undefined, DOCS, {
      'notes.tick': async (params) => {
        ticks.push(params)
        await gate
        return { done: params.done }
      }
    }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chores.md' } }
  })
  const [one, two] = view.findAll({ type: 'Button', text: '⬜' })
  const first = view.press(one)
  await new Promise((done) => setTimeout(done, 30))
  const second = view.press(two)
  await new Promise((done) => setTimeout(done, 30))
  release()
  await Promise.all([first, second])
  assert.equal(ticks.length, 1)
  await view.unmount()
})

test('a note opened while a tick runs is not replaced when the tick ends', async () => {
  const notes: Record<string, string> = { ...NOTES, 'Docs/Chores.md': '# Chores\n\n- [ ] One\n\nSee [[Release]].\n' }
  let release: () => void = () => undefined
  const gate = new Promise<void>((done) => (release = done))
  const view = await mount(panel, {
    host: host([VAULT], notes, undefined, DOCS, {
      'notes.tick': async (params) => {
        await gate
        return { done: params.done }
      }
    }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chores.md' } }
  })
  const ticking = view.press(view.find({ type: 'Button', text: '⬜' })!)
  await new Promise((done) => setTimeout(done, 30))
  // Pressed while the tick is pending, so not awaited: the press settles when the tick does.
  const opening = view.press({ type: 'Button', text: 'Release' })
  await new Promise((done) => setTimeout(done, 60))
  assert.ok(view.find({ type: 'Heading', text: 'Release' }), view.summary().join(' | '))
  release()
  await Promise.all([ticking, opening])
  await view.settled()
  assert.ok(view.find({ type: 'Heading', text: 'Release' }), view.summary().join(' | '))
  assert.equal(view.find({ type: 'Heading', text: 'Chores' }), null)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

const TARGETS = {
  workspaces: [
    { id: 'ws-a', name: 'shed / garden' },
    { id: 'ws-b', name: 'greenhouse' }
  ],
  focused: 'ws-a' as string | null,
  kinds: ['claude', 'codex'],
  running: [{ terminalId: 't1', workspaceId: 'ws-a', workspace: 'shed / garden', agent: 'claude' as string | null, title: 'tidy the notes', state: 'waiting' as const }],
  shellPath: false,
  oldHost: false
}

/** Whether the panel draws a text, a button or a callout holding these words. */
function shows(view: { find(query: { text: RegExp }): unknown }, words: string): boolean {
  return view.find({ text: new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, (char) => `\\${char}`)) }) !== null
}

/** A panel on the note TODO, with a stand-in worker that answers the targets and records every send. */
async function sendView(targets = TARGETS, fails?: string, locale = 'en', kind = '', gate?: Promise<void>) {
  const targetsAsked: unknown[] = []
  const sent: unknown[] = []
  const view = await mount(panel, {
    host: host([VAULT], NOTES, undefined, DOCS, {
      'agents.targets': (params) => (targetsAsked.push(params), targets),
      'agents.send': async (params) => {
        sent.push(params)
        if (gate) await gate
        if (fails) throw hostError('invalid_params', fails)
        return { terminalId: 't9', whole: true }
      }
    }),
    locale,
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md', sendKind: kind } }
  })
  return { view, targetsAsked, sent }
}

test('the note header has a button that sends nothing: it only lists what the note can go to, in two groups', async () => {
  const { view, targetsAsked, sent } = await sendView()
  assert.ok(view.find({ label: 'Send to an agent' }))
  assert.deepEqual(targetsAsked, [])
  await view.press({ label: 'Send to an agent' })
  assert.deepEqual(targetsAsked, [{ vault: VAULT, path: 'Docs/TODO.md' }])
  // Two groups, each under a small-capital head; the selectors' labels are not drawn, so no field out-sizes a head.
  assert.ok(shows(view, 'RUNNING AGENTS') && shows(view, 'NEW AGENT'))
  assert.ok(view.find({ type: 'Separator' }))
  assert.ok(view.find({ type: 'ListItem', text: /tidy the notes/ }))
  assert.ok(shows(view, 'claude in shed / garden'))
  assert.equal(view.find({ label: 'Kind of agent' })?.props.labelHidden, true)
  assert.equal(view.find({ label: 'Workspace' })?.props.labelHidden, true)
  // Small muted labels of the panel's own stand over them, lighter than the group heads.
  assert.equal(view.find({ type: 'Text', text: 'Kind of agent' })?.props.muted, true)
  assert.equal(view.find({ type: 'Text', text: 'Workspace' })?.props.size, 'xs')
  assert.ok(view.find({ type: 'Button', text: 'Start claude' }))
  assert.ok(!shows(view, 'Nothing is sent until you confirm'))
  assert.deepEqual(sent, [])
  // Pressing the button again closes it.
  await view.press({ label: 'Send to an agent' })
  assert.ok(!shows(view, 'RUNNING AGENTS'))
  assert.deepEqual(sent, [])
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('a press on a running agent sends at once, once, and closes the menu with no text', async () => {
  const { view, sent } = await sendView()
  await view.press({ label: 'Send to an agent' })
  await view.press({ type: 'ListItem', text: /tidy the notes/ })
  assert.deepEqual(sent, [{ vault: VAULT, path: 'Docs/TODO.md', target: { kind: 'running', terminalId: 't1', workspaceId: 'ws-a' } }])
  // The menu is gone and says nothing: no confirmation, no result, no error.
  assert.ok(!shows(view, 'RUNNING AGENTS'), view.summary().join(' | '))
  assert.ok(!shows(view, 'sent') && !shows(view, 'typed') && !shows(view, 'Started'))
  assert.equal(view.findAll({ type: 'Callout' }).filter((callout) => callout.props.tone === 'success' || callout.props.tone === 'danger').length, 0)
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('a press on the new agent button sends at once with the kind and workspace shown, and closes the menu with no text', async () => {
  const { view, sent } = await sendView()
  await view.press({ label: 'Send to an agent' })
  await view.select({ label: 'Kind of agent' }, 'codex')
  await view.select({ label: 'Workspace' }, 'ws-b')
  assert.deepEqual(sent, [])
  assert.equal(view.persisted.storage['panel.sendKind'], 'codex')
  await view.press({ type: 'Button', text: 'Start codex' })
  assert.deepEqual(sent, [{ vault: VAULT, path: 'Docs/TODO.md', target: { kind: 'new', agent: 'codex', workspaceId: 'ws-b' } }])
  assert.ok(!shows(view, 'NEW AGENT'))
  assert.equal(view.findAll({ type: 'Callout' }).filter((callout) => callout.props.tone === 'success' || callout.props.tone === 'danger').length, 0)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('while a send is under way another press does nothing', async () => {
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => (release = resolve))
  const { view, sent } = await sendView(TARGETS, undefined, 'en', '', gate)
  await view.press({ label: 'Send to an agent' })
  // Pressed while the send is pending, so not awaited: a press settles when the send does.
  const first = view.press({ type: 'ListItem', text: /tidy the notes/ })
  await new Promise((done) => setTimeout(done, 30))
  // The row and the button are disabled meanwhile, and a press the harness refuses sends nothing either.
  assert.equal(view.find({ type: 'Button', text: 'Start claude' })?.props.disabled, true)
  assert.equal(view.find({ type: 'ListItem', text: /tidy the notes/ })?.props.disabled, true)
  await assert.rejects(() => view.press({ type: 'Button', text: 'Start claude' }), /disabled/)
  assert.equal(sent.length, 1)
  release()
  await first
  await view.settled()
  assert.equal(sent.length, 1)
  assert.ok(!shows(view, 'NEW AGENT'))
  await view.unmount()
})

test('with no focused workspace of this machine, the person picks one before a new agent can be started', async () => {
  const { view, sent } = await sendView({ ...TARGETS, focused: null })
  await view.press({ label: 'Send to an agent' })
  assert.equal(view.find({ type: 'Button', text: 'Start claude' })?.props.disabled, true)
  await view.select({ label: 'Workspace' }, 'ws-b')
  assert.notEqual(view.find({ type: 'Button', text: 'Start claude' })?.props.disabled, true)
  assert.deepEqual(sent, [])
  await view.press({ type: 'Button', text: 'Start claude' })
  assert.deepEqual(sent, [{ vault: VAULT, path: 'Docs/TODO.md', target: { kind: 'new', agent: 'claude', workspaceId: 'ws-b' } }])
  await view.unmount()
})

test('a note whose path a shell acts on says why no running agent is offered', async () => {
  const { view } = await sendView({ ...TARGETS, running: [], shellPath: true })
  await view.press({ label: 'Send to an agent' })
  assert.ok(shows(view, 'No running agent is offered: the path of this note has a character a terminal could act on or that cannot be seen'))
  assert.equal(view.findAll({ type: 'ListItem', text: /tidy the notes/ }).length, 0)
  assert.ok(view.find({ type: 'Button', text: 'Start claude' }))
  await view.unmount()
})

test('a send that failed keeps the menu open with the error, and reads the list again', async () => {
  const { view, targetsAsked, sent } = await sendView(TARGETS, 'agent_gone')
  await view.press({ label: 'Send to an agent' })
  await view.press({ type: 'ListItem', text: /tidy the notes/ })
  assert.equal(sent.length, 1)
  assert.equal(targetsAsked.length, 2)
  assert.ok(shows(view, 'That agent is no longer waiting'), view.summary().join(' | '))
  assert.ok(shows(view, 'RUNNING AGENTS'))
  assert.ok(view.find({ type: 'ListItem', text: /tidy the notes/ }))
  // A launcher that failed has its own text.
  const launcher = await sendView(TARGETS, 'agent_launcher_failed')
  await launcher.view.press({ label: 'Send to an agent' })
  await launcher.view.press({ type: 'ListItem', text: /tidy the notes/ })
  assert.ok(shows(launcher.view, "Orca's launcher could not confirm the line was typed into that agent's terminal. It may have arrived"), launcher.view.summary().join(' | '))
  await launcher.view.unmount()
  await view.unmount()
})

test('the send is for the note it was opened on: another note shows none', async () => {
  const { view } = await sendView()
  await view.press({ label: 'Send to an agent' })
  await view.press({ type: 'ListItem', text: /^Release/ })
  assert.ok(view.find({ type: 'Heading', text: 'Release' }))
  assert.ok(!shows(view, 'Running agents'))
  await view.unmount()
})

test('the send texts exist in every language', async () => {
  for (const [locale, word] of [['es-ES', 'Enviar a un agente'], ['ko-KR', '에이전트에게 보내기'], ['ja-JP', 'エージェントに送る']] as const) {
    const { view } = await sendView(TARGETS, undefined, locale)
    assert.ok(view.find({ label: word }), locale)
    await view.unmount()
  }
})

test('a menu opened for a note of one vault never shows for the note of the same path in another', async () => {
  const other = 'C:\\other'
  const asked: unknown[] = []
  const view = await mount(panel, {
    host: host([VAULT, other], NOTES, undefined, DOCS, { 'agents.targets': (params) => (asked.push(params), TARGETS) }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/TODO.md' } }
  })
  await view.press({ label: 'Send to an agent' })
  assert.ok(shows(view, 'RUNNING AGENTS'))
  await view.press({ label: 'Vaults' })
  await view.press({ label: 'Use other' })
  await view.settled()
  // The same path in the other vault is another note: its header offers the send afresh.
  await view.selectItem({ label: 'Notes tree' }, 'Docs/TODO.md')
  assert.ok(view.find({ type: 'Heading', text: 'TODO' }))
  assert.ok(!shows(view, 'RUNNING AGENTS'), view.summary().join(' | '))
  assert.equal(asked.length, 1)
  await view.press({ label: 'Send to an agent' })
  assert.equal(asked.length, 2)
  assert.deepEqual(asked[1], { vault: other, path: 'Docs/TODO.md' })
  await view.unmount()
})

test('an Orca that cannot list the agents of a workspace says why no running agent is offered', async () => {
  const { view } = await sendView({ ...TARGETS, running: [], oldHost: true })
  await view.press({ label: 'Send to an agent' })
  assert.ok(shows(view, 'this version of Orca cannot list the agents of each workspace'))
  assert.ok(view.find({ type: 'Button', text: 'Start claude' }))
  await view.unmount()
})

test('the kind last picked is the one shown the next time, when it is still offered', async () => {
  const kept = await sendView(TARGETS, undefined, 'en', 'codex')
  await kept.view.press({ label: 'Send to an agent' })
  assert.ok(kept.view.find({ type: 'Button', text: 'Start codex' }))
  await kept.view.unmount()
  // Not offered any more: the first one offered is shown, and the remembered one is left as it was.
  const gone = await sendView({ ...TARGETS, kinds: ['claude'] }, undefined, 'en', 'codex')
  await gone.view.press({ label: 'Send to an agent' })
  assert.ok(gone.view.find({ type: 'Button', text: 'Start claude' }))
  await gone.view.unmount()
})

test('an agent that works says so on its row, and a press sends to it', async () => {
  const working = { ...TARGETS, running: [{ ...TARGETS.running[0], state: 'working' as 'waiting' }] }
  const { view, sent } = await sendView(working)
  await view.press({ label: 'Send to an agent' })
  assert.ok(shows(view, 'claude in shed / garden · working'), view.summary().join(' | '))
  await view.press({ type: 'ListItem', text: /tidy the notes/ })
  assert.equal(sent.length, 1)
  await view.unmount()
})

test('agents of other workspaces of this machine are rows like the rest, with no line about them', async () => {
  const rows: typeof TARGETS.running = [TARGETS.running[0], { terminalId: 't2', workspaceId: 'ws-b', workspace: 'greenhouse', agent: 'codex' as string | null, title: 'water the beds', state: 'done' as 'waiting' }]
  const { view, sent } = await sendView({ ...TARGETS, running: rows })
  await view.press({ label: 'Send to an agent' })
  assert.ok(shows(view, 'codex in greenhouse'))
  assert.ok(!shows(view, 'cannot be written to'))
  await view.press({ type: 'ListItem', text: /water the beds/ })
  assert.deepEqual(sent, [{ vault: VAULT, path: 'Docs/TODO.md', target: { kind: 'running', terminalId: 't2', workspaceId: 'ws-b' } }])
  await view.unmount()
})

test('a new agent that never got its note shows an error in the note\'s header, in every language, and nothing on success', async () => {
  const { view } = await sendView()
  assert.ok(!shows(view, 'started without the note'))
  await view.post('agents.noteNotSent', { vault: VAULT, path: 'Docs/Release.md' })
  assert.ok(!shows(view, 'started without the note'), 'another note')
  await view.post('agents.noteNotSent', { vault: VAULT, path: 'Docs/TODO.md' })
  assert.ok(shows(view, 'The agent may have started without the note'), view.summary().join(' | '))
  // Dismissed with its button.
  await view.press({ label: 'Close' })
  assert.ok(!shows(view, 'started without the note'))
  await view.unmount()
  for (const [locale, word] of [['es-ES', 'se haya iniciado sin la nota'], ['ko-KR', '노트 없이 시작되었을 수'], ['ja-JP', 'ノートなしで起動した可能性']] as const) {
    const other = await sendView(TARGETS, undefined, locale)
    await other.view.post('agents.noteNotSent', { vault: VAULT, path: 'Docs/TODO.md' })
    assert.ok(shows(other.view, word), locale)
    await other.view.unmount()
  }
})

test('the error of one note stays through a send for another, and goes with a send for the same note', async () => {
  const { view } = await sendView()
  await view.post('agents.noteNotSent', { vault: VAULT, path: 'Docs/Release.md' })
  await view.press({ label: 'Send to an agent' })
  await view.press({ type: 'ListItem', text: /tidy the notes/ })
  // The send was for TODO: the error of Release is still there when that note is opened.
  await view.press({ type: 'ListItem', text: /^Release/ })
  assert.ok(view.find({ type: 'Heading', text: 'Release' }))
  assert.ok(shows(view, 'The agent may have started without the note'), view.summary().join(' | '))
  await view.unmount()
  // A send for the same note clears it.
  const same = await sendView()
  await same.view.post('agents.noteNotSent', { vault: VAULT, path: 'Docs/TODO.md' })
  await same.view.press({ label: 'Send to an agent' })
  await same.view.press({ type: 'ListItem', text: /tidy the notes/ })
  assert.ok(!shows(same.view, 'started without the note'))
  await same.view.unmount()
})

// Phase 10: numbered tasks.

test('a numbered task shows its number and can be pressed; one that recurs is pressed only in a list that can be renumbered', async () => {
  const notes: Record<string, string> = {
    'Docs/Chores.md': [
      '# Chores',
      '',
      '1. [ ] Rinse',
      '2. [ ] Fill 🔁 every week 📅 2026-12-14',
      '3. A step',
      '',
      '7. [ ] Stir 🔁 every week 📅 2026-12-14',
      'stray text',
      ''
    ].join('\n')
  }
  const ticks: unknown[] = []
  const view = await mount(panel, {
    host: host([VAULT], notes, undefined, DOCS, {
      'notes.tick': (params) => {
        ticks.push(params)
        return { done: params.done }
      }
    }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chores.md' } }
  })
  // Each number is drawn, the item that is no task with its own and no box.
  for (const marker of ['1.', '2.', '3.', '7.']) assert.ok(view.find({ type: 'Text', text: marker }), `${marker} ${view.summary().join(' | ')}`)
  // Rinse and Fill have a button; Stir recurs in a list a line of text breaks, so its box is text.
  assert.equal(view.findAll({ type: 'Button', text: '⬜' }).length, 2)
  assert.equal(view.findAll({ type: 'Text', text: '⬜' }).length, 1)
  await view.press(view.findAll({ type: 'Button', text: '⬜' })[1])
  assert.deepEqual(ticks, [{ vault: VAULT, path: 'Docs/Chores.md', line: 4, raw: '2. [ ] Fill 🔁 every week 📅 2026-12-14', done: true }])
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

// Phase 9: completing a task note.

const TASK_FRONT = '---\ntags:\n  - task\nstatus: open\ndateModified: 2026-12-01T09:00:00.000+01:00\n---\n'

test('pressing the control of a task note asks the worker with the front matter as shown, and the note read again shows the undo', async () => {
  const notes: Record<string, string> = { 'Docs/Chore.md': `${TASK_FRONT}# Chore\n` }
  const asked: unknown[] = []
  const view = await mount(panel, {
    host: host([VAULT], notes, undefined, DOCS, {
      'notes.completeTask': (params) => {
        asked.push(params)
        notes[params.path] = params.done ? '---\ntags:\n  - task\nstatus: done\ndateModified: 2026-12-10T22:50:49.756+01:00\ncompletedDate: 2026-12-10\n---\n# Chore\n' : `${TASK_FRONT}# Chore\n`
        return { done: params.done }
      }
    }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chore.md' } }
  })
  await view.settled()
  assert.equal(view.find({ type: 'Button', text: 'Reopen: sets the status to open' }), null)
  await view.press({ type: 'Button', text: 'Mark task as done' })
  await view.settled()
  assert.deepEqual(asked, [{ vault: VAULT, path: 'Docs/Chore.md', frontMatter: TASK_FRONT, done: true }])
  // The note is read again: it is done, and the control undoes that.
  assert.ok(view.find({ type: 'Badge', text: 'done' }), view.summary().join(' | '))
  assert.equal(view.find({ type: 'Button', text: 'Mark task as done' }), null)
  await view.press({ type: 'Button', text: 'Reopen: sets the status to open' })
  await view.settled()
  assert.equal((asked[1] as { done: boolean }).done, false)
  assert.equal((asked[1] as { frontMatter: string }).frontMatter, '---\ntags:\n  - task\nstatus: done\ndateModified: 2026-12-10T22:50:49.756+01:00\ncompletedDate: 2026-12-10\n---\n')
  assert.ok(view.find({ type: 'Button', text: 'Mark task as done' }), view.summary().join(' | '))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('a task note in a status of the eight can be completed, and one that recurs, is cancelled, is not a task or is in a shape refused shows no control', async () => {
  const task = (...lines: string[]): string => ['---', 'tags: [task]', ...lines, '---', '# T', ''].join('\n')
  const notes: Record<string, string> = {
    'Docs/Doing.md': task('status: in-progress'),
    'Docs/Recurs.md': task('status: open', 'recurrence: FREQ=WEEKLY;BYDAY=MO'),
    'Docs/Cancelled.md': task('status: cancelled'),
    'Docs/Plain.md': '---\ntags: [note]\nstatus: open\n---\n# T\n',
    'Docs/Quoted.md': task('status: "open"'),
    'Docs/Twice.md': task('status: open', 'status: done'),
    'Docs/Comment.md': task('status: open # soon'),
    'Docs/Crlf.md': task('status: open').replace(/\n/g, '\r\n'),
    'Docs/BodyCrlf.md': task('status: open') + 'body\r\nmore\r\n',
    'Docs/Spaced.md': task('status: open', 'completedDate : 2026-12-01'),
    'Docs/Bom.md': `﻿${task('status: open')}`,
    'Docs/Stamped.md': task('status: open', 'completedDate: 2026-12-01'),
    'Docs/Nothing.md': task('priority: high')
  }
  const shown = async (path: string): Promise<{ complete: boolean; reopen: boolean }> => {
    const view = await mount(panel, { host: host([VAULT], notes), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: path } } })
    await view.settled()
    const result = { complete: view.find({ type: 'Button', text: 'Mark task as done' }) !== null, reopen: view.find({ type: 'Button', text: 'Reopen: sets the status to open' }) !== null }
    await view.unmount()
    return result
  }
  assert.deepEqual(await shown('Docs/Doing.md'), { complete: true, reopen: false })
  for (const name of ['Recurs', 'Cancelled', 'Plain', 'Quoted', 'Twice', 'Comment', 'Crlf', 'BodyCrlf', 'Spaced', 'Bom', 'Stamped', 'Nothing']) {
    assert.deepEqual(await shown(`Docs/${name}.md`), { complete: false, reopen: false }, name)
  }
})

test('a done task note shows the undo, and a refused press shows its code’s text and reads the note again', async () => {
  const notes: Record<string, string> = { 'Docs/Chore.md': '---\ntags: [task]\nstatus: done\ncompletedDate: 2026-12-09\n---\n# Chore\n' }
  let reads = 0
  const view = await mount(panel, {
    host: host([VAULT], notes, undefined, DOCS, {
      'notes.read': ({ path }) => (reads++, { path, title: 'Chore', text: notes[path] }),
      'notes.completeTask': () => {
        notes['Docs/Chore.md'] = '---\ntags: [task]\nstatus: cancelled\n---\n# Chore\n'
        throw hostError('invalid_params', 'tasknote_front_changed')
      }
    }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chore.md' } }
  })
  await view.settled()
  const before = reads
  await view.press({ type: 'Button', text: 'Reopen: sets the status to open' })
  await view.settled()
  assert.ok(view.find({ text: /properties changed on disk/ }), view.summary().join(' | '))
  assert.ok(reads > before)
  // Read again: the note is cancelled now, so no control.
  assert.equal(view.find({ type: 'Button', text: 'Reopen: sets the status to open' }), null)
  assert.ok(view.find({ type: 'Badge', text: 'cancelled' }))
  await view.unmount()
})

test('the control of a task note speaks Spanish', async () => {
  const notes: Record<string, string> = { 'Docs/Chore.md': `${TASK_FRONT}# Chore\n` }
  const view = await mount(panel, { host: host([VAULT], notes), locale: 'es', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chore.md' } } })
  await view.settled()
  assert.ok(view.find({ type: 'Button', text: 'Marcar tarea como hecha' }), view.summary().join(' | '))
  await view.unmount()
})

test('a press while a write is in flight is ignored', async () => {
  const notes: Record<string, string> = { 'Docs/Chore.md': `${TASK_FRONT}# Chore\n` }
  const asked: unknown[] = []
  let release: () => void = () => undefined
  const gate = new Promise<void>((done) => (release = done))
  const view = await mount(panel, {
    host: host([VAULT], notes, undefined, DOCS, {
      'notes.completeTask': async (params) => {
        asked.push(params)
        await gate
        return { done: params.done }
      }
    }),
    locale: 'en',
    persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Chore.md' } }
  })
  await view.settled()
  const first = view.press({ type: 'Button', text: 'Mark task as done' })
  await new Promise((done) => setTimeout(done, 30))
  const second = view.press({ type: 'Button', text: 'Mark task as done' })
  await new Promise((done) => setTimeout(done, 30))
  release()
  await Promise.all([first, second])
  assert.equal(asked.length, 1)
  await view.unmount()
})

// What the panel remembers is kept in the plugin's storage; an earlier version kept it in the runtime's own place.
/** A worker that does not answer the vault list: the start stops after settling what is remembered, which nothing else touches. */
function down(): { vaults: string[] } {
  throw hostError('invalid_params', 'worker_starting')
}

const REMEMBERED: { key: string; old: unknown; stored: unknown }[] = [
  { key: 'vault', old: 'C:\\other', stored: VAULT },
  { key: 'lastNote', old: 'Docs/TODO.md', stored: 'Docs/Release.md' },
  { key: 'steps', old: ['search', 'note:Docs/TODO.md'], stored: ['search', 'note:Docs/Release.md'] },
  { key: 'stepsAt', old: 1, stored: 0 },
  { key: 'recent', old: ['Docs/TODO.md'], stored: ['Docs/Release.md'] },
  { key: 'expanded', old: ['Docs'], stored: ['Other'] },
  { key: 'tagOrder', old: 'az', stored: 'used' },
  { key: 'sectionLines', old: false, stored: true },
  { key: 'propertiesOpen', old: true, stored: false },
  { key: 'sendKind', old: 'codex', stored: 'claude' }
]

for (const { key, old, stored } of REMEMBERED) {
  test(`${key}: kept in the old place and not in the storage, it is copied to the storage once`, async () => {
    const view = await mount(panel, { host: host([], NOTES, down), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Release.md', [key]: old } } })
    await view.settled()
    assert.deepEqual(view.host.data().storage[`panel.${key}`], old, `${key} in the storage`)
    assert.deepEqual(view.persisted.plugin[key], old, 'the old copy is left as it was')
    await view.unmount()
  })

  test(`${key}: found in both places, the storage wins`, async () => {
    const view = await mount(panel, {
      host: host([], NOTES, down, DOCS, {}, { [`panel.${key}`]: stored as never }),
      locale: 'en',
      persisted: { plugin: { vault: 'C:\\other', lastNote: 'Docs/TODO.md', [key]: old } }
    })
    await view.settled()
    assert.deepEqual(view.host.data().storage[`panel.${key}`], stored, `${key} in the storage`)
    await view.unmount()
  })
}

test('every key the panel keeps in the storage starts with panel., which no key of the worker does', async () => {
  const view = await mount(panel, { host: host(), locale: 'en', persisted: { plugin: { vault: VAULT, lastNote: 'Docs/Release.md', tagOrder: 'az' } } })
  await view.settled()
  const keys = Object.keys(view.host.data().storage)
  assert.ok(keys.length >= 3)
  for (const key of keys) assert.ok(key.startsWith('panel.'), key)
  await view.unmount()
})

test('the copy runs once: a value changed after it survives a start that finds the same old copy', async () => {
  const shared = host()
  const options = { host: shared, locale: 'en', persisted: { plugin: { vault: VAULT, tagOrder: 'az' } } }
  const first = await mount(panel, options)
  await first.settled()
  assert.equal(shared.data().storage['panel.tagOrder'], 'az')
  await first.press({ type: 'Button', text: 'Search' })
  await first.settled()
  await first.press({ type: 'Button', text: 'Most used' })
  assert.equal(shared.data().storage['panel.tagOrder'], 'used')
  await first.unmount()
  const second = await mount(panel, options)
  await second.settled()
  assert.equal(shared.data().storage['panel.tagOrder'], 'used', 'the old copy did not come back over it')
  await second.unmount()
})
