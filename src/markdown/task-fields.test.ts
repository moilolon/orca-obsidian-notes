import { assert, test } from 'orca/testing'
import { noteSegments, taskOnLine } from './segments'
import { dueState, fieldsTickable, localDay, moveTaskDays, readTaskFields, ruleNotRead } from './task-fields'

const VS = '️'

test('reads every sign, with and without the variation selector', () => {
  for (const selector of ['', VS]) {
    const sign = (emoji: string) => `${emoji}${selector}`
    assert.deepEqual(readTaskFields(`Pay ${sign('🔺')}`), { priority: 'highest', text: 'Pay' })
    assert.deepEqual(readTaskFields(`Pay ${sign('⏫')}`), { priority: 'high', text: 'Pay' })
    assert.deepEqual(readTaskFields(`Pay ${sign('🔼')}`), { priority: 'medium', text: 'Pay' })
    assert.deepEqual(readTaskFields(`Pay ${sign('🔽')}`), { priority: 'low', text: 'Pay' })
    assert.deepEqual(readTaskFields(`Pay ${sign('⏬')}`), { priority: 'lowest', text: 'Pay' })
    assert.deepEqual(readTaskFields(`Pay ${sign('📅')} 2026-03-04`), { due: '2026-03-04', text: 'Pay' })
    assert.deepEqual(readTaskFields(`Pay ${sign('📅')}2026-03-04`), { due: '2026-03-04', text: 'Pay' })
    assert.deepEqual(readTaskFields(`Pay ${sign('⏳')} 2026-03-02`), { scheduled: '2026-03-02', text: 'Pay' })
    assert.deepEqual(readTaskFields(`Pay ${sign('🛫')} 2026-03-01`), { start: '2026-03-01', text: 'Pay' })
    assert.deepEqual(readTaskFields(`Pay ${sign('✅')} 2026-03-05`), { done: '2026-03-05', text: 'Pay' })
    assert.deepEqual(readTaskFields(`Pay ${sign('🔁')} every 2 weeks on Monday, Friday`), { recurrence: 'every 2 weeks on Monday, Friday', text: 'Pay' })
  }
})

test('reads all the fields of a line, whatever their order', () => {
  assert.deepEqual(readTaskFields('Pay rent 🔁 every month ⏳ 2026-03-01 🛫 2026-02-25 📅 2026-03-04 ⏫'), {
    priority: 'high',
    due: '2026-03-04',
    scheduled: '2026-03-01',
    start: '2026-02-25',
    recurrence: 'every month',
    text: 'Pay rent'
  })
  assert.deepEqual(readTaskFields('Pay ⏫ 📅 2026-03-04 ✅ 2026-03-05'), { priority: 'high', due: '2026-03-04', done: '2026-03-05', text: 'Pay' })
})

test('a sign followed by words, or in code or a link, is text', () => {
  assert.deepEqual(readTaskFields('Pay 📅 2026-03-04 before noon'), { text: 'Pay 📅 2026-03-04 before noon' })
  assert.deepEqual(readTaskFields('⏫ urgent'), { text: '⏫ urgent' })
  assert.deepEqual(readTaskFields('Use `📅 2026-03-04`'), { text: 'Use `📅 2026-03-04`' })
  assert.deepEqual(readTaskFields('See [📅 2026-03-04](https://example.com)'), { text: 'See [📅 2026-03-04](https://example.com)' })
  assert.deepEqual(readTaskFields('See [[Plan ⏫]]'), { text: 'See [[Plan ⏫]]' })
  // The first thing that is not a field stops the read: the due day before it is text.
  assert.deepEqual(readTaskFields('Pay 📅 2026-03-04 then ⏫'), { priority: 'high', text: 'Pay 📅 2026-03-04 then' })
  // Not a day of the calendar: it does not end the read, but gives no chip and stays in the text.
  assert.deepEqual(readTaskFields('Pay 📅 2026-02-30'), { text: 'Pay 📅 2026-02-30' })
  assert.deepEqual(readTaskFields('Pay ⏫ 📅 2026-02-30'), { priority: 'high', text: 'Pay 📅 2026-02-30' })
  assert.deepEqual(readTaskFields('Pay ⏫ 📅 2026-13-01 ✅ 2026-03-05'), { priority: 'high', done: '2026-03-05', text: 'Pay 📅 2026-13-01' })
  assert.deepEqual(readTaskFields('Pay 🔁'), { text: 'Pay 🔁' })
})

