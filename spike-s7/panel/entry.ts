// The panel of spike S7: a .ts entry that loads, unchanged, the reader (src/markdown) and the panel's own state and actions.
import { noteSegments, tickable } from '../../src/markdown/segments'
import { openNote } from '../../src/panel/actions/note'
import { note } from '../../src/panel/state'
import { messagesFor } from '../../src/panel/i18n'
import type { Segment, Task } from '../../src/markdown/types'

declare const orca: { plugin: { request(method: string, params: unknown): Promise<any> } }
const root = document.getElementById('root') as HTMLElement
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)

function draw(segments: Segment[], ticked: Set<number>): string {
  const out: string[] = []
  for (const s of segments) {
    if (s.kind === 'heading') out.push(`<div class="h">${esc(s.text)}</div>`)
    else if (s.kind === 'tasks')
      for (const t of s.items as Task[])
        out.push(`<div class="task"><button data-line="${t.line}" ${tickable(t.raw ?? '') ? '' : 'disabled'}>${(t.status === 'done') !== ticked.has(t.line as number) ? '☑' : '☐'} Tick</button><span>${esc(t.text)}</span></div>`)
    else out.push(`<p>${esc(s.kind === 'markdown' ? s.text : s.kind)}</p>`)
  }
  return out.join('')
}

const ticked = new Set<number>()
await openNote('Garden/Shed.md')
const open = note.value
if (!open) throw new Error('note atom is empty')
const view = (): void => { root.innerHTML = `<div id="title">${esc(open.title)} · ${noteSegments('# x').length} · ${messagesFor('es-ES').noteCount}</div>` + draw(open.segments, ticked) }
view()
root.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest('button[data-line]') as HTMLElement | null
  if (!b) return
  const line = Number(b.dataset.line)
  const task = (open.segments.flatMap((s) => (s.kind === 'tasks' ? s.items : [])) as Task[]).find((t) => t.line === line) as Task
  await orca.plugin.request('notes.tick', { vault: 'v', path: open.path, line, raw: task.raw, done: task.status !== 'done' })
  ticked.add(line)
  view()
})
