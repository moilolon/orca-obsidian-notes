/**
 * Orca's own launcher, for the worker: the one command it runs, `plugin open`, to show the panel.
 *
 * No host call shows a plugin's panel, only the CLI does. The command is fixed: this plugin's key
 * and panel are its only arguments, run without a shell, and nothing of a vault or of the person
 * reaches it.
 *
 * @module
 */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** The panel the command shows: the one of `orca-plugin.json`. */
export const PANEL_ID = 'notes'
/** How long the launcher may take before the worker gives up on it. */
const LAUNCHER_TIMEOUT_MS = 10000
/** The plugin's id, which every key of it ends with (`local.notes` in development). */
const KEY_SUFFIX = '.notes'

/** What the launcher needs from the machine: replaced by a stand-in in the tests. */
export type Machine = {
  platform: string
  /** The folder of Orca's resources, where its launcher lives; absent outside Orca. */
  resourcesPath: string | undefined
  env: NodeJS.ProcessEnv
  home: string
  exists(path: string): boolean
  /** Runs a file with arguments and no shell; resolves to what it printed. */
  run(file: string, args: string[], env: NodeJS.ProcessEnv): Promise<string>
}

function run(file: string, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolveRun, rejectRun) => {
    execFile(file, args, { timeout: LAUNCHER_TIMEOUT_MS, windowsHide: true, env, encoding: 'utf8' }, (error, stdout) => {
      if (error) return rejectRun(error)
      resolveRun(String(stdout || ''))
    })
  })
}

export function realMachine(): Machine {
  return {
    platform: process.platform,
    resourcesPath: (process as unknown as { resourcesPath?: string }).resourcesPath,
    env: process.env,
    home: homedir(),
    exists: existsSync,
    run
  }
}

/**
 * Where Orca's launcher is: `bin/orca.exe` under its resources on Windows, `bin/orca` elsewhere.
 * A bare `orca` on Windows is the app itself, which runs as Node and fails; elsewhere it is the
 * fallback when the folder is unknown. Null when Windows has no launcher to run.
 */
export function launcherPath(machine: Pick<Machine, 'platform' | 'resourcesPath' | 'exists'>): string | null {
  const windows = machine.platform === 'win32'
  if (machine.resourcesPath) {
    const path = join(machine.resourcesPath, 'bin', windows ? 'orca.exe' : 'orca')
    if (machine.exists(path)) return path
  }
  return windows ? null : 'orca'
}

/** The environment the launcher runs with: on Windows the worker may lack the folders it finds Orca by. */
export function launcherEnv(machine: Pick<Machine, 'platform' | 'env' | 'home'>): NodeJS.ProcessEnv {
  if (machine.platform !== 'win32') return machine.env
  return {
    ...machine.env,
    APPDATA: machine.env.APPDATA || join(machine.home, 'AppData', 'Roaming'),
    LOCALAPPDATA: machine.env.LOCALAPPDATA || join(machine.home, 'AppData', 'Local')
  }
}

type Listed = { pluginKey: string; isDev?: boolean }

/** The key of this plugin among those `plugin list --json` printed: the development copy first. */
export function pluginKey(output: string): string | null {
  let answer: unknown
  try {
    answer = JSON.parse(output)
  } catch {
    return null
  }
  const result = (answer as { result?: { plugins?: unknown } } | null)?.result
  const listed: unknown = Array.isArray(answer) ? answer : result?.plugins
  const entries = (Array.isArray(listed) ? listed : []).filter(
    (entry): entry is Listed => typeof entry?.pluginKey === 'string' && entry.pluginKey.endsWith(KEY_SUFFIX)
  )
  return (entries.find((entry) => entry.isDev === true) ?? entries[0])?.pluginKey ?? null
}

/** Shows the panel in Orca's right sidebar, opening it if it is closed. Rejects with why it could not. */
export async function openPanel(machine: Machine = realMachine()): Promise<void> {
  const launcher = launcherPath(machine)
  if (!launcher) throw new Error('Orca launcher not found')
  const env = launcherEnv(machine)
  const key = pluginKey(await machine.run(launcher, ['plugin', 'list', '--json'], env))
  if (!key) throw new Error('plugin key not found in the plugin list')
  await machine.run(launcher, ['plugin', 'open', key, `--panel=${PANEL_ID}`, '--json'], env)
}
