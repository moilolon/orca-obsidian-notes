# Build plan

How the plugin gets built: what each phase delivers, what it leaves out, where its code lives,
what it promises the rest, how it is proven, and what has to be answered first. This file
describes the current plan only; when the plan changes, the text changes with it.

What is built is what `main` holds; this file is the plan for the rest. A large request does not
start as code: the coordinator first writes it here as phases (section 6) and a task graph
(section 7), the owner says yes to that change, and only then are workers sent.

## 1. Ground rules

1. Everything is written in this repository. No binaries, no code from other tool repositories
   and no runtime npm dependencies: the fonts, the rasteriser and the diagrams are the plugin's
   own.
2. The plugin reads the vaults the person added and writes nothing to them. Its only writes are
   the vault list, in the plugin's own storage, and the pictures of its own `cache/` folder.
3. Nothing leaves the machine and nothing is downloaded: a README badge is drawn from its
   address, never fetched.
4. The repository is public and holds nothing of any vault it is used on: no note names, paths
   or contents, in code, tests, fixtures, commits, pull requests or a capture attached to one.
   Every fixture is invented.
5. One plugin, one panel (`notes`) and one worker. The access list is `storage:own`; a phase
   that needs more stops and asks.
6. Every text the panel shows is in English and Spanish (`src/panel/i18n.ts`).
7. A version the catalog listed never changes. No phase writes the version: the release app
   does, from the pull request's title, and a merged `feature` or `bugfix` reaches whoever
   installed the plugin from the catalog.
8. Git as `CLAUDE.md` says.

## 2. What the host allows

Facts about Orca the design is built on. A phase that finds one of them wrong, or a new one,
corrects this list in its pull request.

- A panel imports only `orca` and relative files; there is no bundler and no Node. Everything
  it reads from disk it asks the worker for, through the requests of `src/protocol.ts`.
- A components panel has no DOM and no CSS: a view is built from Orca's components only.
- Orca's `Image`, and the images inside its `Markdown`, show only `.png`, `.jpg`/`.jpeg` and
  `.webp` files of the plugin itself, never SVG and never a web address. `Markdown` draws every
  image the full width, whatever its `width`.
- Orca's `Markdown` opens only `http`, `https` and `mailto` links, adds a bullet to a task
  line, breaks a line wherever the file does, and refuses a text over 16 KiB.
- Orca's tones are four: a color of its own is a picture the worker draws.
- Loaded as a development folder, the plugin is reloaded on every write inside that folder, the
  worktrees under `.claude/worktrees/` included, and is refused past 2,000 entries, which
  several worktrees reach.
- Loading a plugin that runs code needs the owner's approval, and so does every later change to
  its access list. Unit tests, `plugin check` and `plugin validate` need none.
- `orca plugin shot --scenario` draws inside Orca's window and needs it hidden or minimized.

## 3. Shape of the plugin

```
orca-plugin.json            the manifest
src/protocol.ts             the requests and events between panel and worker
src/markdown/               a note's text into segments; pure, loaded by panel and worker
src/panel/panel.tsx         the shell: head, band of views, the open view
src/panel/state.ts          the panel's atoms and the helpers every module uses
src/panel/actions/          what the panel does: every request to the worker starts here
src/panel/views/            one file per view
src/panel/segments/         one file per kind of segment of a note
src/panel/ui.tsx            the blocks more than one view draws
src/panel/i18n.ts           the texts, English and Spanish
src/worker/worker.ts        activate(): one handler per request
src/worker/*.ts             what the handlers read, one concern per file
*.test.ts, *.test.tsx       tests beside each module
```

**How phases stay out of each other's files.** A phase adds files and adds lines; it rewrites
none of another's.

| What a phase adds | Its own files | The lines it adds elsewhere |
| --- | --- | --- |
| A kind of segment | a reader in `src/markdown/`, a drawer in `src/panel/segments/` | its member of `Segment` (`src/markdown/types.ts`), its line in `src/markdown/segments.ts` and in `src/panel/segments/segment.tsx` |
| A view | `src/panel/views/<view>.tsx`, `src/panel/actions/<view>.ts` | its atoms in `src/panel/state.ts`, its segment of the band in `src/panel/panel.tsx` |
| A request | a module in `src/worker/` | its entry in `src/protocol.ts`, its handler in `src/worker/worker.ts` |
| A text | | its key in both tables of `src/panel/i18n.ts` |

Two phases that land in a row conflict only in those added lines, and the conflict is resolved
by keeping both. A phase that has to rewrite a shared module (the shell, `state.ts`, the loop of
`segments.ts`) says so in its **Files**, and no other phase runs beside it.

### Contracts every module relies on

| Module | Promise |
| --- | --- |
| `src/protocol.ts` | The only contract between panel and worker: request names start with `vaults.` or `notes.`, and the panel words a worker error from its code (`WORKER_ERRORS`). |
| `src/markdown/` | Pure: each module imports only the files beside it (a test checks it). `noteSegments(text, path)` is the one way a note becomes segments; a segment carries data, never a component. |
| `src/panel/state.ts` | Holds every atom and asks the worker nothing. The persisted atoms keep their keys: a renamed key loses what the person had. |
| `src/panel/actions/` | The only modules that call `plugin.request`. They import `state.ts` and each other, never a view. |
| `src/panel/views/`, `segments/` | Draw from atoms and call actions; a render never awaits. A segment's drawer takes its segment and nothing else of the note. |
| `src/worker/vault-list.ts` | The only reader of the vault list, and the guard of what the panel may reach: a known vault, a note inside it after following links. |
| `src/worker/vault-index.ts` | A vault's tree and files, kept while a watcher says when the disk changes; without a watcher, read on every request. |
| `src/worker/cache.ts` | The only writer of `cache/`: it writes only when it must, since in a development folder every write reloads the plugin. |

