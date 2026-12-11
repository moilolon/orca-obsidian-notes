/**
 * Fills `host.ts` with Orca's components runtime.
 *
 * `panel.tsx` imports it before anything that creates an atom, and so does a test that reaches the
 * state without the panel: the state makes its atoms when it is first imported, so the host has to
 * be there by then, and imports are evaluated in the order they are written.
 *
 * What the panel remembers is kept in the plugin's storage (`storage:own`) under `panel.` and the
 * atom's key, which no key of the worker's equals. Orca loads those values before the first draw.
 * An earlier version kept them in the runtime's own place, which a page cannot read: each atom
 * also holds that old copy, and `settled` copies it to the storage once, only when the storage
 * has no value of its own (a value found in both is the storage's), and never erases it.
 *
 * @module
 */
import { atom, derived, env, plugin, read, set, shell, storage } from 'orca'
import { fillHost, type Atom, type AtomOptions } from './host'

/** The storage key of a remembered atom: the worker's own keys never start with it. */
function storageKey(key: string): string {
  return `panel.${key}`
}

/** One remembered atom's copy from the old place, run by `settled`. */
const copies: Array<() => Promise<void>> = []

function remembered<T>(key: string, initial: T): Atom<T> {
  const kept = atom(storageKey(key), initial, { persist: 'storage' })
  const old = atom(key, initial, { persist: 'plugin' })
  copies.push(async () => {
    if ((await storage.get(storageKey(key))) !== null) return
    const before = JSON.stringify(read(old))
    // Nothing to carry over, or the person already changed it since the panel opened.
    if (before === JSON.stringify(initial) || JSON.stringify(read(kept)) !== JSON.stringify(initial)) return
    set(kept, read(old))
    await storage.set(storageKey(key), JSON.parse(before))
  })
  return kept as Atom<T>
}

function settled(): Promise<void> {
  return Promise.all(copies.map((copy) => copy().catch(() => undefined))).then(() => undefined)
}

fillHost({
  atom: ((...args: unknown[]) => {
    if (args.length < 2) return atom(args[0])
    const [key, initial, options] = args as [string, unknown, AtomOptions | undefined]
    return options?.persist ? remembered(key, initial) : atom(key, initial)
  }) as never,
  derived,
  read,
  set,
  env,
  settled,
  request: (name, ...rest) => plugin.request(name, ...(rest as [])),
  on: (event, handler) => plugin.on(event, handler),
  openUrl: async (url) => {
    const { opened } = await shell.openExternal(url)
    return { opened }
  }
})
