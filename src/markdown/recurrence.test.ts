import { assert, test } from 'orca/testing'
import { nextDays, ruleRead } from './recurrence'

const TODAY = '2026-12-10'

/** The next due day of a rule from a due day, or null. */
function next(rule: string, due: string, today = TODAY): string | null {
  return nextDays(rule, { due }, today)?.due ?? null
}

test('plain rules, with and without a number, give the first occurrence after the base day', () => {
  const cases: [string, string, string][] = [
    ['every day', '2026-12-14', '2026-12-15'],
    ['every 3 days', '2026-12-14', '2026-12-17'],
    ['every week', '2026-12-14', '2026-12-21'],
    ['every 2 weeks', '2026-12-14', '2026-12-28'],
    ['every month', '2026-12-14', '2027-01-14'],
    ['every 2 months', '2026-12-14', '2027-02-14'],
    ['every year', '2026-12-14', '2027-12-14'],
    ['every 2 years', '2026-12-14', '2028-12-14'],
    ['every weekday', '2026-12-11', '2026-12-14'],
    ['every weekday', '2026-12-14', '2026-12-15'],
    ['every weekday', '2026-12-12', '2026-12-14']
  ]
  for (const [rule, due, expected] of cases) assert.equal(next(rule, due), expected, `${rule} from ${due}`)
})

test('days of the week: the next one after the base day, and a number of weeks counts from the base day\'s own', () => {
  const cases: [string, string, string][] = [
    ['every week on Monday', '2026-12-14', '2026-12-21'],
    ['every week on Monday', '2026-12-16', '2026-12-21'],
    ['every week on Tuesday, Friday', '2026-12-15', '2026-12-18'],
    ['every week on Tuesday, Friday', '2026-12-18', '2026-12-22'],
    ['every week on Tuesday and Friday', '2026-12-18', '2026-12-22'],
    ['every week on Monday, Wednesday, Friday', '2026-12-14', '2026-12-16'],
    ['every week on Monday, Wednesday, Friday', '2026-12-18', '2026-12-21'],
    ['every 2 weeks on Wednesday', '2026-12-16', '2026-12-30'],
    ['every 2 weeks on Wednesday', '2026-12-14', '2026-12-16'],
    ['every 2 weeks on Monday', '2026-12-16', '2026-12-28']
  ]
  for (const [rule, due, expected] of cases) assert.equal(next(rule, due), expected, `${rule} from ${due}`)
})

test('month ends: a month or a year alone gives the last day, a day of the month skips the months that lack it', () => {
  const cases: [string, string, string | null][] = [
    ['every month', '2027-01-31', '2027-02-28'],
    ['every month', '2027-01-30', '2027-02-28'],
    ['every month', '2028-01-31', '2028-02-29'],
    ['every year', '2028-02-29', '2029-02-28'],
    ['every month on the 15th', '2026-12-15', '2027-01-15'],
    ['every month on the 15th', '2026-12-10', '2026-12-15'],
    ['every month on the 31st', '2027-01-31', '2027-03-31'],
    ['every month on the 30th', '2027-01-30', '2027-03-30'],
    ['every month on the last', '2027-01-31', '2027-02-28'],
    ['every month on the last', '2026-12-10', '2026-12-31'],
    ['every 2 months on the 31st', '2027-01-31', '2027-03-31'],
    ['every 2 months on the 15th', '2026-12-10', '2026-12-15'],
    // A number landing on a month that lacks the day is not read.
    ['every 2 months', '2026-12-31', null],
    ['every 2 months on the 31st', '2026-12-31', null],
    ['every 2 years', '2028-02-29', null]
  ]
  for (const [rule, due, expected] of cases) assert.equal(next(rule, due), expected, `${rule} from ${due}`)
})

test('when done counts from today, and moves the other days with the gap they had to the base', () => {
  assert.equal(next('every week when done', '2026-12-01'), '2026-12-17')
  assert.equal(next('every 2 days when done', '2026-12-01'), '2026-12-12')
  assert.equal(next('every week on Saturday when done', '2026-12-01'), '2026-12-12')
  assert.deepEqual(nextDays('every week when done', { start: '2026-11-28', scheduled: '2026-11-30', due: '2026-12-01' }, TODAY), { start: '2026-12-14', scheduled: '2026-12-16', due: '2026-12-17' })
  // `every month when done` is read on a task with no day, and gives it none.
  assert.deepEqual(nextDays('every month when done', {}, TODAY), {})
  assert.equal(nextDays('every month when done', { due: '2026-12-01' }, TODAY), null)
})

