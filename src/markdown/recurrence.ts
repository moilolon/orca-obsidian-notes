/**
 * The repeat rule of a task as Obsidian's Tasks plugin writes it, and the days of the next occurrence.
 *
 * No imports: the panel loads it and the worker reads it too, so both give one answer to whether a
 * rule is read. Only the rules a golden line covers are read (`docs/plan.md`, phase 5); every other
 * answers `null`. It works on calendar days (`YYYY-MM-DD`), never on instants, and never reads the
 * clock: the caller hands in today.
 *
 * @module
 */

/** The days of a task a rule moves. */
export interface RuleDays {
  start?: string
  scheduled?: string
  due?: string
}

type Unit = 'day' | 'week' | 'month' | 'year' | 'weekday'

interface Rule {
  unit: Unit
  /** Every how many units: 1 when the rule has no number. */
  every: number
  /** The days of the week (0 Monday to 6 Sunday) of `every week on …`. */
  weekdays?: number[]
  /** The day of the month of `every month on the …`; `last` is the month's last day. */
  monthDay?: number | 'last'
  whenDone: boolean
}

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const DAY_NAME = WEEKDAYS.join('|')
const UNITS: Record<string, Unit> = { day: 'day', days: 'day', week: 'week', weeks: 'week', month: 'month', months: 'month', year: 'year', years: 'year' }

const PLAIN = /^every (day|week|month|year)$/
const NUMBERED = /^every (\d{1,3}) (days|weeks|months|years)$/
const WEEKDAY = /^every weekday$/
const WEEK_ON = new RegExp(`^every week on (${DAY_NAME})(?:(?:, | and )(${DAY_NAME})|, (${DAY_NAME}), (${DAY_NAME}))?$`)
const WEEKS_ON = new RegExp(`^every (\\d{1,3}) weeks on (${DAY_NAME})$`)
const MONTH_ON = /^every month on the (?:(\d{1,2})(st|nd|rd|th)|(last))$/
const MONTHS_ON = /^every (\d{1,3}) months on the (\d{1,2})(st|nd|rd|th)$/

/** The English ending of an ordinal: 1st, 2nd, 3rd, 4th, 11th, 21st. */
function ending(day: number): string {
  if (day % 100 >= 11 && day % 100 <= 13) return 'th'
  return ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10] ?? 'th'
}

/** A day of the month written as a number and its ending: `15th` is read, `15st` is not. */
function monthDayOf(number: string, suffix: string): number | null {
  const day = Number(number)
  return day >= 1 && day <= 31 && !number.startsWith('0') && ending(day) === suffix ? day : null
}

/**
 * A rule's parts, or null when the rule is not one that is read. `hasDay` says whether the task has
 * a due, scheduled or start day: `every month when done` is read only on a task with none.
 */
function parse(text: string, hasDay: boolean): Rule | null {
  let rule = text.trim().toLowerCase().replace(/\s+/g, ' ')
  const whenDone = rule.endsWith(' when done')
  if (whenDone) rule = rule.slice(0, -' when done'.length)
  const found = (parts: Omit<Rule, 'whenDone'>): Rule => ({ ...parts, whenDone })

  let match = PLAIN.exec(rule)
  if (match) {
    const unit = UNITS[match[1]]
    if (whenDone && unit !== 'week' && !(unit === 'month' && !hasDay)) return null
    return found({ unit, every: 1 })
  }
  match = NUMBERED.exec(rule)
  if (match) {
    const every = Number(match[1])
    const unit = UNITS[match[2]]
    if (every < 2 || (whenDone && unit !== 'day')) return null
    return found({ unit, every })
  }
  if (WEEKDAY.test(rule)) return whenDone ? null : found({ unit: 'weekday', every: 1 })
  match = WEEK_ON.exec(rule)
  if (match) {
    const names = match.slice(1).filter(Boolean)
    if (new Set(names).size !== names.length || (whenDone && names.length !== 1)) return null
    return found({ unit: 'week', every: 1, weekdays: names.map((name) => WEEKDAYS.indexOf(name)) })
  }
  match = WEEKS_ON.exec(rule)
  if (match) {
    const every = Number(match[1])
    return every < 2 || whenDone ? null : found({ unit: 'week', every, weekdays: [WEEKDAYS.indexOf(match[2])] })
  }
  match = MONTH_ON.exec(rule)
  if (match && !whenDone) {
    const monthDay = match[3] ? 'last' : monthDayOf(match[1], match[2])
    return monthDay === null ? null : found({ unit: 'month', every: 1, monthDay })
  }
  match = MONTHS_ON.exec(rule)
  if (match && !whenDone) {
    const every = Number(match[1])
    const monthDay = monthDayOf(match[2], match[3])
    return every < 2 || monthDay === null ? null : found({ unit: 'month', every, monthDay })
  }
  return null
}

