// `orca plugin check` renders the panel once per scenario, with the worker on a fresh host.
import { defineCheck } from 'orca/testing'
import { fileURLToPath } from 'node:url'

/** The invented vault of `src/panel/fixtures/vault/`: a folder on disk, reached from this file so it works wherever the plugin is. */
const VAULT = fileURLToPath(new URL('./fixtures/vault', import.meta.url))

/** A second invented vault, `src/panel/fixtures/markdown/`: one note that holds every kind of Markdown, apart so the scenarios of the first never read it. */
const MARKDOWN = fileURLToPath(new URL('./fixtures/markdown', import.meta.url))

/**
 * The day the scenarios share, so a task due "today" is the same in every run: the panel reads
 * the clock when it opens a note, and `new Date()` with no argument answers this noon.
 */
const DAY = [2026, 2, 4, 12] as const
const RealDate = Date
class FixedDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(...DAY)
    else super(...(args as [number]))
  }

  static override now(): number {
    return new RealDate(...DAY).getTime()
  }
}
globalThis.Date = FixedDate as DateConstructor

export default defineCheck({
  noVault: {},
  missingVault: { storage: { vaults: ['C:\\does-not-exist'] } },
  taskFields: { storage: { vaults: [VAULT] }, persisted: { plugin: { vault: VAULT, lastNote: 'Projects/Garden shed.md' } } },
  taskNote: { storage: { vaults: [VAULT] }, persisted: { plugin: { vault: VAULT, lastNote: 'Projects/Water the beds.md' } } },
  taskNoteComplete: { storage: { vaults: [VAULT] }, persisted: { plugin: { vault: VAULT, lastNote: 'Projects/Paint the door.md' } } },
  numberedTasks: { storage: { vaults: [VAULT] }, persisted: { plugin: { vault: VAULT, lastNote: 'Projects/Numbered work.md' } } },
  tasksInBlocks: { storage: { vaults: [VAULT] }, persisted: { plugin: { vault: VAULT, lastNote: 'Projects/Tasks in blocks.md' } } },
  noSectionLines: { storage: { vaults: [VAULT] }, persisted: { plugin: { vault: VAULT, lastNote: 'Projects/Garden shed.md', sectionLines: false } } },
  references: { storage: { vaults: [VAULT] }, persisted: { plugin: { vault: VAULT, lastNote: 'Projects/Open work.md' } } },
  everything: { storage: { vaults: [MARKDOWN] }, persisted: { plugin: { vault: MARKDOWN, lastNote: 'Everything.md' } } }
})