test('the other days move by the same number of days, and a task with no day gets none', () => {
  assert.deepEqual(nextDays('every week', { start: '2026-12-10', scheduled: '2026-12-12', due: '2026-12-14' }, TODAY), { start: '2026-12-17', scheduled: '2026-12-19', due: '2026-12-21' })
  assert.deepEqual(nextDays('every month', { scheduled: '2027-01-29', due: '2027-01-31' }, TODAY), { scheduled: '2027-02-26', due: '2027-02-28' })
  assert.deepEqual(nextDays('every week', { scheduled: '2026-12-12' }, TODAY), { scheduled: '2026-12-19' })
  assert.deepEqual(nextDays('every week', { start: '2026-12-10' }, TODAY), { start: '2026-12-17' })
  assert.deepEqual(nextDays('every week', {}, TODAY), {})
  // A base day in the future is the base all the same.
  assert.equal(next('every day', '2030-01-01'), '2030-01-02')
  // A rule not read stays not read on a task with no day.
  assert.equal(nextDays('every month on the 2nd Tuesday', {}, TODAY), null)
})

test('upper and lower case, and the spaces between the words, read the same', () => {
  for (const rule of ['Every Week', 'EVERY WEEK', 'every   week', ' every week ']) assert.equal(next(rule, '2026-12-14'), '2026-12-21', rule)
  assert.equal(next('Every Week On Tuesday And Friday', '2026-12-18'), '2026-12-22')
  assert.equal(next('every week WHEN DONE', '2026-12-01'), '2026-12-17')
})

test('a rule not read answers so', () => {
  const rules = [
    '',
    'every',
    'weekly',
    'every other day',
    'every 1 week',
    'every 0 days',
    'every 2 weekdays',
    'every weekday when done',
    'every day when done',
    'every 2 weeks when done',
    'every week on Monday and Tuesday when done',
    'every month on the 2nd Tuesday',
    'every month on the last Friday',
    'every month on the last Friday when done',
    'every week on Monday, Tuesday and Friday',
    'every week on Monday, Tuesday, Wednesday, Friday',
    'every week on Monday and Monday',
    'every week on Mon',
    'every week on Monday,Friday',
    'every 2 weeks on Monday, Friday',
    'every 2 weeks on Monday when done',
    'every 2 months on the last',
    'every month on the 15st',
    'every month on the 32nd',
    'every month on the 0th',
    'every month on the 15',
    'every month on 15th',
    'every month on the 15th when done',
    'every week until 2027-01-01',
    'every week for 3 times',
    'every year on the 5th',
    'every day, every week',
    'every 1000 days'
  ]
  for (const rule of rules) {
    assert.equal(nextDays(rule, { due: '2026-12-14' }, TODAY), null, rule)
    assert.equal(ruleRead(rule, { due: '2026-12-14' }), false, rule)
  }
  assert.equal(ruleRead('every week', { due: '2026-12-14' }), true)
  assert.equal(ruleRead('every month when done', {}), true)
  assert.equal(ruleRead('every month when done', { due: '2026-12-14' }), false)
  assert.equal(ruleRead('every 2 months', { due: '2026-12-31' }), false)
})

test('the ordinal ending has to be the right one', () => {
  for (const ending of ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '30th', '31st']) assert.equal(ruleRead(`every month on the ${ending}`, {}), true, ending)
  for (const ending of ['1th', '2st', '3nd', '11st', '12nd', '13rd', '21th', '31th']) assert.equal(ruleRead(`every month on the ${ending}`, {}), false, ending)
})

test('works on calendar days: no day shifts across a month, a year or a leap day', () => {
  assert.equal(next('every day', '2026-12-31'), '2027-01-01')
  assert.equal(next('every day', '2028-02-28'), '2028-02-29')
  assert.equal(next('every day', '2028-02-29'), '2028-03-01')
  assert.equal(next('every week', '2026-12-28'), '2027-01-04')
  assert.equal(next('every year', '2027-02-28'), '2028-02-28')
  assert.equal(next('every weekday', '2026-12-31'), '2027-01-01')
  assert.equal(nextDays('every week', { due: '2026-02-30' }, TODAY), null)
})
