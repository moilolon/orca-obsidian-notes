/** A stand-in for `orca.plugin.request` and `orca.storage`, shared by the Node-only and browser drivers. @module */

export function hostError(code, message = code) {
  return Object.assign(new Error(message), { code })
}

/** `requests`: method -> function(params). `storage`: initial key -> value. Records every call. */
export function makeHost({ requests = {}, storage = {}, locale = 'en-US' } = {}) {
  const store = new Map(Object.entries(storage))
  const calls = []
  const host = {
    calls,
    store,
    locale,
    async request(method, params) {
      calls.push({ method, params })
      if (!(method in requests)) throw hostError('unknown_method', method)
      return structuredClone(await requests[method](params))
    },
    async get(key) { return store.get(key) },
    async set(key, value) { store.set(key, value) }
  }
  host.orca = {
    api: 1,
    locale,
    plugin: { request: (m, p) => host.request(m, p) },
    storage: { get: (k) => host.get(k), set: (k, v) => host.set(k, v) },
    on: () => ({ dispose() {} })
  }
  return host
}