test('a due day before a trailing created day, a tag or a block id is still read', () => {
  assert.deepEqual(readTaskFields('Pay 📅 2026-03-04 ➕ 2026-03-01'), { due: '2026-03-04', others: ['created'], text: 'Pay ➕ 2026-03-01' })
  assert.deepEqual(readTaskFields('Pay 📅 2026-03-04 #money'), { due: '2026-03-04', text: 'Pay #money' })
  assert.deepEqual(readTaskFields('Pay #money 📅 2026-03-04 #bills'), { due: '2026-03-04', text: 'Pay #money #bills' })
  assert.deepEqual(readTaskFields('Pay ⏫ 📅 2026-03-04 ^abc-1'), { priority: 'high', due: '2026-03-04', text: 'Pay ^abc-1' })
  assert.deepEqual(readTaskFields('Pay 🔁 every week #money'), { recurrence: 'every week', text: 'Pay #money' })
})

test('the fields with no chip are known, do not stop the read and stay in the text', () => {
  assert.deepEqual(readTaskFields('Pay 📅 2026-03-04 🆔 abc123'), { due: '2026-03-04', others: ['id'], text: 'Pay 🆔 abc123' })
  assert.deepEqual(readTaskFields('Pay ⛔ abc,def ⏫'), { priority: 'high', others: ['dependsOn'], text: 'Pay ⛔ abc,def' })
  assert.deepEqual(readTaskFields('Pay 🏁 delete 📅 2026-03-04'), { due: '2026-03-04', others: ['onCompletion'], text: 'Pay 🏁 delete' })
  assert.deepEqual(readTaskFields('Pay ❌ 2026-03-04'), { others: ['cancelled'], text: 'Pay ❌ 2026-03-04' })
  assert.deepEqual(readTaskFields('Pay ➕ 2026-03-01 ❌ 2026-03-04 🆔 a1').others, ['id', 'cancelled', 'created'])
  assert.deepEqual(readTaskFields('Pay ➕️ 2026-03-01'), { others: ['created'], text: 'Pay ➕️ 2026-03-01' })
})

test('a line with no field gives the text it gave before', () => {
  for (const text of ['Buy milk', 'Buy milk #home', 'See [[Note]] and **bold**', 'Costs 5 ✅ done', 'Level 🔺 up', '#only-a-tag']) {
    assert.deepEqual(readTaskFields(text), { text })
  }
  assert.deepEqual(taskOnLine('- [ ] Buy'), { level: 0, status: 'todo', text: 'Buy' })
  assert.deepEqual(readTaskFields('📅 2026-03-04'), { due: '2026-03-04', text: '' })
})

test('a task line carries its fields as data', () => {
  assert.deepEqual(taskOnLine('  - [x] Pay ⏫ 📅 2026-03-04 ✅ 2026-03-03'), {
    level: 1,
    status: 'done',
    text: 'Pay',
    priority: 'high',
    due: '2026-03-04',
    done: '2026-03-03'
  })
  const [segment] = noteSegments('- [ ] One 📅 2026-03-04\n- [ ] Two\n')
  assert.equal(segment.kind, 'tasks')
  if (segment.kind === 'tasks') assert.deepEqual(segment.items, [
    { level: 0, status: 'todo', text: 'One', due: '2026-03-04', line: 1, raw: '- [ ] One 📅 2026-03-04' },
    { level: 0, status: 'todo', text: 'Two', line: 2, raw: '- [ ] Two' }
  ])
})

