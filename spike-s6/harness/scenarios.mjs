/** The scenarios, in the shape of `panel.check.ts`: a name and what the stand-in host answers. Everything invented. @module */
import { hostError } from './standin.mjs'

const NOTES = {
  'Projects/Garden shed.md': { title: 'Garden shed', text: 'Paint the door and order two hinges.', due: '2026-02-04' },
  'Reading/Winter list.md': { title: 'Winter list', text: 'Three novels and one atlas.' }
}
const requests = {
  'notes.list': () => ({ notes: Object.entries(NOTES).map(([path, n]) => ({ path, title: n.title })) }),
  'notes.read': ({ path }) => { if (!(path in NOTES)) throw hostError('invalid_params', 'note_missing'); return NOTES[path] },
  'notes.tags': () => ({ tags: [{ tag: 'garden', count: 3 }, { tag: 'reading', count: 1 }] })
}

export const scenarios = {
  noNotes: { expect: 'No notes yet', requests: { ...requests, 'notes.list': () => ({ notes: [] }) } },
  twoNotes: { expect: 'Garden shed', requests },
  tagsRemembered: { expect: '#garden 3', requests, storage: { view: 'tags' } },
  spanish: { expect: 'Etiquetas', requests, locale: 'es-ES' },
  workerError: { requests: { ...requests, 'notes.read': () => { throw hostError('internal', 'boom') } } }
}
// A scenario that must fail the check: the worker answers with a wrong shape, so the page throws.
export const broken = { brokenAnswer: { requests: { ...requests, 'notes.list': () => ({ notes: [null] }) } } }
