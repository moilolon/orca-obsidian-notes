// `node --test test/`: the same assertions against two ways of mounting the page.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { findBrowser, launch } from '../harness/browser.mjs'
import { fakeRoot } from '../harness/fake-root.mjs'
import { scenarios } from '../harness/scenarios.mjs'
import { makeHost } from '../harness/standin.mjs'
import { initial, mount, render, textsFor } from '../panel/app.js'

const PAGE = fileURLToPath(new URL('../panel/index.html', import.meta.url))

/** Driver 1: the page's own `mount` on a DOM of our own. No browser. */
async function inFakeDom(scenario) {
  const host = makeHost(scenario)
  const root = fakeRoot()
  await mount(root, host.orca)
  return { host, text: async () => root.text(), press: async (t) => { root.press(t); await new Promise((r) => setTimeout(r, 5)) }, close: async () => {}, issues: [] }
}

let browser
/** Driver 2: the real page in a headless browser. */
async function inBrowser(scenario, theme = 'light') {
  const host = makeHost(scenario)
  const view = await browser.page(PAGE, { host, theme })
  return { host, text: () => view.text(), press: (t) => view.press(t), close: () => view.close(), issues: view.issues }
}

function suite(driver) {
  test('lists the two notes', async () => {
    const view = await driver(scenarios.twoNotes)
    const text = await view.text()
    assert.match(text, /Garden shed.*Winter list/)
    assert.deepEqual(view.host.calls.map((c) => c.method), ['notes.list'])
    assert.deepEqual(view.issues, [])
    await view.close()
  })
  test('pressing a note asks the worker for it and shows it; Back returns', async () => {
    const view = await driver(scenarios.twoNotes)
    await view.press('Garden shed')
    assert.match(await view.text(), /Garden shed Paint the door.*due 2026-02-04/)
    assert.deepEqual(view.host.calls.at(-1), { method: 'notes.read', params: { path: 'Projects/Garden shed.md' } })
    await view.press('Back')
    assert.match(await view.text(), /Winter list/)
    await view.close()
  })
  test('the Tags button changes the view, asks for tags once and is remembered in storage', async () => {
    const view = await driver(scenarios.twoNotes)
    await view.press('Tags')
    assert.match(await view.text(), /#garden 3 #reading 1/)
    await view.press('Notes'); await view.press('Tags')
    assert.equal(view.host.calls.filter((c) => c.method === 'notes.tags').length, 1)
    assert.equal(view.host.store.get('view'), 'tags')
    await view.close()
  })
  test('comes back on the view it was left on', async () => {
    const view = await driver(scenarios.tagsRemembered)
    assert.match(await view.text(), /#garden 3/)
    await view.close()
  })
  test('shows a worker error as text, without throwing', async () => {
    const view = await driver(scenarios.workerError)
    await view.press('Garden shed')
    assert.match(await view.text(), /Could not read: internal/)
    assert.deepEqual(view.issues, [])
    await view.close()
  })
  test('speaks Spanish when Orca does', async () => {
    const view = await driver(scenarios.spanish)
    assert.match(await view.text(), /^Notas Etiquetas/)
    await view.close()
  })
}

describe('pure render (no DOM, no host)', () => {
  test('returns HTML text for a state', () => {
    const html = render({ ...initial(), notes: [{ path: 'a.md', title: 'A <b>' }] }, textsFor('en'))
    assert.ok(html.includes('data-path="a.md"'))
    assert.ok(html.includes('A &lt;b&gt;'), 'escaped')
  })
})
describe('a DOM of our own (node only)', () => suite(inFakeDom))

// Spike S6: the browser is not optional here, and every step has a time limit.
const LIMIT = 90_000
describe('the browser on this machine', { timeout: 120_000 }, () => {
  test('is found, and starts', { timeout: LIMIT }, async () => {
    const path = findBrowser()
    console.log('S6 platform: ' + process.platform + ' ' + process.arch + '  node ' + process.version + '  CHROME_BIN=' + (process.env.CHROME_BIN || '(unset)'))
    console.log('S6 browser found: ' + path)
    assert.ok(path, 'no Chromium browser found')
    const probe = await launch()
    console.log('S6 browser version: ' + probe.version + '  (' + probe.userAgent + ')')
    await probe.close()
  })
  test('check.mjs passes every scenario in both themes (exit 0), and fails a broken one (exit 1)', { timeout: 150_000 }, async () => {
    const run = (args) => new Promise((resolve) => execFile(process.execPath, [fileURLToPath(new URL('../harness/check.mjs', import.meta.url)), ...args], { timeout: 100_000 }, (error, stdout, stderr) => resolve({ code: error ? (error.code ?? 1) : 0, stdout, stderr })))
    const ok = await run([])
    console.log(ok.stdout)
    assert.equal(ok.code, 0, ok.stdout + ok.stderr)
    const bad = await run(['--broken'])
    console.log(bad.stdout)
    assert.equal(bad.code, 1, bad.stdout + bad.stderr)
  })
})

describe('a headless browser', { timeout: 240_000, skip: findBrowser() ? false : 'no browser on this machine' }, () => {
  before(async () => { browser = await launch() }, { timeout: LIMIT })
  after(async () => { await browser.close() }, { timeout: 30_000 })
  suite(inBrowser)
  test('the stand-in blocks what Orca blocks: eval and fetch throw', async () => {
    const view = await inBrowser(scenarios.twoNotes)
    assert.match(await view.text(), /Garden shed/)
    // the tripwire is on `window`: reach it through the page, not through this test's own scope
    const r = await browser.page(PAGE, { host: makeHost(scenarios.twoNotes) })
    const out = await r.evaluate('(() => { const o = []; for (const f of [() => eval("1"), () => new Function("return 1"), () => fetch("https://example.com")]) { try { f(); o.push("allowed") } catch (e) { o.push(e.message) } } return o })()')
    assert.deepEqual(out, ['eval is blocked in an Orca panel', 'new Function is blocked in an Orca panel', 'fetch is blocked in an Orca panel'])
    await r.close(); await view.close()
  })
  test('the theme is on <html> and the variables resolve', async () => {
    const r = await browser.page(PAGE, { host: makeHost(scenarios.twoNotes), theme: 'dark' })
    assert.equal(await r.evaluate('document.documentElement.className'), 'dark')
    assert.equal(await r.evaluate('getComputedStyle(document.body).backgroundColor'), 'rgb(28, 28, 31)')
    await r.close()
  })
})
