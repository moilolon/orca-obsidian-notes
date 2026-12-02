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
- An installed plugin lives in a folder named by the hash of its files, and Orca hashes it again
  each time a panel mounts: a file the plugin writes there (`cache/`) changes the hash, and Orca
  then refuses to serve the panel (issue #38). Only a development folder can be written to.
- An html panel (the `panel` template, an `.html` entry) runs in a frame whose policy allows
  images from `data:` and `blob:` addresses and inline SVG, with `window.orca` to reach the
  plugin's worker and storage. `orca plugin check` and `shot --scenario` render only components
  panels; `shot` takes an html panel live, without `--act`.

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

The roles, what a phase is and what waits for the owner are in `.claude/rules/orchestration.md`.
In this repo:

**Done** means, besides the independent review the rule asks for, all of:

1. `npm run typecheck`, `npm test`, `npm run check` and `npm run validate` pass. The job
   `checks` runs the first three on the pull request; the output of the fourth goes in it.
2. A capture from `orca plugin shot`, looked at by whoever took it: the tests can pass with a
   blank panel.
3. A real run on a vault, where the phase changes what a note shows or how a vault is read:
   the plugin loaded from a clean copy of the branch (`CLAUDE.md`, *Loading the plugin for a
   live check*), by the owner or with the owner there.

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

**What waits for the owner here**, beyond the common rule.

- Approving the plugin in Orca: the access list is shown and nothing is approved on the
  owner's behalf. A phase that needs more than `storage:own` stops.
- A pull request that releases a version reaches the catalog (rule 7 of section 1).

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
| S1 | Can this plugin's panel be an html panel beside its own worker, with the access it has (`trusted-worker`, `storage:own`)? In it: `orca.plugin.request` reaches the worker, a PNG sent as `data:` shows, an inline SVG shows, and `<script type="module">` loads the plugin's `.js` files by relative path. Does Orca serve a `.ts` file to the frame, stripped of its types? | Phase 2 | The html panel is not possible: the plan stops at phase 1 and we ask Orca for an `Image` that takes `data:`. |
| S2 | How is an html panel tested and captured with no real vault? Its code mounted in Node against a stand-in DOM (with no runtime dependency), and a `shot` of the live panel with only an invented vault added. | Phase 2 | Phase 2 also writes the stand-in it needs, or a capture is taken by hand on an invented vault and attached. |
| S3 | Do the `--orca-*` variables the frame gets carry enough of Orca's look (colors in light and dark, font, radii, spacing) for a tree, a segmented band, buttons and a search box that read like Orca's own? | Phase 2 | The panel keeps its own small palette, following only light and dark. |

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

### The html panel

Orca's `Image` shows only files of the plugin, and an installed plugin cannot write any (section
2): the pictures the worker makes (section lines, badges, diagrams, copies of the vault's
images) break the installed panel. An html panel shows them from `data:` addresses and draws
diagrams as SVG, so nothing is written to the plugin's folder. Phase 1 stops the breakage now;
phases 2 to 5 build the html panel on the branch `feature/html-panel`, each phase a pull request
into that branch, and phase 5 takes it to `main` in one release. Until then `main` keeps the
components panel, so a `bugfix` can still be released from it.

### Phase 1. Installed copies write nothing

**Scope.** In an installed copy (its folder named by a 64-digit hash) `cache.ts` writes nothing.
The section lines come from one-pixel PNGs drawn ahead into `assets/rules/` for the first 24
colors of each theme; past those, a section has no line. A vault image shows its name as a
button that opens it in the system's app; badges show as Orca's `Badge`; a diagram shows as
code. A development folder keeps drawing as today. Closes issue #38. Title `bugfix:`.

**Out.** Any new kind of picture. The html panel.

**Files.** `src/worker/cache.ts`, `src/worker/worker.ts`, `src/panel/segments/{image,heading}.tsx`,
`assets/rules/*.png`, the script that draws them, `CLAUDE.md`.

**Contract.** `cache.ts` stays the only writer of `cache/`, and never writes in an installed copy.

**Accepted when.**
- A test fails when `cache.ts` writes in a folder named by a hash.
- Installed from a folder (`orca plugin install`), the panel mounts again after switching tabs,
  with section lines on a note with headings.
- The four checks pass.

**Spikes.** None.

**Risks.** Only the owner can check the installed copy: installing needs approval.