## 4. How a phase is proven and merged

Each phase, or each numbered part of a phase too large for one review, is one pull request.

**Done** means all of:

1. `npm run typecheck`, `npm test`, `npm run check` and `npm run validate` pass. The job
   `checks` runs the first three on the pull request; the output of the fourth goes in it.
2. A capture from `orca plugin shot`, looked at by whoever took it: the tests can pass with a
   blank panel.
3. A real run on a vault, where the phase changes what a note shows or how a vault is read:
   the plugin loaded from a clean copy of the branch (`CLAUDE.md`, *Loading the plugin for a
   live check*), by the owner or with the owner there.
4. An independent reviewer with a clean context, given the diff and the acceptance criteria but
   not the implementer's conclusions, approved it.

**Roles.** The coordinator is the session the owner talks to: it keeps this file, sends the
workers with Orca's `orchestration` skill, reads their results and reports. One worker per task,
each in its own child worktree, at most four at a time. *Spike*: answers one open question with
a minimal proof. *Implementer*: a phase or a part of one, with its tests. *Reviewer*: finds
faults and checks the diff against section 1. *Fixer*: corrects what the reviewer or a failing
check found. A worker that finds a problem outside its task reports it and does not fix it; the
coordinator opens a new task or asks.

**Where the plugin runs while a plan is built.** Day to day the owner's plugin runs from the
repository's checkout, to show its changes. Before the first worker is sent, the coordinator
moves it to a clean copy of `main` outside the repository, so the workers' saves do not restart
the owner's panel; after each merge it extracts `main` into that copy again; and when the last
phase is merged and its worktrees are removed, the plugin goes back to the checkout. Each move
is the owner's to approve.

**Live checks run one at a time.** Unit tests, `check`, `validate` and scenario captures run in
any worktree with no approval. A branch is loaded into Orca one at a time, after the review,
from that clean copy with the branch extracted into it, by the coordinator's verifier task.
Every copy has the same id (`local.notes`), so Orca takes them as one development plugin.

**What waits for the owner.**

- Approving the plugin in Orca: the access list is shown and nothing is approved on the
  owner's behalf. A phase that needs more than `storage:own` stops.
- Any change to this file, any GitHub Actions workflow and any repository setting.
- Merging a pull request that releases a version (a `feature`, `bugfix` or `hotfix` title): it
  reaches the catalog. And anything else outside this repository.
- A spike that answers no: its phase stops and the alternative is proposed.

Everything else (a `refactor`, `test`, `docs` or `chore` pull request) is merged by squash once
the reviewer approved and every check passes.

**On real vaults.** A live run reads the owner's vault and writes nothing to it. Note names,
paths and contents never reach the repository, a commit, a pull request or a capture attached
to one: captures for a pull request come from the scenarios of `src/panel/panel.check.ts`,
whose vaults are invented.

## 5. Spikes

A spike delivers yes or no with the proof, and what changes if the answer is no. Spike code is
thrown away; an answered spike moves to the second table with what follows from it.

### Open

| Id | Question | Before | If no |
| --- | --- | --- | --- |

None is open.

### Answered

| Id | Question | Answer | What follows |
| --- | --- | --- | --- |

None yet.

## 6. Phases

### Phase 0. Modules

**Scope.** The three files that held almost everything (`src/panel/panel.tsx`,
`src/panel/markdown.ts`, `src/worker/worker.ts`) split into the modules of section 3, with no
change to what the plugin does; this file; and the checks and the live-check procedure of
`CLAUDE.md`.

**Out.** Any feature. Any change to a request, a text, a persisted key or the manifest.

**Files.** `src/markdown/*`, `src/panel/{panel.tsx,state.ts,ui.tsx,actions/*,views/*,segments/*}`,
`src/worker/{worker,vault-list,vault-index,cache,scenes,notes,open}.ts`, `package.json`,
`docs/plan.md`, `CLAUDE.md`, `.claude/rules/git-workflow.md`.

**Contract.** Section 3.

**Accepted when.**
- The four checks pass with the tests that passed before, moved beside their modules and none
  rewritten.
- A test fails when a module of `src/markdown/` imports anything but the files beside it.
- The owner's panel reads a vault as it did.

**Spikes.** None.

**Risks.** A refactor of this size hides a dropped line; the code was moved by line ranges, not
retyped, and the panel's tests mount every view.

### Next

No phase is planned. A request too large for one pull request becomes phases here first.

## 7. Task graph

```mermaid
graph TD
  PLAN[Plan approved] --> P0[0 Modules]
```

Every phase node stands for the same chain: implementer, reviewer, fixer until the reviewer
approves, live check, merge, report.

| Wave | In parallel (at most four workers) | Waits for the owner |
| --- | --- | --- |
| Now | 0 | the panel read on a real vault |

At the end of each phase the owner gets: what went in, the proof (check output and capture),
what was not verified, the problems found and what comes next.
