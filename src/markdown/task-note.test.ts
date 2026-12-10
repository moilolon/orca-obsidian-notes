import { assert, test } from 'orca/testing'
import { frontMatterProperties } from './front-matter'
import { completedOn, parseRecurrence, parseTaskDay, taskDayText, taskDueState, taskNote } from './task-note'

function read(front: string) {
  return taskNote(frontMatterProperties(`---\n${front}\n---\nBody`))
}

test('a note is a task when its tags hold task, in any case; one without is not', () => {
  assert.ok(read('tags: [task]'))
  assert.ok(read('tags:\n  - Project\n  - TASK'))
  assert.ok(read('tag: "#task"'))
  assert.equal(read('tags: [tasks, work]'), null)
  assert.equal(read('status: open'), null)
  assert.equal(taskNote([]), null)
})

test('reads each field, and gives none for one that is missing, empty or of another shape', () => {
  const task = read('tags: [task]\nstatus: in-progress\npriority: high\ndue: 2026-03-04\nscheduled: 2026-03-02')!
  assert.equal(task.status, 'in-progress')
  assert.equal(task.priority, 'high')
  assert.deepEqual(task.due, { day: '2026-03-04' })
  assert.deepEqual(task.scheduled, { day: '2026-03-02' })
  assert.deepEqual(task.shown, ['status', 'priority', 'due', 'scheduled'])

  const bare = read('tags: [task]')!
  assert.deepEqual(bare, { completed: [], contexts: [], projects: [], shown: [] })

  const odd = read('tags: [task]\nstatus:\npriority: [high, low]\ndue: soon\nscheduled: 2026-13\nrecurrence:\ncontexts:\nprojects:\ncomplete_instances: later')!
  assert.deepEqual(odd, { completed: [], contexts: [], projects: [], shown: [] })
})

test('every status and priority of the vault is kept as written; none gives no priority', () => {
  for (const status of ['open', 'in-progress', 'done', 'cancelled', 'on-hold', 'planned', 'deferred', 'blocked', 'someday', 'ready']) {
    assert.equal(read(`tags: [task]\nstatus: ${status}`)!.status, status)
  }
  for (const priority of ['highest', 'high', 'medium', 'low', 'lowest']) {
    assert.equal(read(`tags: [task]\npriority: ${priority}`)!.priority, priority)
  }
  const none = read('tags: [task]\npriority: none')!
  assert.equal(none.priority, undefined)
  assert.deepEqual(none.shown, [])
})

test('a day that carries a time keeps both, and its day part is what is compared', () => {
  assert.deepEqual(parseTaskDay('2026-03-04T09:30'), { day: '2026-03-04', time: '09:30' })
  assert.deepEqual(parseTaskDay('2026-03-04 9:05:00'), { day: '2026-03-04', time: '09:05' })
  assert.deepEqual(parseTaskDay('2026-03-04T09:30:00.000Z'), { day: '2026-03-04', time: '09:30' })
  assert.deepEqual(parseTaskDay('2026-03-04'), { day: '2026-03-04' })
  assert.equal(parseTaskDay('04/03/2026'), null)
  assert.equal(taskDayText({ day: '2026-03-04', time: '09:30' }), '2026-03-04 09:30')
  assert.equal(taskDayText({ day: '2026-03-04' }), '2026-03-04')
  assert.deepEqual(read('tags: [task]\ndue: 2026-03-04T09:30')!.due, { day: '2026-03-04', time: '09:30' })
})

test('reads projects as links, with an alias, and as plain text; contexts one by one', () => {
  const task = read('tags: [task]\ncontexts: [home, "@phone"]\nprojects:\n  - "[[Garden shed]]"\n  - "[[Plans/Roof#Felt|The roof]]"\n  - Fence')!
  assert.deepEqual(task.contexts, ['home', '@phone'])
  assert.deepEqual(task.projects, [
    { label: 'Garden shed', target: 'Garden shed' },
    { label: 'The roof', target: 'Plans/Roof' },
    { label: 'Fence' }
  ])
  assert.deepEqual(task.shown, ['contexts', 'projects'])
})

test('says in words what FREQ, INTERVAL, BYDAY and BYMONTHDAY say, with or without a DTSTART', () => {
  assert.deepEqual(parseRecurrence('FREQ=DAILY'), { kind: 'words', frequency: 'DAILY', interval: 1, weekdays: [], monthDays: [] })
  assert.deepEqual(parseRecurrence('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE'), { kind: 'words', frequency: 'WEEKLY', interval: 2, weekdays: ['MO', 'WE'], monthDays: [] })
  assert.deepEqual(parseRecurrence('FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=15'), { kind: 'words', frequency: 'MONTHLY', interval: 2, weekdays: [], monthDays: [15] })
  assert.deepEqual(parseRecurrence('DTSTART:20260301;FREQ=YEARLY'), { kind: 'words', frequency: 'YEARLY', interval: 1, weekdays: [], monthDays: [] })
  assert.deepEqual(parseRecurrence('DTSTART:20260301T090000Z\nRRULE:FREQ=daily;INTERVAL=3'), { kind: 'words', frequency: 'DAILY', interval: 3, weekdays: [], monthDays: [] })
  assert.deepEqual(parseRecurrence('RRULE:FREQ=WEEKLY;BYDAY=FR'), { kind: 'words', frequency: 'WEEKLY', interval: 1, weekdays: ['FR'], monthDays: [] })
})