test('an open task due before the day is overdue, due on it is today, any other is neither', () => {
  const today = '2026-03-04'
  assert.equal(dueState({ status: 'todo', due: '2026-03-03' }, today), 'overdue')
  assert.equal(dueState({ status: 'doing', due: '2026-01-01' }, today), 'overdue')
  assert.equal(dueState({ status: 'todo', due: today }, today), 'today')
  assert.equal(dueState({ status: 'todo', due: '2026-03-05' }, today), null)
  assert.equal(dueState({ status: 'todo' }, today), null)
  assert.equal(dueState({ status: 'done', due: '2026-03-03' }, today), null)
  assert.equal(dueState({ status: 'done', due: today }, today), null)
  assert.equal(dueState({ status: 'cancelled', due: '2026-03-03' }, today), null)
  assert.equal(dueState({ status: 'todo', due: '2026-03-03' }, ''), null)
})

test('the day is the local one, not the UTC one', () => {
  // Half past eleven at night, local time: west of UTC the UTC date is already the next one. These two
  // cannot fail where local and UTC dates agree; the stub, with no UTC getters, is what catches a UTC reading.
  assert.equal(localDay(new Date(2026, 11, 9, 23, 30)), '2026-12-09')
  assert.equal(localDay(new Date(2026, 0, 1, 0, 5)), '2026-01-01')
  // Only the local getters are read.
  const stub = { getFullYear: () => 2026, getMonth: () => 2, getDate: () => 4 }
  assert.equal(localDay(stub), '2026-03-04')
})

test('moves the days of a task that recurs and leaves every other character', () => {
  const day = '2026-12-10'
  assert.equal(moveTaskDays('Pay 🔁 every week 📅 2026-12-14', day), 'Pay 🔁 every week 📅 2026-12-21')
  assert.equal(moveTaskDays('Pay 🛫 2026-12-10 ⏳ 2026-12-12 📅 2026-12-14 🔁 every week', day), 'Pay 🛫 2026-12-17 ⏳ 2026-12-19 📅 2026-12-21 🔁 every week')
  assert.equal(moveTaskDays('  Net ⏫ 🔁 every week 📆️ 2026-12-14 #garden ', day), '  Net ⏫ 🔁 every week 📆️ 2026-12-21 #garden ')
  assert.equal(moveTaskDays('Pay 🔁 every week ⏳ 2026-12-12', day), 'Pay 🔁 every week ⏳ 2026-12-19')
  assert.equal(moveTaskDays('Pay 🔁 every week', day), 'Pay 🔁 every week')
  // The text of a rule that is not read, and a task that does not recur, are not moved.
  assert.equal(moveTaskDays('Pay 🔁 every month on the 2nd Tuesday 📅 2026-12-14', day), null)
  assert.equal(moveTaskDays('Pay 📅 2026-12-14', day), null)
  // A date in the words is text, and stays.
  assert.equal(moveTaskDays('Pay 📅 2026-12-01 soon 🔁 every day 📅 2026-12-14', day), 'Pay 📅 2026-12-01 soon 🔁 every day 📅 2026-12-15')
})

test('a task that recurs can be ticked with a rule that is read and none of the fields the Tasks plugin acts on', () => {
  const fields = (text: string) => readTaskFields(text)
  assert.equal(fieldsTickable(fields('Pay 📅 2026-12-14')), true)
  assert.equal(fieldsTickable(fields('Pay ➕ 2026-12-01 🆔 a')), true)
  assert.equal(fieldsTickable(fields('Pay 🔁 every week 📅 2026-12-14')), true)
  assert.equal(fieldsTickable(fields('Pay 🔁 every month when done')), true)
  for (const text of ['Pay 🔁 every month on the 2nd Tuesday', 'Pay 🔁 every week 🆔 a', 'Pay 🔁 every week ⛔ a', 'Pay 🔁 every week ➕ 2026-12-01', 'Pay 🔁 every week ❌ 2026-12-01', 'Pay 🔁 every week 🏁 delete', 'Pay 🔁 every 2 months 📅 2026-12-31']) assert.equal(fieldsTickable(fields(text)), false, text)
  assert.equal(ruleNotRead(fields('Pay 🔁 every week on Mon')), true)
  assert.equal(ruleNotRead(fields('Pay 🔁 every week')), false)
  assert.equal(ruleNotRead(fields('Pay')), false)
})
