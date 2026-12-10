/** The spike view: a list of notes, a tags view, a note. `render` is pure (state in, HTML text out); `mount` is the glue. @module */

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const TEXTS = {
  en: { notes: 'Notes', tags: 'Tags', back: 'Back', empty: 'No notes yet', due: 'due', error: 'Could not read' },
  es: { notes: 'Notas', tags: 'Etiquetas', back: 'Atrás', empty: 'Aún no hay notas', due: 'vence', error: 'No se pudo leer' }
}
export const textsFor = (locale) => TEXTS[String(locale).slice(0, 2)] || TEXTS.en

export const initial = () => ({ view: 'notes', notes: null, tags: null, note: null, error: null })

const tab = (t, state, view) =>
  `<button class="tab" data-action="view" data-view="${view}" aria-pressed="${state.view === view}">${esc(t[view])}</button>`

/** The page for a state, as HTML text. Pure: no DOM, no host. */
export function render(state, t) {
  const head = `<header><nav aria-label="Views">${tab(t, state, 'notes')}${tab(t, state, 'tags')}</nav></header>`
  let body = ''
  if (state.error) body += `<p class="error" role="alert">${esc(t.error)}: ${esc(state.error)}</p>`
  if (state.view === 'note' && state.note) {
    const n = state.note
    body += `<article><button class="back" data-action="back">← ${esc(t.back)}</button><h1>${esc(n.title)}</h1>` +
      `<p>${esc(n.text)}</p>` +
      (n.due ? `<p><span class="chip due">${esc(t.due)} ${esc(n.due)}</span></p>` : '') + `</article>`
  } else if (state.view === 'tags') {
    body += state.tags
      ? `<ul class="tags">${state.tags.map((x) => `<li><span class="chip">#${esc(x.tag)}</span> ${x.count}</li>`).join('')}</ul>`
      : ''
  } else if (state.notes) {
    body += state.notes.length
      ? `<ul class="notes" aria-label="Notes list">${state.notes.map((n) =>
          `<li><button class="row" data-action="open" data-path="${esc(n.path)}">${esc(n.title)}</button></li>`).join('')}</ul>`
      : `<p class="muted">${esc(t.empty)}</p>`
  }
  return head + `<main>${body}</main>`
}

/** Draws the panel into `root` and wires it to the host (`orca`). Resolves once the first view is drawn. */
export async function mount(root, orca) {
  const t = textsFor(orca.locale)
  let state = initial()
  const set = (patch) => { state = { ...state, ...patch }; root.innerHTML = render(state, t) }
  const actions = {
    async view({ view }) {
      void orca.storage.set('view', view)
      set({ view, error: null })
      if (view === 'tags' && !state.tags) set({ tags: (await orca.plugin.request('notes.tags')).tags })
    },
    async open({ path }) {
      try { set({ view: 'note', note: await orca.plugin.request('notes.read', { path }), error: null }) }
      catch (e) { set({ error: e.code || e.message }) }
    },
    back() { set({ view: 'notes', note: null }) }
  }
  root.addEventListener('click', (event) => {
    const el = event.target.closest('[data-action]')
    if (el) void actions[el.dataset.action](el.dataset)
  })
  set({})
  set({ notes: (await orca.plugin.request('notes.list')).notes })
  const saved = await orca.storage.get('view')
  if (saved === 'tags') await actions.view({ view: 'tags' })
}