test('a rule with a part it does not read stays as written', () => {
  for (const rule of ['FREQ=WEEKLY;COUNT=5', 'FREQ=MONTHLY;BYDAY=1MO', 'FREQ=HOURLY', 'FREQ=MONTHLY;BYMONTHDAY=-1', 'INTERVAL=2', 'FREQ=WEEKLY;INTERVAL=0', 'every week', 'FREQ=YEARLY;UNTIL=20271231']) {
    assert.deepEqual(parseRecurrence(rule), { kind: 'raw', rule })
  }
  assert.deepEqual(read('tags: [task]\nrecurrence: "FREQ=DAILY;COUNT=2"')!.recurrence, { kind: 'raw', rule: 'FREQ=DAILY;COUNT=2' })
})

test('tells whether today is among the completed days; only a task that recurs takes the property', () => {
  const task = read('tags: [task]\nrecurrence: FREQ=DAILY\ncomplete_instances:\n  - 2026-03-03\n  - 2026-03-04')!
  assert.deepEqual(task.completed, ['2026-03-03', '2026-03-04'])
  assert.ok(completedOn(task, '2026-03-04'))
  assert.ok(!completedOn(task, '2026-03-05'))
  assert.deepEqual(task.shown, ['recurrence', 'complete_instances'])
  // No recurrence: the property is not drawn, so it stays in the list.
  assert.deepEqual(read('tags: [task]\ncomplete_instances: [2026-03-04]')!.shown, [])
})

test('marks the due day with the day given: overdue, today, a time today; never a done task or one completed today', () => {
  const due = (front: string) => read(`tags: [task]\n${front}`)!
  assert.equal(taskDueState(due('due: 2026-03-03'), '2026-03-04'), 'overdue')
  assert.equal(taskDueState(due('due: 2026-03-04'), '2026-03-04'), 'today')
  assert.equal(taskDueState(due('due: 2026-03-04T23:00'), '2026-03-04'), 'today')
  assert.equal(taskDueState(due('due: 2026-03-05'), '2026-03-04'), null)
  assert.equal(taskDueState(due('status: open\ndue: 2026-03-03'), '2026-03-04'), 'overdue')
  assert.equal(taskDueState(due('status: done\ndue: 2026-03-03'), '2026-03-04'), null)
  assert.equal(taskDueState(due('status: Cancelled\ndue: 2026-03-04'), '2026-03-04'), null)
  assert.equal(taskDueState(due('status: on-hold\ndue: 2026-03-03'), '2026-03-04'), 'overdue')
  assert.equal(taskDueState(due('status: open\ndue: 2026-03-03\nrecurrence: FREQ=DAILY\ncomplete_instances: [2026-03-04]'), '2026-03-04'), null)
  assert.equal(taskDueState(due('status: open\ndue: 2026-03-03\nrecurrence: FREQ=DAILY\ncomplete_instances: [2026-03-02]'), '2026-03-04'), 'overdue')
  assert.equal(taskDueState(due('status: open'), '2026-03-04'), null)
})

test('a list of one, a number and a day the calendar lacks give no chip, and the property stays in the list', () => {
  for (const front of ['status: [open]', 'priority:\n  - high', 'status: 3', 'priority: 2', 'recurrence: 7', 'due: 2026-02-30', 'scheduled: 2026-13-01', 'due: 2026-03-04T25:00']) {
    assert.deepEqual(read(`tags: [task]\n${front}`), { completed: [], contexts: [], projects: [], shown: [] }, front)
  }
  assert.deepEqual(parseTaskDay('2028-02-29'), { day: '2028-02-29' })
  assert.equal(parseTaskDay('2027-02-29'), null)
  assert.equal(parseTaskDay('2026-04-31'), null)
})

test('a DTSTART with a parameter is read past like a plain one; a part given twice is not a rule it reads', () => {
  const words = { kind: 'words', frequency: 'DAILY', interval: 1, weekdays: [], monthDays: [] }
  assert.deepEqual(parseRecurrence('DTSTART;TZID=Europe/Madrid:20260301T090000\nRRULE:FREQ=DAILY'), words)
  assert.deepEqual(parseRecurrence('dtstart;tzid=Europe/Madrid:20260301T090000;FREQ=DAILY'), words)
  assert.deepEqual(parseRecurrence('FREQ=DAILY;FREQ=WEEKLY'), { kind: 'raw', rule: 'FREQ=DAILY;FREQ=WEEKLY' })
})
