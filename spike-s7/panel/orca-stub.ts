// Stands in for the `orca` import of the components runtime, so the panel's unchanged state and actions modules can load in a page.
type Atom<T> = { value: T; key?: string }
export function atom<T>(a: unknown, b?: unknown, _c?: unknown): Atom<T> {
  return typeof a === 'string' && arguments.length >= 2 ? { key: a, value: b as T } : { value: a as T }
}
export function derived<T>(fn: () => T): { fn: () => T } { return { fn } }
export const env = { locale: (globalThis as { orca?: { locale?: string } }).orca?.locale ?? 'en-US' }
export const read = <T>(a: Atom<T> | { fn: () => T }): T => ('fn' in a ? a.fn() : a.value)
export const set = <T>(a: Atom<T>, v: T): void => { a.value = v }
export const plugin = { request: (method: string, params: unknown): Promise<any> => (globalThis as any).orca.plugin.request(method, params) }
