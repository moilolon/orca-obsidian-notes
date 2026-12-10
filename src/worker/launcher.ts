/**
 * Orca's own launcher, for the worker: the one command it runs, `plugin open`, to show the panel.
 *
 * No host call shows a plugin's panel, only the CLI does. The command is fixed: `plugin open`
 * with one of this plugin's two keys, `local.notes` (a development folder) or `moilolon.notes`
 * (installed from the catalog), and its panel, run without a shell. The keys are constants, tried
 * in turn (the one that worked first, next time), and nothing of a vault, the panel or the
 * person reaches the arguments. The launcher is the one under Orca's own resources: with none
 * there, nothing runs, and no `orca` of the PATH is tried in its place.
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
/** This plugin's two possible keys: a development folder, and an install from the catalog. */
export const PLUGIN_KEYS = ['local.notes', 'moilolon.notes'] as const
/** The key that worked last, tried first next time; for the life of the worker. */
let workedKey: string | null = null

/** Forgets the key that worked: the tests start from none. */
export function forgetKey(): void {
  workedKey = null
}

/** What the launcher needs from the machine: replaced by a stand-in in the tests. */
export type Machine = {
  platform: string
  /** The folder of Orca's resources, where its launcher lives; absent outside Orca. */
  resourcesPath: string | undefined
  env: NodeJS.ProcessEnv
  home: string
  exists(path: string): boolean
  /** Runs a file with arguments and no shell; resolves to what it printed. */
  run(file: string, args: string[], env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<string>
}

function run(file: string, args: string[], env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<string> {
  return new Promise((resolveRun, rejectRun) => {
    // No `shell`: the arguments reach the launcher as written.
    execFile(file, args, { timeout: LAUNCHER_TIMEOUT_MS, windowsHide: true, env, encoding: 'utf8', signal }, (error, stdout) => {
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
 * Where Orca's launcher is: `bin/orca.exe` under its resources on Windows, `bin/orca` elsewhere,
 * or null when it is not there. There is no fallback: a bare `orca` on Windows is the app itself,
 * and on a Linux desktop it can be an unrelated program.
 */
export function launcherPath(machine: Pick<Machine, 'platform' | 'resourcesPath' | 'exists'>): string | null {
  if (!machine.resourcesPath) return null
  const path = join(machine.resourcesPath, 'bin', machine.platform === 'win32' ? 'orca.exe' : 'orca')
  return machine.exists(path) ? path : null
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

/**
 * Shows the panel in Orca's right sidebar, opening it if it is closed. Rejects with why it could
 * not: no launcher, or every key failed.
 */
export async function openPanel(machine: Machine = realMachine(), signal?: AbortSignal): Promise<void> {
  const launcher = launcherPath(machine)
  if (!launcher) throw new Error('Orca launcher not found under its resources')
  const env = launcherEnv(machine)
  const keys = workedKey ? [workedKey, ...PLUGIN_KEYS.filter((key) => key !== workedKey)] : [...PLUGIN_KEYS]
  const failures: string[] = []
  for (const key of keys) {
    try {
      await machine.run(launcher, ['plugin', 'open', key, `--panel=${PANEL_ID}`, '--json'], env, signal)
      workedKey = key
      return
    } catch (error) {
      failures.push(`${key}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  throw new Error(`plugin open failed (${failures.join('; ')})`)
}