/** The day number (days since 1970-01-01) of `YYYY-MM-DD`, or null when it is not a day of the calendar. */
function toNumber(day: string | undefined): number | null {
  const match = day === undefined ? null : /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return null
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])]
  // Years before 1000 are out of the range: such a day is not one to move.
  if (year < 1000) return null
  const real = new Date(Date.UTC(year, month - 1, date))
  if (real.getUTCFullYear() !== year || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== date) return null
  return Math.round(real.getTime() / 86_400_000)
}

/** `YYYY-MM-DD` of a day number, or null past the years of four digits. */
function toDay(number: number): string | null {
  const real = new Date(number * 86_400_000)
  const year = real.getUTCFullYear()
  if (year < 1000 || year > 9999) return null
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${year}-${pad(real.getUTCMonth() + 1)}-${pad(real.getUTCDate())}`
}

/** The parts of a day number. */
function parts(number: number): { year: number; month: number; day: number } {
  const real = new Date(number * 86_400_000)
  return { year: real.getUTCFullYear(), month: real.getUTCMonth(), day: real.getUTCDate() }
}

/** The day number of a year, month (from 0, may run past 11) and day. */
function numberOf(year: number, month: number, day: number): number {
  return Math.round(Date.UTC(year, month, day) / 86_400_000)
}

/** How many days a month has; `month` from 0 and may run past 11. */
function monthLength(year: number, month: number): number {
  return Math.round((Date.UTC(year, month + 1, 1) - Date.UTC(year, month, 1)) / 86_400_000)
}

/** 0 for Monday to 6 for Sunday. */
function weekday(number: number): number {
  return (((number + 3) % 7) + 7) % 7
}

/** The first occurrence of the rule, started on `base`, after it; null when the rule lands on a month that lacks its day. */
function after(rule: Rule, base: number): number | null {
  const { year, month, day } = parts(base)
  switch (rule.unit) {
    case 'day':
      return base + rule.every
    case 'week': {
      if (!rule.weekdays) return base + 7 * rule.every
      // The weeks count from the base day's own, Monday to Sunday.
      const monday = base - weekday(base)
      for (let week = 0; week < 3; week++) {
        const found = rule.weekdays
          .map((name) => monday + 7 * rule.every * week + name)
          .filter((candidate) => candidate > base)
          .sort((a, b) => a - b)[0]
        if (found !== undefined) return found
      }
      return null
    }
    case 'weekday': {
      let next = base + 1
      while (weekday(next) > 4) next++
      return next
    }
    case 'month': {
      if (rule.monthDay === undefined) {
        // From a day the month lacks, a month alone gives its last day; a number gives none.
        const target = month + rule.every
        const length = monthLength(year, target)
        if (day > length) return rule.every === 1 ? numberOf(year, target, length) : null
        return numberOf(year, target, day)
      }
      for (let step = 0; step < 24; step++) {
        const target = month + step * rule.every
        const length = monthLength(year, target)
        const wanted = rule.monthDay === 'last' ? length : rule.monthDay
        if (wanted > length) {
          // `on the 31st` every month skips the month that lacks it; with a number it is not read.
          if (rule.every === 1) continue
          return null
        }
        const found = numberOf(year, target, wanted)
        if (found > base) return found
      }
      return null
    }
    case 'year': {
      const target = year + rule.every
      const length = monthLength(target, month)
      if (day > length) return rule.every === 1 ? numberOf(target, month, length) : null
      return numberOf(target, month, day)
    }
  }
}

/**
 * The days of the next occurrence of a task that repeats by `rule`, or null when the rule is not
 * read or lands on a day that does not exist. The base day is the due day, else the scheduled, else
 * the start one; with `when done`, `today`. The other days keep their gap to the base: with `when
 * done`, to the days the task had. A task with no day gets no day (`{}`).
 */
export function nextDays(rule: string, days: RuleDays, today: string): RuleDays | null {
  const own = [days.due, days.scheduled, days.start].find((day) => day !== undefined)
  const parsed = parse(rule, own !== undefined)
  if (!parsed) return null
  if (own === undefined) return {}
  const origin = toNumber(own)
  const base = parsed.whenDone ? toNumber(today) : origin
  if (origin === null || base === null) return null
  const next = after(parsed, base)
  if (next === null) return null
  const out: RuleDays = {}
  for (const key of ['start', 'scheduled', 'due'] as const) {
    const day = days[key]
    if (day === undefined) continue
    const number = toNumber(day)
    const moved = number === null ? null : toDay(next + (number - origin))
    if (moved === null) return null
    out[key] = moved
  }
  return out
}

/** A day that stands in for today where only whether a rule is read matters: no rule that is read fails on it. */
const ANY_DAY = '2000-01-03'

/** Whether a task with this rule and these days can be ticked: the rule is read and lands on a real day. */
export function ruleRead(rule: string, days: RuleDays): boolean {
  return nextDays(rule, days, ANY_DAY) !== null
}
