import { assert, test } from 'orca/testing'
import { join } from 'node:path'
import { launcherEnv, launcherPath, openPanel, pluginKey, type Machine } from './launcher'

const LIST = JSON.stringify({
  ok: true,
  result: {
    plugins: [
      { pluginKey: 'acme.other', isDev: false },
      { pluginKey: 'moilolon.notes', isDev: false },
      { pluginKey: 'local.notes', isDev: true }
    ]
  }
})

/** A machine that records what it was asked to run, with the answers it is given. */
function machine(options: Partial<Machine> & { answers?: (string | Error)[] } = {}) {
  const calls: { file: string; args: string[]; env: NodeJS.ProcessEnv }[] = []
  const answers = [...(options.answers ?? [LIST, '{"ok":true}'])]
  const stand: Machine = {
    platform: 'win32',
    resourcesPath: 'C:\\Orca\\resources',
    env: {},
    home: 'C:\\Users\\person',
    exists: () => true,
    run: async (file, args, env) => {
      calls.push({ file, args, env })
      const answer = answers.shift() ?? ''
      if (answer instanceof Error) throw answer
      return answer
    },
    ...options
  }
  return { stand, calls }
}

test('finds the launcher under the resources of Orca, by platform', () => {
  const present = () => true
  assert.equal(launcherPath({ platform: 'win32', resourcesPath: 'C:\\Orca\\resources', exists: present }), join('C:\\Orca\\resources', 'bin', 'orca.exe'))
  assert.equal(launcherPath({ platform: 'darwin', resourcesPath: '/Orca/resources', exists: present }), join('/Orca/resources', 'bin', 'orca'))
  assert.equal(launcherPath({ platform: 'linux', resourcesPath: '/opt/orca/resources', exists: present }), join('/opt/orca/resources', 'bin', 'orca'))
})

test('without the launcher, only Windows has nothing to run: a bare orca there is the app', () => {
  const absent = () => false
  assert.equal(launcherPath({ platform: 'win32', resourcesPath: 'C:\\Orca\\resources', exists: absent }), null)
  assert.equal(launcherPath({ platform: 'win32', resourcesPath: undefined, exists: absent }), null)
  assert.equal(launcherPath({ platform: 'linux', resourcesPath: '/opt/orca/resources', exists: absent }), 'orca')
  assert.equal(launcherPath({ platform: 'darwin', resourcesPath: undefined, exists: absent }), 'orca')
})

test('puts APPDATA and LOCALAPPDATA back from the home folder on Windows, and keeps those it has', () => {
  const missing = launcherEnv({ platform: 'win32', env: { PATH: 'p' }, home: 'C:\\Users\\person' })
  assert.equal(missing.PATH, 'p')
  assert.equal(missing.APPDATA, join('C:\\Users\\person', 'AppData', 'Roaming'))
  assert.equal(missing.LOCALAPPDATA, join('C:\\Users\\person', 'AppData', 'Local'))
  const present = launcherEnv({ platform: 'win32', env: { APPDATA: 'X', LOCALAPPDATA: 'Y' }, home: 'C:\\Users\\person' })
  assert.equal(present.APPDATA, 'X')
  assert.equal(present.LOCALAPPDATA, 'Y')
  const env = { PATH: 'p' }
  assert.equal(launcherEnv({ platform: 'linux', env, home: '/home/person' }), env)
})

test("takes this plugin's key from the list, the development copy first", () => {
  assert.equal(pluginKey(LIST), 'local.notes')
  assert.equal(pluginKey(JSON.stringify({ ok: true, result: { plugins: [{ pluginKey: 'acme.other' }, { pluginKey: 'moilolon.notes' }] } })), 'moilolon.notes')
  assert.equal(pluginKey(JSON.stringify({ ok: true, result: { plugins: [{ pluginKey: 'acme.other' }, { pluginKey: 'acme.not-it' }] } })), null)
  assert.equal(pluginKey('not json'), null)
  assert.equal(pluginKey('{}'), null)
})

test("runs plugin open with this plugin's key and panel, without a shell and with nothing else", async () => {
  const { stand, calls } = machine()
  await openPanel(stand)
  assert.equal(calls.length, 2)
  const launcher = join('C:\\Orca\\resources', 'bin', 'orca.exe')
  assert.deepEqual(calls.map((call) => call.file), [launcher, launcher])
  assert.deepEqual(calls[0].args, ['plugin', 'list', '--json'])
  assert.deepEqual(calls[1].args, ['plugin', 'open', 'local.notes', '--panel=notes', '--json'])
  assert.ok(calls[1].env.APPDATA?.endsWith(join('AppData', 'Roaming')))
})

test('fails, saying why, when Windows has no launcher, the list has no key or the launcher fails', async () => {
  const none = machine({ exists: () => false })
  await assert.rejects(() => openPanel(none.stand), /launcher not found/)
  assert.equal(none.calls.length, 0)

  const unlisted = machine({ answers: ['{"ok":true,"result":{"plugins":[]}}'] })
  await assert.rejects(() => openPanel(unlisted.stand), /plugin key not found/)
  assert.equal(unlisted.calls.length, 1)

  const broken = machine({ answers: [LIST, new Error('launcher exited with 1')] })
  await assert.rejects(() => openPanel(broken.stand), /launcher exited with 1/)
})
