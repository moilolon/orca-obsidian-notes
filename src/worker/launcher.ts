/**
 * Orca's own launcher, for the worker: the two commands it runs, `plugin open`, to show the panel,
 * and `terminal send`, to type one line into the terminal of an agent the host does not reach.
 *
 * No host call shows a plugin's panel, only the CLI does. That command is fixed: `plugin open`
 * with one of this plugin's two keys, `local.notes` (a development folder) or `moilolon.notes`
 * (installed from the catalog), and its panel, run without a shell. The keys are constants, tried
 * in turn (the one that worked first, next time), and nothing of a vault, the panel or the
 * person reaches the arguments. The second, `terminal send --terminal <id> --text <line>
 * --enter`, gets the line as one argument and a terminal id from the host's own list, which
 * holds nothing a program could take for a flag. The launcher is the one under Orca's own
 * resources: with none there, nothing runs, and no `orca` of the PATH is tried in its place.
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

/** The variables that point the CLI at another Orca, a paired server: never passed on, in any spelling. */
const PAIRED = ['ORCA_ENVIRONMENT', 'ORCA_PAIRING_CODE']

/**
 * The environment the launcher runs with: the worker's own, with the variables that would aim the
 * CLI at a paired server blanked (the note's path must not leave this machine), and on Windows the
 * folders it finds Orca by, which the worker may lack.
 */
export function launcherEnv(machine: Pick<Machine, 'platform' | 'env' | 'home'>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...machine.env }
  for (const key of Object.keys(env)) if (PAIRED.includes(key.toUpperCase())) env[key] = ''
  for (const key of PAIRED) env[key] = ''
  if (machine.platform !== 'win32') return env
  return {
    ...env,
    APPDATA: env.APPDATA || join(machine.home, 'AppData', 'Roaming'),
    LOCALAPPDATA: env.LOCALAPPDATA || join(machine.home, 'AppData', 'Local')
  }
}

/** The shape of a terminal id the launcher is given: what the host lists, never a flag. */
const TERMINAL_ID = /^[A-Za-z0-9][A-Za-z0-9_:.@-]*$/

/** Why a line did not reach a terminal by the launcher: no launcher, a bad id, a failed or silent command. */
export class LauncherError extends Error {
  /** The launcher answered and said the input was not accepted: the host's `accepted: false`, not a failure to run. */
  refused = false
}

/** Every value of a key named `accepted`, wherever the receipt holds it. */
function acceptedValues(value: unknown, found: unknown[] = [], depth = 0): unknown[] {
  if (typeof value !== 'object' || value === null || depth > 6) return found
  for (const [key, inner] of Object.entries(value)) {
    if (key === 'accepted') found.push(inner)
    else acceptedValues(inner, found, depth + 1)
  }
  return found
}

/**
 * Types `line` into the terminal `terminalId` and presses Enter, by `orca terminal send`: the
 * line is one argument, no shell reads it, and the command is limited in time. Rejects with a
 * `LauncherError` when there is no launcher, the id is not one the host lists, the command exits
 * non-zero or times out, or its JSON is missing or says it did not send.
 */
export async function sendToTerminal(terminalId: string, line: string, machine: Machine = realMachine(), signal?: AbortSignal): Promise<void> {
  if (!TERMINAL_ID.test(terminalId)) throw new LauncherError('terminal id not accepted')
  const launcher = launcherPath(machine)
  if (!launcher) throw new LauncherError('Orca launcher not found under its resources')
  let out: string
  try {
    out = await machine.run(launcher, ['terminal', 'send', '--terminal', terminalId, '--text', line, '--enter', '--json'], launcherEnv(machine), signal)
  } catch (error) {
    // A time-out or a non-zero exit after Orca typed the line looks the same as one before: not told apart.
    throw new LauncherError(`terminal send failed: ${error instanceof Error ? error.message : String(error)}`)
  }
  let answer: unknown
  try {
    answer = JSON.parse(out)
  } catch {
    throw new LauncherError('terminal send answered with no JSON')
  }
  // Only an answer that positively says the input was accepted is a send: `ok: true` and an
  // `accepted: true` in the receipt. `accepted: false` is a refusal, as on the host route; anything
  // else ({}, [], `ok` of another kind, no `accepted`) is not known to have sent.
  const object = typeof answer === 'object' && answer !== null && !Array.isArray(answer) ? (answer as Record<string, unknown>) : null
  if (!object || object.ok !== true || object.error) throw new LauncherError('terminal send reported an error')
  const accepted = acceptedValues(object)
  if (accepted.includes(false)) {
    const refused = new LauncherError('terminal send was refused')
    refused.refused = true
    throw refused
  }
  if (!accepted.includes(true)) throw new LauncherError('terminal send did not say it accepted the input')
}

/** Stands for the machine in the worker's modules: the tests replace `value`. */
export const launcherMachine = { value: realMachine }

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
