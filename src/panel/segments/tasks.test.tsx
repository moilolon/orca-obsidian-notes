import { assert, mount, test } from 'orca/testing'
import { noteSegments } from '../../markdown/segments'
import { TasksView } from './tasks'

const NOTE = [
  '- [ ] Late 📅 2026-03-03',
  '- [ ] Now 📅 2026-03-04',
  '- [ ] Soon 📅 2026-03-05',
  '- [x] Finished 📅 2026-03-03 ✅ 2026-03-04',
  '- [ ] Urgent 🔺',
  '- [ ] Often 🔁 every week ⏳ 2026-03-06 🛫 2026-03-02',
  '- [ ] Plain'
].join('\n')

async function shown(today: string, locale = 'en-US'): Promise<string> {
  const [segment] = noteSegments(NOTE)
  assert.equal(segment.kind, 'tasks')
  if (segment.kind !== 'tasks') throw new Error('no tasks')
  const view = await mount(() => TasksView(segment, today), { locale })
  const summary = JSON.stringify(view.tree())
  assert.deepEqual(view.errors, [])
  await view.unmount()
  return summary
}

test('marks an open task overdue or due today by the day it is given, and a done one neither', async () => {
  const summary = await shown('2026-03-04')
  assert.ok(summary.includes('Overdue: 2026-03-03'), summary)
  assert.ok(summary.includes('Due today'), summary)
  assert.ok(summary.includes('Due 2026-03-05'), summary)
  // The done task keeps its due day, as a plain chip, and shows its done day once.
  assert.ok(summary.includes('Due 2026-03-03'), summary)
  assert.equal(summary.split('Done 2026-03-04').length - 1, 1, summary)
  assert.equal(summary.split('Overdue').length - 1, 1, summary)
})

test('the same note is overdue a day later', async () => {
  const summary = await shown('2026-03-05')
  assert.equal(summary.split('Overdue').length - 1, 2, summary)
  assert.ok(summary.includes('Overdue: 2026-03-04'), summary)
  // What was due the day before is now overdue, and what was due the next day is today's.
  assert.equal(summary.split('Due today').length - 1, 1, summary)
})

test('draws the other fields as chips in the language of Orca, and no chip for a plain task', async () => {
  const summary = await shown('2026-03-04')
  for (const word of ['Highest priority', 'Repeats: every week', 'Scheduled 2026-03-06', 'Starts 2026-03-02']) assert.ok(summary.includes(word), summary)
  assert.ok(!summary.includes('📅'), summary)
  // The plain task's row holds its text and no chip.
  assert.ok(summary.endsWith('"content":"Plain"}}]}]}]}]}'), summary)
  const spanish = await shown('2026-03-04', 'es-ES')
  for (const word of ['Vencida: 2026-03-03', 'Vence hoy', 'Prioridad máxima', 'Se repite: every week']) assert.ok(spanish.includes(word), spanish)
})

// Phase 10: numbered tasks.

const NUMBERED_NOTE = ['1. [ ] Rinse', '2. [ ] Fill 🔁 every week 📅 2026-03-06', '9. [x] Coil ✅ 2026-03-01', '10. Not a task 🔁 here', '    1) [ ] Deep'].join('\n')

test('draws a numbered task with its marker as written before the box, and an item that is no task with its marker and no box or chip', async () => {
  const [segment] = noteSegments(NUMBERED_NOTE)
  assert.equal(segment.kind, 'tasks')
  if (segment.kind !== 'tasks') throw new Error('no tasks')
  const view = await mount(() => TasksView(segment, '2026-03-04'), { locale: 'en-US' })
  for (const marker of ['1.', '2.', '9.', '10.', '1)']) assert.equal(view.findAll({ type: 'Text', text: marker }).length, 1, marker)
  // Three open tasks have a box and the one that is no task none. The recurring one is in a list that cannot be renumbered
  // (9. does not follow 2.), so its box is text; the other two can be pressed.
  assert.equal(view.findAll({ type: 'Text', text: '⬜' }).length, 1)
  assert.equal(view.findAll({ type: 'Button', text: '⬜' }).length, 2)
  assert.equal(view.findAll({ type: 'Button', text: '✅' }).length, 1)
  assert.ok(view.find({ text: /Not a task/ }))
  // The item that is no task has no chip of its own, whatever its text holds.
  assert.equal(view.findAll({ text: /rule not read|Repeats/ }).length, 1)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})
