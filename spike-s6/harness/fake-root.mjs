/**
 * A DOM of our own, only as big as the page uses: a root with `innerHTML`, a click listener and a
 * way to press a button found by its text. No layout, no CSS, no real events. @module
 */
export function fakeRoot() {
  let html = ''
  const listeners = []
  const dataset = (attrs) => Object.fromEntries([...attrs.matchAll(/data-([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k.replace(/-(\w)/g, (_, c) => c.toUpperCase()), unescape(v)]))
  const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  const plain = (s) => unescape(s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim())
  const root = {
    get innerHTML() { return html },
    set innerHTML(value) { html = value },
    addEventListener(type, fn) { if (type === 'click') listeners.push(fn) },
    text: () => plain(html),
    buttons: () => [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, inner]) => ({ attrs, text: plain(inner), dataset: dataset(attrs) })),
    press(text) {
      const b = root.buttons().find((x) => x.text.includes(text))
      if (!b) throw new Error(`no button with text "${text}" in: ${root.text()}`)
      for (const fn of listeners) fn({ target: { closest: (sel) => (sel === '[data-action]' && 'action' in b.dataset ? { dataset: b.dataset } : null) } })
    }
  }
  return root
}
