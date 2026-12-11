/**
 * Fills `host.ts` with Orca's components runtime.
 *
 * `panel.tsx` imports it before anything that creates an atom, and so does a test that reaches the
 * state without the panel: the state makes its atoms when it is first imported, so the host has to
 * be there by then, and imports are evaluated in the order they are written.
 *
 * @module
 */
import { atom, derived, env, plugin, read, set, shell } from 'orca'
import { fillHost } from './host'

fillHost({
  atom,
  derived,
  read,
  set,
  env,
  request: (name, ...rest) => plugin.request(name, ...(rest as [])),
  on: (event, handler) => plugin.on(event, handler),
  openUrl: async (url) => {
    const { opened } = await shell.openExternal(url)
    return { opened }
  }
})
