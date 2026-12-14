/**
 * The one place the state and the actions take Orca's runtime from: atoms, the worker's requests
 * and posts, the theme and language, the panel's end, and opening a web address. It keeps `orca`
 * out of them, so a test can run them without it.
 *
 * It imports nothing. `components-host.ts` fills it once, before `state.ts` is first imported
 * (`panel.tsx` imports that module first, since a module that creates atoms makes them when it
 * is evaluated); using it before that throws.
 *
 * @module
 */

/** Shaped as Orca's own atoms, so the components runtime's `read` takes them. */
export type ReadonlyAtom<T> = { readonly __orcaAtom: T }
export type Atom<T> = ReadonlyAtom<T> & { readonly __orcaWritable: true }
export type Disposable = { dispose(): void }
/** An atom kept from one session to the next lives under its key, in the plugin's own storage (`storage:own`). */
export type AtomOptions = { persist?: 'storage' }
export type RequestOptions = { timeoutMs?: number }

/** What the runtime gives. */
export type Host = {
  atom: {
    <T>(initial: T): Atom<T>
    <T>(key: string, initial: T, options?: AtomOptions): Atom<T>
  }
  derived: <T>(compute: () => T) => ReadonlyAtom<T>
  read: <T>(atom: ReadonlyAtom<T>) => T
  set: <T>(atom: Atom<T>, value: T) => void
  /** The language and the theme; reading `theme` while drawing follows a switch of it. */
  env: { readonly locale: string; readonly theme: { colorScheme: 'light' | 'dark' } }
  /**
   * Resolves once what the panel remembers is settled: each kept value is read from the storage, or,
   * when the storage has none, copied once from where an earlier version kept it. Never rejects.
   */
  settled: () => Promise<void>
  /** A request to the worker: its name, what it takes and, optionally, how long it may take. Typed in `plugin.ts`. */
  request: (name: string, ...rest: [input?: unknown, options?: RequestOptions]) => Promise<unknown>
  /** What the worker posts to an open panel. */
  on: (event: string, handler: (payload: unknown) => void) => Disposable
  /** Opens an `http`, `https` or `mailto` address in the person's browser. */
  openUrl: (url: string) => Promise<{ opened: boolean }>
}

let filled: Host | null = null
/** Aborts when the panel closes; `startPanel` gives it when the panel starts. */
let ended: AbortSignal | null = null

/** Gives the runtime. Called once by `components-host.ts`, before the state is read. */
export function fillHost(host: Host): void {
  filled = host
}

function runtime(): Host {
  if (!filled) throw new Error('The panel host was not filled before the state was read.')
  return filled
}

export function atom<T>(initial: T): Atom<T>
export function atom<T>(key: string, initial: T, options?: AtomOptions): Atom<T>
export function atom(...args: unknown[]): unknown {
  return (runtime().atom as (...given: unknown[]) => unknown)(...args)
}

export function derived<T>(compute: () => T): ReadonlyAtom<T> {
  return runtime().derived(compute)
}

export function read<T>(from: ReadonlyAtom<T>): T {
  return runtime().read(from)
}

export function set<T>(into: Atom<T>, value: T): void {
  runtime().set(into, value)
}

/** The language and theme, read each time: a language change shows in the next text asked for. */
export const env: Host['env'] = {
  get locale() {
    return runtime().env.locale
  },
  get theme() {
    return runtime().env.theme
  }
}

/** Waits for what the panel remembers to be settled; the panel's start does it before it reads any of it. */
export function whenStored(): Promise<void> {
  return runtime().settled()
}

export function request(name: string, ...rest: [input?: unknown, options?: RequestOptions]): Promise<unknown> {
  return runtime().request(name, ...rest)
}

export function on(event: string, handler: (payload: unknown) => void): Disposable {
  return runtime().on(event, handler)
}

export function openUrl(url: string): Promise<{ opened: boolean }> {
  return runtime().openUrl(url)
}

/** The panel's end as a signal: `startPanel` gives it when the panel starts. */
export function bindPanelEnd(signal: AbortSignal): void {
  ended = signal
}

/** Aborts when the panel closes; null before the panel started. */
export function panelEnd(): AbortSignal | null {
  return ended
}
