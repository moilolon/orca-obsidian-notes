/**
 * Completes a task note or undoes that, in the file itself: the front matter lines of TaskNotes' form.
 *
 * It changes up to three lines of the front matter (`status`, `dateModified` when the note has one,
 * `completedDate`) and keeps every other byte, through the guarded write of `tick.ts`. The worker
 * reads the clock and the zone here and hands the pure code (`task-note-edit.ts`) the two texts they
 * give; the pure code decides what a note allows and what its lines become.
 *
 * @module
 */
import { frontMatterBlock } from '../markdown/front-matter'
import { editTaskNote } from '../markdown/task-note-edit'
import { guardedWrite } from './tick'
import { invalid } from './vault-list'

const two = (value: number): string => String(value).padStart(2, '0')

/**
 * The moment as the note keeps it (`YYYY-MM-DDTHH:mm:ss.SSS±HH:MM`) and the local day, for a zone given
 * as minutes east of UTC (the machine's at that moment when none is given: `+00:00` in UTC).
 */
export function localMoment(now: Date, zone: number = -now.getTimezoneOffset()): { moment: string; day: string } {
  const local = new Date(now.getTime() + zone * 60_000)
  const day = `${String(local.getUTCFullYear()).padStart(4, '0')}-${two(local.getUTCMonth() + 1)}-${two(local.getUTCDate())}`
  const time = `${two(local.getUTCHours())}:${two(local.getUTCMinutes())}:${two(local.getUTCSeconds())}.${String(local.getUTCMilliseconds()).padStart(3, '0')}`
  const sign = zone < 0 ? '-' : '+'
  const away = Math.abs(zone)
  return { moment: `${day}T${time}${sign}${two(Math.floor(away / 60))}:${two(away % 60)}`, day }
}

/**
 * Completes (`done`) or undoes the task note at `file`, a real path the guard of `vault-list.ts` has
 * passed. `frontMatter` is the block the panel was shown: the worker writes only when the file still
 * starts with it, and answers an error code, writing nothing, for every shape the contract refuses.
 */
export function completeTaskNote(file: string, frontMatter: string | null, done: boolean, now: Date = new Date(), zone?: number): Promise<void> {
  return guardedWrite(file, (bytes, text) => {
    const block = frontMatterBlock(text)
    if ((frontMatter ?? null) !== block) throw invalid('tasknote_front_changed')
    const { moment, day } = localMoment(now, zone)
    const edited = editTaskNote(block!, done, moment, day)
    if ('refusal' in edited) throw invalid(edited.refusal)
    // Only from the first changed line on: the bytes before it are never touched.
    let same = 0
    while (same < block!.length && same < edited.block.length && block![same] === edited.block[same]) same++
    const from = block!.lastIndexOf('\n', same - 1) + 1
    const tail = bytes.subarray(Buffer.byteLength(block!, 'utf8'))
    return { start: Buffer.byteLength(block!.slice(0, from), 'utf8'), rewritten: Buffer.concat([Buffer.from(edited.block.slice(from), 'utf8'), tail]) }
  })
}