### Phase 2. The html shell

**Scope.** The panel becomes an html page (`src/frame/index.html`, its scripts beside it) with
the head (back and forward, the vault and its actions), the band of views and the tree view,
asking the worker through `orca.plugin.request` as today. The components panel stays in
`src/panel/` until phase 5; on the branch the manifest points at the new entry.

**Out.** The reading view, the search and every picture.

**Files.** `src/frame/*` (new), `orca-plugin.json`, `src/protocol.ts` (if the frame needs a
request the panel did not), `CLAUDE.md`, this file.

**Contract.** The frame reaches the disk only through the requests of `src/protocol.ts`.

**Accepted when.** The four checks pass; the frame's tests pass under S2's stand-in; a capture
of the tree on an invented vault, in light and dark.

**Spikes.** S1, S2, S3.

**Risks.** Without a bundler, the frame's code is plain `.js` checked by `tsc` (`checkJs`), unless
S1 finds Orca strips `.ts` for frames.

### Phase 3. Reading a note

**Scope.** The reading view in html: the note's head, each kind of segment as html (headings with
their section's color in CSS, callouts, tasks, tables, lists, code, links to notes and files as
buttons), backlinks, and Markdown turned into html by the plugin's own code, with no dependency.

**Out.** Pictures; the search.

**Files.** `src/frame/reading/*` (new), `src/markdown/` (additions only: html from inline runs and
blocks), this file.

**Contract.** `noteSegments` stays the one way a note becomes segments.

**Accepted when.** The four checks pass; captures of the scenarios' notes in light and dark; a
live run on the owner's vault.

**Spikes.** None.

**Risks.** Markdown to html by hand is the largest piece; tables, nested lists and escaping need
tests from invented notes.

### Phase 4. Pictures without files

**Scope.** Vault images sent by the worker as bytes and shown as `data:` images, with their size
and alignment; Mermaid flowcharts drawn as SVG in Orca's colors; README badges drawn as SVG
from their address; nothing written to `cache/`.

**Out.** Diagrams other than flowcharts, which stay as code.

**Files.** `src/frame/pictures/*` (new), `src/worker/{mermaid,badges}.ts`, a request for image
bytes (`src/protocol.ts`, `src/worker/worker.ts`), this file.

**Contract.** The worker sends at most 10 MiB per image, the limit it has today.

**Accepted when.** The four checks pass; captures of an image, a badge row and a flowchart in
light and dark; a live run.

**Spikes.** None.

**Risks.** SVG text uses the frame's fonts, so a diagram's boxes are measured in the frame,
not in the worker.

### Phase 5. Search, and the switch

**Scope.** The search view (names, contents, tags) in html; the components panel, `cache.ts`,
`raster.ts`, `font.ts` and `scenes.ts` removed; ground rule 2 and section 2 updated;
`feature/html-panel` merged into `main` as one `feature` release.

**Out.** New features.

**Files.** `src/frame/search/*` (new), removal of `src/panel/` and of the worker's drawing files,
`orca-plugin.json`, `CLAUDE.md`, `README.md`, this file. A shared rewrite: no phase runs beside it.

**Accepted when.** The four checks pass; captures of every view; installed from a folder, the
panel shows every picture after remounting; a live run.

**Spikes.** None.

**Risks.** A person's persisted keys (`state.ts`) must carry over to the frame's storage, or
they lose their vault list and recent notes.

## 7. Task graph

```mermaid
graph TD
  PLAN[Plan approved] --> P1[1 Installed copies write nothing]
  PLAN --> S[S1 S2 S3]
  S --> P2[2 Html shell]
  P2 --> P3[3 Reading]
  P2 --> P4[4 Pictures]
  P3 --> P5[5 Search and switch]
  P4 --> P5
```

Every phase node stands for the same chain: implementer, reviewer, fixer until the reviewer
approves, live check, merge, report.

| Wave | In parallel (at most four workers) | Waits for the owner |
| --- | --- | --- |
| 1 | phase 1; spikes S1, S2, S3 | the installed copy checked; the release of phase 1 |
| 2 | phase 2 | its capture |
| 3 | phases 3 and 4 | a live run of each |
| 4 | phase 5 | the live run, installed from a folder, and the release |

At the end of each phase the owner gets: what went in, the proof (check output and capture),
what was not verified, the problems found and what comes next.
