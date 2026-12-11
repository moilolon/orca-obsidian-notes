# Build plan

How the plugin gets built: what each phase delivers, what it leaves out, where its code lives,
what it promises the rest, how it is proven, and what has to be answered first. This file
describes the current plan only; when the plan changes, the text changes with it.

What is built is what `main` holds; this file is the plan for the rest. When a request becomes
phases here first, and who reads and approves them before any worker is sent, is in
`.claude/rules/orchestration.md`.

## 1. Ground rules

1. The plugin is written in this repository. It ships no executables, no code from other tool
   repositories and no runtime npm dependencies: the fonts, the rasteriser and the diagrams are
   the plugin's own. One exception, the owner's choice on 2026-12-11: the Markdown lexer of
   `marked` (MIT), one file copied into `src/markdown/` as its release has it, with its
   license, of which only the lexer is called (phase H4). What comes from workbench is not the plugin's: the version workflows
   (`.claude/rules/git-workflow.md`, *Versions*) and the base of `assets/draw-images.ps1`
   (`CLAUDE.md`, *Structure*).
2. The plugin reads the vaults the person added. It writes to a note only when the person
   acts on it in the panel, never by itself, and then what the **Contract** of the phase that
   built that action names, and nothing else of the note. As planned: ticking or unticking a task
   changes that task's line (phase 4) and, for a task that recurs, adds the line of its next
   occurrence (phase 5) and, in a numbered list, renumbers it (phase 10); and completing or
   reopening a task note that does not recur changes the three lines of its front matter
   phase 9 names. A later phase may add an action that
   writes more, with its contract in this plan and the owner's yes to it.
   Its other writes are the vault list, in the plugin's own storage, what the panel
   remembers (the persisted atoms of `src/panel/state.ts`), which the panel keeps in that
   same storage under keys starting `panel.` (the components runtime's own keeping of it
   before phase H1b is read once and never erased), and, in a development folder only, the
   pictures of its own `cache/` folder: an installed copy writes nothing there.
3. Nothing is downloaded: a README badge is drawn from its address, never fetched. A note's
   text reaches an agent in a single case: the person sends it to one of their Orca (phase 6),
   one note per send, never by itself. Opening a note in Obsidian, or a file in the system's
   app, hands over its path, as before.
4. The repository is public and holds nothing of any vault it is used on: no note names, paths
   or contents, in code, tests, fixtures, commits, pull requests or a capture attached to one.
   Every fixture is invented.
5. One plugin, one panel (`notes`) and one worker. The access list is `storage:own` plus what
   a phase of section 6 names under **Access**, and nothing else: a phase that finds it needs
   more stops and asks. The owner approves each new access list in Orca. A spike's throwaway
   plugin (section 5) is not this plugin: it has its own id and its own access. Outside the
   access list the worker runs Orca's own launcher and nothing else, for two commands: `orca
   plugin open` with this plugin's key and panel, to show the panel (phase 3), which no text
   of the person reaches; and `orca terminal send`, to type phase 6's line into the terminal
   of an agent the host API does not reach, which gets that line, the note's path in it, as
   one argument and through no shell.
6. Every text the panel shows is in every language of `src/panel/i18n.ts`.
7. No phase writes the version: who does, and what the catalog does with a released one, is in
   `.claude/rules/git-workflow.md` (*Versions* and *This repo*).
8. Git as `CLAUDE.md` says.

## 2. What the host allows

Facts about Orca the design is built on. A phase that finds one of them wrong, or a new one,
corrects this list in its pull request. A fact `CLAUDE.md` already tells is linked here, not
told again.

- A panel imports only `orca` and relative files; there is no bundler and no Node. What that
  leaves to the worker is in `CLAUDE.md`, *Structure* (`src/protocol.ts`).
- A components panel has no DOM and no CSS: a view is built from Orca's components only.
- What Orca's `Image` and `Markdown` show, and what `Markdown` does with images, links, task
  lines and line breaks, is in `CLAUDE.md`, *Structure*. Besides, `Image` never shows a web
  address, and `Markdown` refuses a text over 16 KiB.
- Orca's tones are four: a color of its own is a picture the worker draws.
- What Orca does with a plugin loaded as a development folder, on a write inside it and past
  its limit of entries, is in `CLAUDE.md`, *Where the plugin runs from*.
- Loading a plugin that runs code needs the owner's approval (`CLAUDE.md`, *Loading the
  plugin*), and so does every later change to its access list, and every change of the version of a
  development folder (seen on the clean copy on 2026-12-10; not seen for an installed copy):
  the branch of a `feature` or `bugfix` pull request, and `main` after its merge, ask the
  owner again. Unit tests, `plugin check` and
  `plugin validate` need none.
- `orca plugin shot --scenario` draws inside Orca's window and sometimes draws something
  else than the scenario asked (`CLAUDE.md`, *Captures*). Seen on 2026-12-10, each time with
  exit 0: with the window visible, twice, Orca's own sidebar, the person's sessions in it;
  with it minimized and no error reported, the same sidebar in three of the six captures
  looked at, of eight taken, the scenario asked before in one, and two asked in light that
  came out dark while the result said the theme was applied. The command says a scenario
  draws images as placeholders (the section lines are images).
- No host call shows a plugin's own panel: only the CLI does (`orca plugin open <key>
  --panel <id>`), which opens the right sidebar if it is closed. From a worker on Windows a
  bare `orca` resolves to the app's `Orca.exe`, which runs as Node and fails: the launcher is
  `bin/orca.exe` under `process.resourcesPath` (`bin/orca` elsewhere), run without a shell,
  with `APPDATA` and `LOCALAPPDATA` put back from the home folder when the worker lacks them.
- A worker registers a command (`orca.commands.register`) and tells an open panel with
  `orca.panels.post`; a panel the command had to open asks when it mounts. Commands and
  keybindings need no capability, but a manifest that adds them needs a new approval.
- Orca's `Input` cannot be given the focus.
- A worker's answer to `plugin.request` is JSON of at most 1 MiB, and the request 64 KiB.
- `agent.launch` takes a prompt of at most 4,096 characters and submits it. The host lists no
  kinds of agent: a kind is a free text, and one not installed is the host's error.
- `agents.list` answers one workspace at a time. A row carries a `terminalId` only for an agent
  that runs in a terminal; one in Orca's own chat has none. An agent that waits and one that
  has exited, its terminal left open on a shell, both show `done`: the list does not tell
  them apart. `terminal.list` (Orca 1.4.259 or later) gives each terminal's id and title,
  nothing that tells an agent from a shell. Closing a terminal takes it out of both lists.
- `terminal.sendText` with `enter: false` writes to the terminal as typed: a newline submits
  in an agent and runs the line in a shell, and control characters act. Wrapped in the marks
  of a bracketed paste, a text of several lines lands in a running agent as one paste, not
  submitted, and bash ran nothing of it; no other shell or program was tried. A text of one
  line with no line end and no control character submits nothing in an input line (an
  agent's prompt, a shell's); a program that reads single keys (a pager, an editor, a menu of
  choices) may act on it. The largest text it takes whole was not measured.
- Not about Orca, but what phase 8 is built on: TaskForge, as the owner has it set, keeps a
  task note as the TaskNotes plugin does by default: the tag `task` in the front matter's `tags`; the fields `status`, `priority`, `due`,
  `scheduled`, `recurrence` (an RRULE), `complete_instances`, `contexts` and `projects`; days
  as `YYYY-MM-DD`. Its statuses are `open`, `in-progress`, `done`, `cancelled`, `on-hold`,
  `planned`, `deferred`, `blocked`, `someday` and `ready`; its priorities `highest`, `high`,
  `medium`, `low`, `lowest` and `none`. The TaskNotes plugin's own defaults name fewer of each.
  Two differences S5 saw: TaskForge's CLI 1.0.0 does not write `dateModified` when it
  completes a note and adds an `id` line with the owner's setting, and it re-indents,
  unquotes and converts shapes it meets; TaskNotes writes `dateModified` with milliseconds
  and the zone's offset. The owner says TaskForge does not act on `dateModified`
  (2026-12-11).
- Two plugins that ask for the same keybinding cannot both load: the second shows `errored`
  ("keybinding conflicts with another plugin") and has no panel.
- An HTML panel (S1) asks the worker and the storage as a components panel does, shows
  pictures from bytes, inline SVG and its own colors on Orca's theme variables, and cannot
  `eval` or fetch. `orca plugin check` and `shot --scenario` do nothing for it, and the
  testing kit mounts components panels only; `orca plugin test` still runs its tests.
- Tooling of the repo's own can stand in (S4): a page whose views are functions that return
  HTML text is tested as text; a browser the machine already has (Edge or Chrome), run with
  no window and driven through its DevTools pipe with Node alone, mounts the page, presses,
  reports what the page throws and takes a PNG at the sidebar's width. It loads the page
  from `file:`, with a flag, as Orca's frame does not: it shows the page's logic, not Orca's
  loader. On the Linux job the runner's Chrome is found through `CHROME_BIN` and runs with
  `--no-sandbox` (seen once, on `ubuntu-26.04`).
- Orca's frame (S6) serves a panel from `orca-plugin-frame://`. Seen once, on a development
  folder on Windows: it loads module scripts that import each other by relative path inside
  the plugin's folder, inline module scripts, an import map and dynamic `import()`. A panel
  whose entry is a `.ts` file is transpiled and resolves extensionless imports, as Orca's
  authoring guide says. Seen and not in the guide: a `.ts` file named in a page's `<script>`
  or imported with its extension from a `.js` file loads; an extensionless `import()` from a
  `.js` file fails. From an installed copy (S7, once, on Windows) these loaded: module scripts that import
  each other, an inline module, dynamic `import()`, a `.ts` entry with the reader, and a
  `.ts` entry importing `.js` modules with their extension or without. Not run there: an
  import map, a `.ts` file named in a page's `<script>`, a `.ts` imported with its extension
  from `.js`. Whether that copy is checked on mount was not seen. An inline script and an
  inline module ran in it.
- What Orca's frame sends with an HTML panel's page (S8, read on 2026-12-11, the same from a
  development folder and from an installed copy): `Content-Security-Policy: default-src
  'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self'
  'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data:
  blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'none';
  object-src 'none'; base-uri 'none'; form-action 'none'`. So an inline handler put into the
  page runs, `eval` and `new Function` do not, and the page fetches nothing from the web. A
  `<meta>` policy the entry appends applies on top of it from that moment, on the same
  load, to what runs or loads after. The frame works under `default-src 'self'; img-src
  'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'` (the
  one tried, appended after one `await`): storage, `import()`, requests, a shipped picture
  and stylesheets, with inline handlers and scripts refused. Not tried under it: a `data:`
  or `blob:` picture, fonts, a theme change, a post, `openExternal`; nor a policy placed
  before Orca's own start of the page.
- An HTML page (S8): a `.ts` entry loads another `.ts` module by an extensionless `import()`;
  a top-level `await` works; `orca.storage` (`get`, `set`, `delete`, `keys`) reads in about
  2 ms and writes in 5 to 10, and holds the same values for the development and the
  installed copy of one key; a stylesheet the entry adds as a `<link>` or a `<style>`
  applies. A refused request rejects with an `Error` whose own properties are `stack`,
  `message`, `code` and `retryable` (`false`): the worker's `message` arrives, and its `code`
  if it is one of Orca's host codes (`invalid_params` was the one seen; by Orca's types any
  other becomes `action_failed`); any other property it set does not; a throw with no code
  arrives as `action_failed`, a request with no handler as `unknown_method`.
  `orca.shell.openExternal` of an `https` address asks the person first, as a components
  `Link` does; by Orca's types it needs a click or a key press in the frame.
- A post of the worker reaches an open HTML page (`plugin.on`; seen on 2026-12-11 on a
  development folder, twice, from a request that posts). A page that calls `focus()` on a
  box when the post arrives, while the focus is elsewhere in Orca, makes the box its
  document's active element and does not get the focus (`document.hasFocus()` stays
  false).
- A write into the folder of an installed copy turns the whole plugin `errored`
  (`declarative content changed since it was reviewed`, S8), not only its panel. On a
  development folder the write loads an HTML page again about 2 s later.
- With the focus inside an HTML page (S8, a development folder, seen once each): a shortcut
  of Orca's own acts and the page does not see the key; a press of the plugin's own
  shortcut ran no command (inferred: the page, which a post reaches, heard none). The installed copy
  with the focus in the page was not settled. With the focus in a terminal or in Orca's
  chat the command ran (installed copy, by the worker's count). Not tried: the same with
  the focus in a components panel.
- `orca plugin validate` and `check` test a plugin's host calls against its access list in
  the first 64 files its entries load, all entries together, each file once, those reached
  only by `import type` included, and warn of the rest without failing. An HTML panel's
  `.ts` entry is read too, and a file it loads by `import()` of a text counts as one it
  imports (tried on a scratch folder on 2026-12-11, nothing loaded). A plugin over the
  count still loads (a commit of 70 files, on the clean copy, the same day). The worker
  and the components panel come to exactly 64: 34 and 47, 17 of them shared.
  What the components runtime keeps for a plugin (`persist: 'plugin'`) is not the plugin's
  storage, and Orca's types give a page only the storage.
- Orca's worker host (S7, once, Node 24.23 on Windows) loads `.js` modules beside a worker's
  `.ts` ones, imported statically and by `import()`.
- Node strips the types of a `.ts` file with `module.stripTypeScriptTypes`, marked
  experimental; it cannot take JSX. S7's tooling serves a panel's `.ts` files that way from a
  loopback server (the lowest Node that has the call was not run).
- The theme an HTML panel gets (S6, read on 2026-12-10 with the themes the owner had set; the
  app theme the person picks changes the colors): a `light` or `dark` class on `<html>`, no
  `data-theme`, `color-scheme: light dark` (S8 read the computed value on `<html>` as `normal`:
  one of the two readings is off, and the page sets its own); `<html>` at 16px, which `--orca-radius` `.625rem`
  counts from; body text in `--orca-font-sans` (`"Geist", -apple-system, BlinkMacSystemFont,
  "Segoe UI", sans-serif`) at 13px with a line height of 18.2px; `--orca-font-mono` `"SF
  Mono", SFMono-Regular, ui-monospace, "Cascadia Code", Menlo, Consolas, "Liberation Mono",
  monospace`; and, light then dark: `--orca-background` and `--orca-card` `#ffffff`,
  `#282c34`; `--orca-foreground` and the card, popover, secondary and accent foregrounds
  `#2e3434`, `#ffffff`; `--orca-popover` `#f5f5f5`, `#33373e`; `--orca-primary` and
  `--orca-ring` `#3465a4`, `#81a2be`; `--orca-primary-foreground` `#ffffff`, `#282c34`;
  `--orca-secondary` and `--orca-muted` `#f0f1f1`, `#373b42`; `--orca-muted-foreground`
  `#626666`, `#bfc0c2`; `--orca-accent` `#e6e7e7`, `#42454c`; `--orca-destructive` `#e40014`,
  `#ff6568`; `--orca-destructive-foreground` `#fff`, `#450a0a`; `--orca-border` and
  `--orca-input` `#eaebeb`, `#3e4148`. A capture taken outside Orca uses these colors; its
  font is Geist only where Geist is installed.
- Past the 2,000 items of a `Tree` (`CLAUDE.md`, *Structure*), Orca draws none of it: a
  placeholder says the Tree is not available (seen in the pull request of issue 59).
- `agent.launch` starts an agent's CLI in a new terminal and nowhere else (the owner's live
  run of phase 6, 2026-12-10; the host API's types, `orca plugin types`, name no call that
  starts one in Orca's chat). Those types name no call that lists the agents installed
  either: `agent.resume` enumerates kinds, and `agent.listSessions` needs `history:read`.
  `agents.list` takes a `workspaceId` only from host API 1.10 (the same types); below it, it
  answers for the workspace focused in Orca, which may be on another host. A worker reads the
  version from `orca.api`; which Orca release first carries 1.10 was not looked up.
- The host types a line only into a terminal of the workspace focused in Orca: `terminal.send`
  to another answers `terminal is outside the active worktree` (the coordinator's run through
  the plugin's worker, 2026-12-11). An agent in Orca's chat has no terminal at all.
- `agent.launch` answers its `terminalId` as soon as the agent starts, and the prompt goes
  once the agent is ready: twice, both in the focused workspace and once with Orca's window
  closed, the agent started and Orca's log said the prompt did not reach it, while in another
  workspace it arrived. The types give a plugin no way to know.
- `orca plugin dev request` calls a development plugin's worker handler as a panel does: a
  live check of the worker that needs no window.
- `orca plugin check` rendered a scenario in English whatever `locale` it asked for (seen in
  the pull request of issue 60).

## 3. Shape of the plugin

Where the code lives, module by module, is in `CLAUDE.md`, *Structure*. This section holds what
a plan adds to it: how phases stay out of each other's files, and the promises they may not
break.

**How phases stay out of each other's files.** A phase adds files and adds lines; it rewrites
none of another's.

| What a phase adds | Its own files | The lines it adds elsewhere |
| --- | --- | --- |
| A kind of segment | a reader in `src/markdown/`, a drawer in `src/panel/segments/` | its member of `Segment` (`src/markdown/types.ts`), its line in `src/markdown/segments.ts` and in `src/panel/segments/segment.tsx` |
| A view | `src/panel/views/<view>.tsx`, `src/panel/actions/<view>.ts` | its atoms in `src/panel/state.ts`, its segment of the band in `src/panel/panel.tsx` |
| A request | a module in `src/worker/` | its entry in `src/protocol.ts`, its handler in `src/worker/worker.ts` |
| A text | | its key in every table of `src/panel/i18n.ts` |

Two phases that land in a row conflict only in those added lines, and the conflict is resolved
by keeping both. A phase that has to rewrite a shared module (the shell, `state.ts`, the loop of
`segments.ts`) says so in its **Files**, and no other phase runs beside it.

### Contracts every module relies on

What `CLAUDE.md`, *Structure*, says of a module is a promise too: that `src/markdown/` is pure
and `noteSegments` the one way a note becomes segments, what `src/panel/state.ts` and
`src/panel/actions/` hold and import, how a view renders, and when `src/worker/cache.ts` writes.
The table adds what it does not say.

| Module | Promise |
| --- | --- |
| `src/protocol.ts` | The only contract between panel and worker: request names start with `vaults.`, `notes.` or, from phase 6, `agents.`, and the panel words a worker error from its code (`WORKER_ERRORS`). |
| `src/markdown/` | A segment carries data, never a component. |
| `src/panel/segments/` | A drawer renders as a view does, and takes its segment and, to color a heading, the index of its section: nothing else of the note. From phase 1 the drawer of tasks also takes the panel's day. |
| `src/worker/vault-list.ts` | The only reader of the vault list, and the guard of what the panel may reach. |
| `src/worker/vault-index.ts` | A vault's tree and files, kept while a watcher says when the disk changes; without a watcher, read on every request. |
| `src/worker/cache.ts` | The only writer of `cache/`. |

## 4. How a phase is proven and merged

The roles, what a phase is and what waits for the owner are in `.claude/rules/orchestration.md`.
In this repo:

**Done** means, besides the independent review the rule asks for, all of:

1. `npm run typecheck`, `npm test`, `npm run check` and `npm run validate` pass. The job
   `checks` runs the first three on the pull request; the output of the fourth goes in it.
2. A capture from `orca plugin shot`, looked at by the coordinator, who takes it: the tests
   can pass with a blank panel. The command sometimes draws something else (section 2), so a
   capture counts only if it shows the panel, the scenario asked (known by the note's title
   or the view) and the theme asked; any other is deleted at once, and none that shows
   anything of the owner's Orca is kept or attached. Workers do not take it. The coordinator
   tries a few times, as Orca's window is, without asking the owner to move it. A capture
   that counts is attached to the pull request, or to a comment on it when the phase is
   already merged. If none counts, the coordinator says so and the owner looks at the panel
   in Orca, on the invented vault the scenario reads (`src/panel/fixtures/vault/`), before
   the merge; the pull request then says so in words, with the commit looked at and what the
   owner saw, and with no picture. Phases 1, 2, 3, 4 and 8 were merged with no capture: the
   coordinator tries theirs (section 7). Once the panel is an HTML page, the capture is the
   one S4's tooling takes.
3. A real run on a vault, where the phase changes what a note shows or how a vault is read:
   the plugin loaded from a clean copy of the branch (`CLAUDE.md`, *Where the plugin runs
   from*), by the owner or with the owner there.

**Where the plugin runs while a plan is built.** Before the first worker is sent, the
coordinator moves the owner's plugin from the repository's checkout to a clean copy of `main`
outside the repository; after each merge that the owner is to look at it extracts `main` into
that copy again, which the owner approves again when the version changed (section 2); and when the
last phase is merged and its worktrees are removed, the plugin goes back to the checkout. The
why and the steps are in `CLAUDE.md`, *Where the plugin runs from*. Each move is the owner's to
approve.

**Live checks run one at a time.** Unit tests, `check` and `validate` run in any worktree with
no approval; captures are taken as *Done* item 2 says. A branch is loaded into Orca one at a
time, after the review, from that clean copy with the branch extracted into it, by the
coordinator; a branch whose version changed asks the owner again (section 2).
Why only one is in `CLAUDE.md`, *Loading the plugin*.

**What waits for the owner here**, beyond the common rule.

- Approving the plugin in Orca, with its access list shown (`CLAUDE.md`, *Loading the plugin*).
  A phase that needs more than its **Access** names stops.
- A pull request that releases a version reaches the catalog (rule 7 of section 1).

**On real vaults.** A live run by a worker or the coordinator reads the owner's vault and
presses no task in it: what writes (phases 4, 5 and 9) is proven on an invented vault in a
temporary folder, and on the owner's vault only by the owner. Note names,
paths and contents never reach the repository, a commit, a pull request or a capture attached
to one: captures for a pull request come from the scenarios of `src/panel/panel.check.ts`,
whose vaults are invented, and no picture of the owner's own look reaches one.

## 5. Spikes

A spike delivers yes or no with the proof, and what changes if the answer is no. Spike code is
thrown away; an answered spike moves to the second table with what follows from it.

### Open

| Id | Question | Before | If no |
| --- | --- | --- | --- |


A spike that needs a plugin loaded (a new kind of panel, a command, a new access list) uses a
throwaway plugin with its own id, in a folder of its own outside the repository, loaded by
the owner, so the owner's `local.notes` stays as it is. S5 loads
none: it is done in a throwaway vault, never the owner's, and its answer says how each
tool was pointed at that vault; if TaskForge cannot be, its golden files are left out and the
answer says so.

### Answered

| Id | Question | Answer | What follows |
| --- | --- | --- | --- |
| S2 | Can the manifest contribute a command with a keybinding that opens the `notes` panel on its search view, with the access list unchanged? | Yes, proven by the owner on a throwaway plugin: `Ctrl+Alt+O` shows the panel on its search view with the sidebar closed, with another panel in front, and from a terminal and the editor; AltGr+O types nothing on the owner's keyboard. The panel is shown by the CLI, not by a host call. The focus: no. | Phase 3 is built with `Mod+Alt+O`, without the focus, and with the launcher as section 2 says; rule 5 names that command. |
| S3 | What can the worker do with the agents of the person's Orca through the host API: (a) list the agents running on this machine; (b) start a new agent with a text as its prompt; (c) put a text into a running agent's terminal as one paste that is not submitted and runs nothing if the agent has exited? | Proven by the owner on a throwaway plugin. (a) Yes: `workspace.list` (`workspace:read`), kept to `hostId` local, then `agents.list` per workspace (`agent:read`); no remote workspace leaked. (b) Yes: `agent.launch` (`agent:launch`, Orca 1.4.248 or later), 2,000 characters whole, over 4,096 refused. (c) Yes, for an agent in a terminal, as a bracketed paste through `terminal.sendText` (`terminal:send`): one paste, not submitted; in a shell it ran nothing. Not for an agent in Orca's chat, which has no terminal. The list does not tell an agent that exited, its terminal left open on a shell, from one that waits; and the paste was proven inert on bash only. | Phase 6 ships both sends, with the four capabilities; section 2 holds the facts. Since a terminal may hold a shell or another program by then, a running agent gets one line with no line end, the note's path and no text of the note: nothing in it can submit or run. |
| S1 | Can the panel be an HTML page (`"entry"` an `.html` file, without `"ui": "components"`) instead of a components panel, with `orca plugin check`, `shot` and `test` working on it? | No, by its own terms: `orca plugin check`, `shot --scenario` and the testing kit do nothing for an HTML panel. The rest held, proven by the owner on a throwaway plugin (section 2). Whether an installed copy can be had without a release was not tried. | The panel stays on components. S4 asks whether tooling of the repo's own can stand in for those three; only its yes reopens the move. |
| S4 | Can an HTML panel keep what the checks rest on today, with tooling of the repo's own and no new dependency: (a) tests that mount a view, press and assert; (b) every scenario rendered once on the Linux job; (c) a capture of a scenario in light and dark, taken in the background with a browser the machine already has? | Yes to the three, on a throwaway view and on Windows only, with about 260 lines of Node and no package: 15 tests pass under `node --test` and `orca plugin test`; the check passes each scenario in both themes and fails a broken one; PNGs at 380 px were taken with no window and looked at. Not run on Linux; the captures use invented theme values; loading `src/markdown/` from an HTML page was not tried; one run hung once, unexplained, and has a time limit since. | The move to an HTML panel is open again, and the owner wants it with these three kept. S6 answered part of what S4 left open and S7 asks the rest; the move is written as phases as *The move to an HTML panel* says. |
| S6 | What S4 left open: (a) can an HTML panel load the reading of a note (`src/markdown/`) in Orca's own frame with no build step and the types still checked; (b) does S4's tooling find a browser and pass on the Linux job; (c) what are Orca's real theme values, in light and dark? | (a) Yes in the frame, on a development folder on Windows, proven once by the owner on a throwaway panel on 2026-12-10 (Electron 45.6, Chrome 156), with no error or CSP event on the page: module scripts that import each other by relative path inside the plugin's folder, inline module scripts, an import map and dynamic `import()` all loaded, and 12 modules of the reader as JavaScript gave 5 segments, as the TypeScript did. A panel whose entry is a `.ts` file loaded the reader unchanged, extensionless imports and all, which is what Orca's authoring guide says of a `.ts` entry (it is transpiled, an `html` panel "gets a generated page around it", and "`./todos` finds `todos.ts`"). Beyond the guide, and only seen: a `.ts` file named in a page's `<script>`, or imported from a `.js` file with its `.ts` extension, loaded too; an extensionless `import()` from a `.js` file failed. Not proven: an installed copy, macOS or Linux. The types stay checked either way: by `tsc` as today for `.ts`, or by `tsc` with `checkJs` for JavaScript with JSDoc types, which on the 3 modules converted (of 13) caught a wrong argument and a wrong property across modules. That conversion is 196 places that need a type (one module's 14 places took about 100 lines of JSDoc), 37 import lines, `types.ts` as a `.d.ts`, `pure.test.ts` and the `tsc` configuration, counted on the reader before `task-note.ts` and phase 4; the worker reading those `.js` modules was proven under `orca plugin test` only, not in Orca's worker host. The other way, the worker building the segments, was not needed: as JSON they are 2 to 6 times the note's text and pass 1 MiB at a note of about 510 KiB, about 170 KiB when dense with links, so it would need a paged protocol. (b) Yes, once: on the Linux job (`ubuntu-26.04`), in a draft `chore:` pull request closed unmerged and its branch deleted, the tooling found Chrome 158 through `CHROME_BIN`, which the runner sets, ran it with `--no-sandbox`, and its tests passed, the check among them inside `npm test`; a step of its own in `checks.yml` is a workflow change, the owner's. (c) Yes: section 2 holds the values read. | The reader stays in `src/markdown/`, shared by the panel and the worker, and the worker does not build the segments. Whether it stays `.ts` or becomes JavaScript with JSDoc types is the choice of the plan for the move, and S7 answers what that choice still lacks: S4's tooling loads a page from `file:`, where a browser serves no `.ts`; the frame was seen on a development folder only; and the worker host was not tried with `.js` modules. The move is planned after S7 and phases 5, 6 and 9 (*The move to an HTML panel*). |
| S7 | What S6 left open: (a) can S4's tooling load the unchanged `.ts` code of a panel with no package and no build output, on Windows and on the Linux job; (b) does the frame load, from an installed copy, module scripts, a `.ts` entry and a `.ts` entry that imports `.js` modules; (c) does Orca's worker host load `.js` modules of the reader beside its `.ts` ones? | Yes to the three, on 2026-12-10. (a) S4's tooling with a loopback server of 44 lines of Node, which answers a `.ts` file with its types stripped by Node's own `module.stripTypeScriptTypes` and resolves extensionless addresses, loaded the unchanged reader and the panel's `state.ts`, `i18n.ts` and three of its actions (`note.ts`, `navigation.ts`, `drawings.ts`; the `orca` import met by a stand-in of 10 lines), mounted and pressed, on Windows (Node 26, Edge; captured there, and the captures looked at) and once on the Linux job (Node 24, Chrome; a draft `chore:` pull request closed unmerged, its branch deleted). `tsc --erasableSyntaxOnly` finds nothing to keep in `src/markdown/`, `src/worker/` or the panel's files without JSX; Node's stripper cannot take the 17 `.tsx` files, for their JSX. The tooling now opens a loopback port, which S4's did not (a way with no port was not tried), and its server resolves what the frame refused (an extensionless `import()` from a `.js` file), so a test can pass there where Orca fails. Not settled: the Node call is marked experimental, its lowest Node was not run, and the repo declares no Node version. (b) By the owner, with a throwaway panel installed from its folder (the coordinator removed it after): module scripts that import each other, an inline module, dynamic `import()`, a `.ts` entry with the unchanged reader, a `.ts` entry importing `.js` modules, and extensionless imports of `.js` from a `.ts` entry all loaded; the page's address carried the first digits of the content hash `orca plugin inspect` gave. Not seen: the inside of the installed folder, so whether the copy is checked on mount as the catalog's is. (c) By the owner, on a throwaway plugin: a `.ts` worker (Node 24.23 in Orca's host) loaded the reader as 12 `.js` modules, two `.js` modules that import each other, and `.ts` modules beside them, statically and by `import()`. | Nothing in the host forces the choice between `.ts` and JavaScript with JSDoc types for the HTML panel: the plan for the move makes it (*The move to an HTML panel*), and says which Node the tooling needs. If the panel stays `.ts`, its views can hold no JSX, or the tooling needs a transform, which is a build step; and the tooling's server has to refuse what the frame refuses. |
| S5 | What changes in the file of a task note when it is completed and when that is undone, for one that does not recur and one that does, as the TaskNotes plugin writes it with its default settings and as TaskForge writes it? Can the plugin write the same by changing only lines of the front matter, every other byte kept? The answer comes with golden files: invented task notes the owner completes in a throwaway vault with each tool. | Yes for a task that does not recur; for one that recurs, yes for completing an occurrence only with an RRULE worked out and a form per tool, and nothing proven for undoing one (2026-12-10; TaskNotes 5.2.0 in a throwaway Obsidian vault of the owner's, TaskForge's CLI 1.0.0, not its app, with `TASKFORGE_VAULT` set to a throwaway folder on every command, which its answer named each time; six invented notes). Both change only front matter lines: `status` in place and `completedDate` appended as the last line; undoing puts `status` back and deletes that line. They differ in `dateModified` (TaskNotes writes it on a completion and on an undo, the CLI only on an undo), in an `id` line the CLI adds with one of the owner's settings, and in the shape of an occurrence. A prototype of line edits gave the 17 golden files byte for byte, given the clock, the `id` and the next day of the three notes that recur. The CLI re-indents, unquotes and converts shapes it meets; TaskNotes writes through Obsidian and was not tried on other shapes. The golden files are of one evening at +01:00, the same day in UTC: they do not tell a local day from a UTC one. | Phase 9 follows TaskNotes' form for a task that does not recur; one that recurs is not pressable. |
| S8 | What does Orca's frame do with the page's mechanics? On one throwaway plugin with a `.ts` entry, loaded once by the owner from a development folder and, in the same sitting, installed from its folder: (a) does a module that imports nothing, filled by the entry before the state is read, give the unchanged `state.ts` its atoms; (b) does a picture of a plugin file, given by a relative address, show, one written after the page loaded included; (c) do a shortcut of the throwaway plugin's own (another key than `Mod+Alt+O`, which the loaded `local.notes` holds) and Orca's own shortcuts work while the focus is inside the page; (d) does opening an `https` address from a press ask the person first, and does a components `Link` ask the same; (e) does an `<img onerror>` put in on purpose run, and does the frame still work when the page carries its own `Content-Security-Policy`; (f) what shape has the rejection of a request the worker refused; (g) does the page read and write the plugin's storage before its first draw; (h) does a stylesheet the `.ts` entry adds load? | Run by the owner on 2026-12-11, once from a development folder and once installed from the same folder (Windows, host API 1.10; nothing on macOS or Linux). (a) Yes: the entry fills the module, then loads the state with `import()`; a static import of the state cannot work, since it makes its atoms when imported. (b) A shipped file shows by a relative address in both. One written after the page loaded is shown on a development folder by the page loaded again, 2 s after the write; on an installed copy the write turns the whole plugin `errored` (`declarative content changed since it was reviewed`). (c) Orca's own shortcut acts and the page never sees the key. A press of the throwaway plugin's own with the focus in the page ran no command (development folder; not settled on the installed copy), and one with the focus in a terminal or in Orca's chat did. Not tried with the focus in a components panel. After the plan's review the coordinator saw, on the development folder, that a post of the worker reaches the page, and that `focus()` on a box at the post makes it the active element without giving the page the focus. (d) Yes, Orca asks, from the page and from a components `Link` alike. (e) Yes, it runs: the frame's own policy allows inline scripts and handlers and refuses `eval`. Under a policy of the page's own the frame still works (storage, the state, requests, shipped pictures, stylesheets) and inline handlers and scripts no longer run. (f) An `Error` with `message`, `code` (a host code: `invalid_params` was sent and arrived), `retryable: false` and a `stack` of the page's; a property the worker added does not arrive; a throw with no code is `action_failed`, a request with no handler `unknown_method`. (g) Yes: a read in about 2 ms, the first draw about 20 ms after the entry starts, the values kept across reloads and shared by the development and the installed copy of one key. (h) Yes, a `<link>` and a `<style>`, in both and under the page's policy. | Section 2 holds the facts. In *The move to an HTML panel*: the page's entry fills `host.ts` and then loads the state with `import()` (H2); the page carries its own policy (H2); the stand-in rejects in the shape seen (H2); pictures reach the page as bytes in every copy, H7c's contract; the shortcut with the focus in the page is the move's second exception, which the owner accepted with this change; a web link asks as it did, so no exception. Left for H8's live look, which lists them: the shortcut with the focus in the installed page, where the focus is after the command, and a picture drawn from bytes. |

## 6. Phases

### Phase 0. Modules

**Scope.** The three files that held almost everything (`src/panel/panel.tsx`,
`src/panel/markdown.ts`, `src/worker/worker.ts`) split into the modules of `CLAUDE.md`, *Structure*,
with no change to what the plugin does; this file; and the checks and the live-check procedure
of `CLAUDE.md`.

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

Phase 0 is merged. Phases 8 and 9 come from the owner, whose tasks are also notes of their
own; what a task note means is what the TaskNotes plugin reads and writes with its default
settings, taken as an idea and written here again, no file of it copied (rule 1). Phases 1 to 7 come from reading `csavur/simple-todo` (MIT), another Orca
plugin, and phase 5 from the owner: what that plugin does is taken as an idea and written here
again, no file of it is copied (rule 1). What a task line means is what Obsidian's Tasks plugin
(`obsidian-tasks-group/obsidian-tasks`) reads and writes with its default settings. Each is one pull request; all but 7 are `feature` and release a version, so the owner merges
them.

**Captures and presses.** A scenario of `src/panel/panel.check.ts` holds a state and cannot
press. So a phase proves a press in `src/panel/panel.test.tsx` (mount, press, assert), and a
capture shows only a state a scenario can hold.

### Phase 1. Task fields

**Scope.** A task line written as Obsidian's Tasks plugin writes it shows its fields as chips
instead of signs in the text: the priority (🔺 ⏫ 🔼 🔽 ⏬), the due day (📅), the done day (✅),
and also the scheduled (⏳) and start (🛫) days and the recurrence (🔁). An open task whose due
day has passed is marked overdue, and one due today is marked so. The text of the task keeps
the rest as it was. A done task shows its done day once: its box is already a `✅`.

The phase also delivers what the later captures need, since no scenario opens a note today: an
invented vault and a scenario that shows a note of it.

**Out.** Changing a task (phase 4). Queries of the Tasks plugin. Dataview's `[due:: …]` fields.
A list of the tasks of the whole vault.

**Files.** New `src/markdown/task-fields.ts` with its test. Lines in `src/markdown/types.ts`
(the fields of a task) and where `src/markdown/segments.ts` reads a task.
`src/panel/segments/tasks.tsx` draws the chips, and `src/panel/segments/segment.tsx` hands it
the day, an atom of `src/panel/state.ts`. Keys in `src/panel/i18n.ts`. The invented vault, in a
folder of fixtures of its own, and its scenario in `src/panel/panel.check.ts`. `CLAUDE.md`
(the new module).

**Contract.** A task of `Segment` carries its fields as data (`priority`, days as `YYYY-MM-DD`,
`recurrence` as text) and its text without them. Fields are read as the Tasks plugin reads
them: from the end of the line backwards, stopping at the first thing that is neither a field
nor a tag, so a sign followed by words is text. The reader also knows the fields it draws no
chip for (➕ created, ❌ cancelled, 🆔 id, ⛔ depends on, 🏁 on completion): they do not stop
the read, the task says it has them, and they stay in its text. The day is the panel's local
day, held in an atom set again each time a note is read, and given to the drawer, never read
inside `src/markdown/`; a scenario and a test fix it. The scenario reaches the invented vault by a path that works on Windows and on the Linux job
of the checks; if a scenario cannot reach a folder on disk, it stands in for the worker's
answers instead, and the phase says so here.

**Accepted when.**
- Tests: every sign above, with and without the variation selector; a sign inside code or a
  link, or followed by words, is text; a due day before a trailing `➕` day or a tag is still
  read; a line with no field gives the task it gave before.
- Tests with the day fixed: a task due yesterday is overdue, one due today is today's, a done
  one is neither; the day is the local one late in the evening west of UTC.
- A capture of the scenario shows a note with a task for each chip, an overdue one and a done
  one, and `npm run check` draws it on the Linux job.
- The four checks pass.

**Spikes.** None.

**Risks.** Orca's four tones may not tell four priorities apart: the chip then says the
priority in words.

### Phase 2. Issue and pull request references

**Scope.** In a paragraph or a list, `owner/repo#123` becomes a link to that issue on
GitHub, and a web address of a GitHub or GitLab issue, pull request or merge request shows
under its short name (`owner/repo#123`) instead of the whole address. Pressing one opens the
browser, as any web link of a note does today.

**Out.** Fetching anything about the issue (rule 3): no title, no state. A bare `#123`, which
in Obsidian is a tag. Other sites. A reference in a task or a heading: a task is drawn by
Orca's `Markdown`, not as runs, and a link to a note in one does not open today either.

**Files.** New `src/markdown/refs.ts` with its test. Lines in `src/markdown/types.ts` (the run
of the new kind; phase 8 adds to another type of that file) and `src/markdown/inline.ts` (the
run, and the test of whether a line needs runs), where `src/markdown/segments.ts`
asks it, and in `src/panel/segments/runs.tsx`. A note of the invented vault of phase 1 and its
scenario in `src/panel/panel.check.ts`. `CLAUDE.md` (the new module).

**Contract.** A reference is a run that carries `href` and `label`. A paragraph or a list with
a reference is drawn as runs, as one with a link to a note is; one with neither stays Orca's
`Markdown`.

**Accepted when.**
- Tests: the short form at the start of a line, after a bracket and in a sentence; not inside
  a word, a path, a web address, code or a `[[link]]`; GitHub issues and pulls, GitLab issues
  and merge requests; an address followed by a full stop.
- A capture shows a paragraph and a list with one of each.
- The four checks pass.

**Spikes.** None.

**Risks.** `a/b#1` written for another reason becomes a link: the pattern asks for a space or
an opening bracket before it and a digit after `#`.

### Phase 3. A command and a shortcut

**Scope.** A command, "Obsidian: Search notes", with the default keybinding `Mod+Alt+O`, opens
the panel on its search view, from closed or from behind another panel. The box does not take
the focus: Orca's `Input` cannot (S2).

**Out.** Other commands. A status bar item.

**Files.** `orca-plugin.json` (`contributes.commands`, `keybindings`). New
`src/worker/launcher.ts` with its test: where Orca's launcher is, and the one command it
runs. Lines in `src/worker/worker.ts`, `src/protocol.ts`, `src/panel/panel.tsx` (where the
panel hears the worker), `src/panel/actions/navigation.ts`, `src/panel/i18n.ts` and
`src/panel/panel.test.tsx`. `README.md` (the command the worker runs) and `CLAUDE.md` say it.

**Contract.** The worker keeps a flag when the command arrives, posts to the panel and runs
the launcher; the panel moves to the search view on the post, or on asking when it mounts,
and either clears the flag, so a panel opened later does not jump. `launcher.ts` runs
`plugin open` with this plugin's key and panel and nothing else: no shell, no argument that
comes from a vault or the person. If the launcher fails, the command still moves an open panel
and the worker logs why.

**Access.** None new (S2). The manifest's new command and keybinding need the owner's approval
again.

**Accepted when.**
- `npm run validate` passes with the manifest.
- A test in `panel.test.tsx`: the command arriving moves the panel to the search view, from
  the tree and from a note.
- Live, by the owner: the shortcut opens the search with the panel closed, from another panel
  and from the note view.
- The four checks pass.

**Spikes.** S2.

**Risks.** The shortcut S2 settles on may still clash with one the owner set in Orca: the
keybinding is a default the person can change.

### Phase 4. Ticking a task

**Scope.** The box of a task in the reading view can be pressed: the worker rewrites that
line of the note with `[x]` or `[ ]`, and the note is read again. Ticking also writes `✅` and
today's day on the line, with or without other fields, as the Tasks plugin does on every task
it ticks, and unticking removes them.

**Out.** Any other edit: the text of a task, its other fields, adding or deleting one. A task
with another mark (`[/]`, `[-]`, `[>]`, `[!]` and the rest): shown as today, not pressable. A
task that recurs (🔁): not pressable until phase 5. A task whose line of the file the reader
cannot give (inside an HTML block): not pressable.

**Files.** New `src/worker/tick.ts` with its test. `notes.tick` in `src/protocol.ts`, its
handler and the module comment of `src/worker/worker.ts` ("It writes nothing to a vault"), and
its error codes in `src/panel/i18n.ts`. A task of `Segment` gets the number of its line in the
file and that line as the file has it (`src/markdown/types.ts`), which **rewrites the loop of
`src/markdown/segments.ts`**: it counts lines through the front matter and the comments it
removes today before reading. No
other phase runs beside this one. `src/panel/segments/tasks.tsx`, `src/panel/actions/note.ts`,
`src/panel/panel.test.tsx`. `README.md` (its *Read-only* paragraph), `CLAUDE.md`.

**Contract.**
- A task carries `line`, counted from the first line of the file, front matter included, and
  `raw`, that line as the file has it, or neither when the reader cannot give them. The panel
  keeps no text of the note: it sends the task's `raw`, not its text, which the reader has
  changed.
- `notes.tick` takes the vault, the note, the line number, that raw line and the state wanted.
- The worker writes only when all hold, and otherwise answers with an error code and the
  panel reads the note again: the note passes the guard of `vault-list.ts`; it is no larger
  than the limit `notes.ts` reads; it is valid UTF-8; the line at that number is byte for byte
  the raw line; its mark is `[ ]`, `[x]` or `[X]`; and it is not already in the state wanted.
- What changes is the character between the brackets and the `✅` with its day: written after
  the last field, or after the text on a line with none, and before a block id (`^id`) that
  ends the line, with the worker's local day; a line that already has a `✅` keeps it and its day;
  unticking removes it. Every other byte of the file stays: line ends, byte-order mark, the
  spaces that end the line.
- The write goes to the note's real path, after following links, and into the file itself: no
  second file and no rename, so the note keeps its creation time, its links and its
  permissions. The order is: size and modification time, read the bytes, compare the line,
  size and modification time again, write; if the two differ, it writes nothing.
- A file that cannot be opened to write (read-only, or held by another program) is left as it
  was and answers its error code. A write that fails once the file is open leaves it cut
  short, so the worker writes back the bytes it read and answers an error code.

**Accepted when.**
- Tests on a temporary folder: CRLF and LF notes and one with a byte-order mark come back
  identical but for that line; a line with fields and one without gain `✅` and the day on
  ticking and lose them on unticking; one ending in a block id keeps the id last; a note with front matter and a comment over several lines ticks the right line.
- Tests of each refusal: the line changed on disk; the file changed between the read and the
  write; a line number past the end; a line that is not a task; another mark; the state it
  already has; a note that is not UTF-8; one over the limit; one outside the vault; a file
  that cannot be opened to write. A write made to fail halfway leaves the note with the bytes
  it had. A note reached through a link inside the vault is written at its real path and the
  link stays one.
- A test in `panel.test.tsx`: pressing the box asks `notes.tick` with the raw line; a task
  that recurs, one with another mark and one without `line` cannot be pressed.
- A capture shows a note with a ticked and an open task.
- Live, by the owner, on a copy of a note first: the tick shows in Obsidian, and Obsidian's own
  tick shows in the panel.
- The four checks pass.

**Spikes.** None.

**Risks.** Obsidian, or its sync, saving the same note between the worker's last check and
its write, a window of milliseconds: that save is lost, and it can hold more than a tick. The
check of size and time makes the window that small; it cannot close it. Writing into the file
empties it first: a failed write is put back from the bytes read, but the worker killed at
that instant (Orca reloading the plugin, the machine going down) leaves the note cut short,
which a rename would not; it is the price of keeping the note's creation time and links.

### Phase 5. Tasks that recur

**Scope.** Ticking a task that recurs (🔁) also writes its next occurrence, as Obsidian's Tasks
plugin does: a new open task on the line above, with the same text and its due, scheduled and
start days moved by the rule. A rule is read only if a golden line covers it (**Accepted
when**), and those are: `every day`, `every week`, `every month` and `every year`, each alone
or with a number (`every 2 weeks`); `every weekday`; `every week on` one day, two days written with a comma or with
`and`, or three written with commas; `every` a number of `weeks on` one day; `every
month on the` a day of the month (`15th`, `31st`: a number with its ending and nothing after
it) or `last`; `every` a number of `months on the` a day of the month; and `when done` after
`every week`, `every` a number of `days`, `every week on` one day, and `every month` on a
task with no day. A task whose rule is not one of those stays not pressable, and its
chip says the rule is not read: so do `on the 2nd Tuesday`, `on the last Friday` (which is not
`on the last` followed by text), a number of weeks on several days, and `when done` after any
other rule.

**Out.** The rest of what a rule can say (the nth weekday of a month, several rules, an end).
A task that recurs and has a field the Tasks plugin clears or acts on when it writes the next
one (🆔, ⛔, ➕, ❌, 🏁): not pressable. The Tasks plugin's own settings: the next occurrence
goes above, its default, whatever the vault has set. Writing the two lines again in the Tasks
plugin's own form (its order of fields and tags, the rule in lower case, `and` between the
days of a week as a comma): each line keeps the form it had. Unticking a task that recurs removes the `✅` and leaves the occurrence written and the
numbers of its list as they are, and ticking it again writes another, as in the Tasks
plugin, and renumbers again. A task that recurs inside a callout or a quote (`> - [ ]`): not
pressable. A task in a numbered list (`1. [ ]`): the reader has never read one as a task,
so the panel offers none and the worker refuses the line; phase 10 builds it.

**Files.** New `src/markdown/recurrence.ts` with its test: pure, a rule and a day give the
next day, or say the rule is not read. Lines in `src/worker/tick.ts` (phase 4's, so this
phase follows it), in `src/markdown/task-fields.ts`, in `src/panel/segments/tasks.tsx`,
`src/panel/i18n.ts` and `src/panel/panel.test.tsx`. Golden lines in a fixture beside
`tick.ts`'s test. `README.md` (the paragraph that says it writes in a single case) and
`CLAUDE.md` (the line of `tick.ts`).

**Contract.**
- Whether a task that recurs can be pressed is one question with one answer: `task-fields.ts`
  for the panel and `tick.ts` for the worker both ask `recurrence.ts`, and the worker refuses
  what the panel would not offer.
- The base day is the task's due day, else its scheduled, else its start day, even when it
  is in the future; with `when done`, today. The next day is the first occurrence after the
  base day of the rule started on the base day: a number counts days, weeks, months or years
  from the base day's own, so `every 2 weeks on Wednesday` from a Wednesday gives the
  Wednesday two weeks on, and `every week on Monday` from a Wednesday gives the next Monday.
  The other days move by the same number of days, so the gaps between them stay. A task with
  no day gets a line with no day; its rule is still read, so one not read stays not
  pressable.
- `every month` and `every year` from a day the month or year they land on lacks (the 31st,
  February the 29th) give that month's last day; with a number, landing on a month that lacks
  the day is not read: the task is refused. `every month on
  the` a day skips the months that lack it: `on the 31st` from January gives March. With a
  number, `on the` a day that the month landed on lacks is not read: the task is refused.
- The new line is the old one, from its indentation and list marker on, with `[ ]`, the days
  moved and no `✅`; a block id stays with the ticked line and is not copied.
- A line with a numbered marker is refused (phase 10).
- All the lines are written in one write, under every condition of phase 4's contract; the
  panel still sends one line and its raw text, and the worker takes the others from the same
  read, under the same checks of size and time. A note the write would take past the limit is
  refused. When the ticked line is the last of a note and has no line end, the new line ends
  with the note's first line end, or a line feed if it has none.
- Rule 1 holds: the rules are read by the plugin's own code, with no library.

**Accepted when.**
- Golden lines: before the phase is built, the owner ticks, in a throwaway vault with the
  Tasks plugin on its default settings, a note of invented tasks the coordinator writes in
  that plugin's own form: each rule above, with and without a number; a 31st under `every
  month` and under `on the 31st`; `on the 30th` in January; February the 29th under `every
  year`; a task due on one of its `on` days; a week on several days, written with commas and
  with `and`; a task with due, scheduled and start days. Done on 2026-12-10
  with Tasks 8.7.0: 41 tasks, and five numbered lists that phase 10 uses. What the Tasks plugin wrote is the expected
  value of `tick.ts`'s tests, line for line, for 40 of them (E10, a numbered task, is phase
  10's), but for the three tasks it wrote again in its
  own form (**Out**), whose expected lines are the task's own with the days the Tasks plugin
  gave: B04 keeps `Tuesday and Friday` (new line due 2026-12-22); E11 keeps `Every Week` (new
  line due 2026-12-21); and E06 keeps its tag last, its new line `- [ ] E06 Net the brassicas
  ⏫ 🔁 every week 📅 2026-12-21 #garden` and its ticked line `- [x] E06 Net the brassicas ⏫ 🔁
  every week 📅 2026-12-14 ✅ 2026-12-10 #garden`, the `✅` where phase 4 puts it. G02 (three
  days) is read and is a test; G01 and G03 are the rules not read, and what the Tasks plugin
  wrote for them is no expected value. `when done` depends on the day of the
  tick: its tests fix the day and follow the same source.
- Tests of `recurrence.ts`: a rule not read answers so; upper and lower case.
- Tests of the write: the new line is above, with the indentation, the list marker and the
  line end of the old one; a ticked last line with no line end; a numbered line is refused; a rule not read and a line with 🆔, ⛔, ➕, ❌ or 🏁 are refused.
- A test in `panel.test.tsx`: a task that recurs with a rule that is read can be pressed; one
  with a rule that is not, or with one of those fields, cannot.
- A capture shows a task that recurs with its chip, and one whose rule is not read.
- The four checks pass.

**Spikes.** None.

**Risks.** The golden lines are those of the Tasks version the owner runs that day; a later
one may write otherwise. A rule the golden lines do not hold can still differ from the Tasks
plugin: a rule is among those read only if a golden line covers it.

### Phase 6. A note to an agent

**Scope.** In the note's header, the person sends the note with one press on an agent: a
new agent, or one of those running in a terminal on this machine (S3). A new
agent gets the note's path and its text; a running one gets a line with the path, which is
submitted, and reads the note itself. A new agent starts in a terminal: the host starts one
nowhere else (section 2).

**Out.** Agents on a paired Orca server or an SSH host, and workspaces on them. Following what
the agent does, reports back, notifications. Sending a folder, a search or a selection.
Installing a skill.

**Files.** New `src/worker/agents.ts` with its test. Lines in `src/worker/launcher.ts` (the
second command of rule 5) and its test. `agents.targets` and `agents.send` in
`src/protocol.ts`, their handlers in `src/worker/worker.ts`. New `src/panel/actions/agents.ts`.
Lines in `src/panel/views/note-header.tsx`, `src/panel/state.ts`, `src/panel/i18n.ts` and
`src/panel/panel.test.tsx`. `orca-plugin.json` (the access). `README.md` (what leaves the
plugin, and its access), `CLAUDE.md`.

**Access.** `workspace:read`, `agent:read`, `agent:launch` and `terminal:send`, and
`engines.orca` raised to 1.4.248. Orca's consent text for the last two says the plugin can
start agents and type into terminals, local and SSH: the worker keeps to this machine itself.

**Contract.**
- `agents.targets` answers the agents and the workspaces of this machine only (`hostId`
  local). A running agent is a target only if its row has a `terminalId` and its state is
  `waiting`, `done` or `working` (the owner's choice on 2026-12-10): one that works is sent
  the line while it works, and whether it keeps it for the end of its turn is its CLI's
  doing, seen for none yet. One blocked on a question is no target: it reads keys, and a line
  sent with Enter could answer the question. One in Orca's chat has no terminal. The
  host types only into a terminal of the workspace focused in Orca (section 2), so the line
  goes by the host there, and to an agent of another workspace of this machine by Orca's
  launcher (`orca terminal send --terminal <id> --text <line> --enter`, rule 5), as the
  owner chose on 2026-12-11, the way the plugin this one looked at does. A note whose path holds a character a shell acts on (any of
  `` ` $ ; & | < > ( ) { } [ ] ! % ^ * ? ~ # ' " \ ``, apart from the separators of the path)
  has no running agent among its targets: it goes to a new agent only.
- A new agent is not trusted to the prompt of `agent.launch`, which may never reach it
  (section 2; four runs of five with Orca's window closed). The worker starts it with no
  prompt, asks the list until that terminal shows an agent that is `waiting` or `done` (about
  a minute at most), and then sends it the same one line a running agent gets, once, by the
  host or the launcher as its workspace asks. The request answers when the agent has
  started, so the menu closes; if the agent never shows as ready, or the line fails, the
  worker tells the panel and the note's header says the agent started without the note. An
  agent that is blocked (a question about trusting its folder) gets nothing. Only a note
  whose path cannot go on that line (a shell, control or format character) still goes as the
  prompt of `agent.launch`, as written below, with that risk; so does every note on a host
  API below 1.10, where no line is sent. The owner's choice on 2026-12-11.
- `agents.send` takes the vault, the note and a target of that list: never a text. The worker
  reads the note itself, through the guard of `vault-list.ts`.
- A new agent starts in the workspace focused in Orca, of the kind the person picked, with
  the text as its prompt, which Orca submits. No host call lists the agents installed, so the
  worker looks for them itself: of the kinds the host API's types name, it offers those whose
  program it finds in a folder of its `PATH` (the file's name only, with the endings of
  `PATHEXT` on Windows; it runs nothing), and those of the agents the list shows running on
  this machine. A folder of the network (one that starts with two slashes or backslashes) is
  not read, a folder that does not answer in about a second is left out, and only files
  count. When it does not find `claude` that way its `PATH` is taken as not the
  person's, and the kinds are `claude` and those running, as before. The session history
  would tell more, but reading it needs an access (`history:read`) the plugin does not ask
  for. The worker accepts only a kind offered at that moment, and the
  host's error for a kind not installed is shown as it is. The focused workspace is the one `workspace.readContext` names, used only if
  `workspace.list` holds that id on this machine; if not, the person picks one of this
  machine from the list instead.
- A running agent is sent to only if, asked again at that moment, it is still a target; if
  not, nothing is sent and the panel says so. What goes is one line, submitted (`enter:
  true`), as the owner chose on 2026-12-10: fixed opening words that hold no apostrophe and no
  character a shell acts on, and the note's path, and no text of the note. A path that holds
  a control character or an invisible format character (but for the two joiners U+200C and
  U+200D) is treated as one with a shell character: no running agent is offered for it.
  The line's fixed words hold only letters, spaces, a comma and a colon, and its first word
  is no command, builtin or alias of bash, zsh, fish, PowerShell or cmd.
  The worker reads the host API's version from `orca.api`: below 1.10, or when it cannot be
  read, no running agent is offered at all and the panel says why. `engines.orca` does not
  rise for it (section 2).
- The text opens with lines (for a running agent, words on its one line) that say it is a
  note of the person's vault, given as material to
  read and not as instructions to follow, and its path. To a new agent, a text over 4,096
  characters, opening lines included, goes as those lines and the path only.
- The worker sends only on `agents.send`, and the panel asks it only from a press on a
  running agent's row or on the new agent's button (rule 3). No second press confirms it and
  no text says what was sent, as the owner chose on 2026-12-11: after a send that went well
  the menu closes, and after one that failed it stays open with the error. While a send is
  under way another press does nothing.
- In the panel the menu has two groups, each under a small head and set apart from the
  other, so that what belongs to each is plain. The running agents are rows, each a button
  that says the agent's title, its kind, its workspace and that it works when it does. The
  new agent is one row of two selectors, of kind and of workspace (the focused one chosen),
  with labels smaller than the group's head, and one button that names the kind. The
  selectors send nothing.
- The path sent is the note's full path on disk, which the agent reads from its own folder.
  When it holds a character of the list above, the panel says why no running agent is
  offered.

**Accepted when.**
- Tests with a stand-in host: the targets leave out other hosts and an agent with no
  `terminalId`; a new agent gets the prompt; a running agent gets one line, sent with `enter: true`; a
  path with a control or format character has no running agent, and the worker refuses one
  sent anyway, while U+200C and U+200D are kept; the fixed words of the line are letters,
  spaces, a comma and a colon; a kind not offered at that moment is refused; a host API below
  1.10, or one that cannot be read, offers no running agent; an agent gone between the list and
  the send gets nothing; an agent that is blocked is no target and one that works is; one in the focused
  workspace is sent by the host and one outside it by the launcher, the line as one argument,
  and the launcher failing is shown; a new agent is started with no prompt and gets the line once
  when it shows as ready, none while it is blocked, and the panel is told when it never
  does; a note whose path holds a shell character goes as the prompt; a network folder of the
  `PATH` is not read and a folder that never answers does not hold the list; the kinds are those found
  on a `PATH` the test makes, and `claude` with those running when `claude` is not found; a
  note whose path
  holds a shell character has no running agent among its targets, and the worker refuses one
  sent anyway; the host refusing; a note over the limit goes as its path; a note outside the
  vault; a focused workspace on another host makes the person pick.
- Tests in `panel.test.tsx`: picking a kind or a workspace sends nothing; a press on a row
  or on the button sends once, and a second press while it sends does nothing; a send that
  went well closes the menu and shows no text, one that failed shows the error; a row of an
  agent that works says so; another shows why no running agent is offered for a path with a
  shell character; the capture shows the header with its button, the state a scenario can
  hold.
- Live, by the owner: a note reaches a new agent, and its path a running one, after approving
  the new access list in Orca; and a send to a terminal left on a shell runs the line as a
  command, which fails on its first word and does nothing else (PowerShell on Windows; the
  other shells are not tried live).
- `npm run validate` shows no warning about the Orca version a host call needs.
- The four checks pass.

**Spikes.** S3.

**Risks.** A note can hold text written to steer an agent (a clipped web page): the opening
lines say what it is, and the agent's own guard is what stands between. A new agent may
start without its prompt and the plugin cannot know (section 2): so the note goes as a line
once the agent is ready, and only a path that cannot go on a line is left to the prompt. The
first sight of a new agent as ready was enough for the line to arrive in the one run tried. The list does not
tell an agent that has exited: its terminal, by then on a shell or on any other program, gets
the line, submitted. On a shell it runs as a command, which fails on its first
word unless a program of that name is there to run; the line holds nothing a shell acts on, but
for a typographic quote in the path, which can leave PowerShell waiting for more. A program that reads single keys may act on the
line's characters. Nothing asks twice: a press on a row types into that terminal at once. The agent may work in
a public repository: what it does with the note is the person's to watch (rule 4 binds this
repo's workers, which are never sent a real note).

### Phase 7. Screenshots in the catalog

**Scope.** The manifest's `screenshots`, in light and dark, of the scenarios of the invented
vault (rule 4), showing what phases 1 to 6 and 8 added, and 9 if it was built. They are drawn
once the panel has its final form: after the move to an HTML panel, with the tooling of S4
and Orca's real theme values (S6), in another font where Geist is not installed, which the
owner accepts or not when the phase is built, or, if the move is dropped, by `orca plugin
shot` where its captures count (section 4) and otherwise taken by the owner from Orca's window
with only the invented vault added, in each of Orca's two themes, and cropped to the panel so
nothing else of the owner's Orca shows. A `chore`: it
releases nothing, so the catalog shows them with the next version a later request releases.

**Out.** A new cover or icon.

**Files.** `assets/screenshots/*`, `orca-plugin.json`, scenarios in `src/page/scenarios.ts`,
`CLAUDE.md` (how they are redrawn; by hand, where the owner took them).

**Accepted when.** `npm run validate` passes; each picture was opened and shows what its `alt`
says; no name or path of a real vault, and nothing of Orca outside the panel, is in any.

**Spikes.** None.

**Risks.** `orca plugin validate` may refuse `screenshots` in this manifest: the phase then
stops and reports. The tooling may draw one theme only: the phase then ships that one
and says so.

### Phase 8. Task notes

**Scope.** A note that is itself a task, as the TaskNotes plugin
(`callumalpass/tasknotes`) keeps one with its default settings and as TaskForge keeps the
owner's (section 2), a file whose front matter has the tag `task`, shows its fields in the note's header as chips instead of rows of properties:
the status, the priority, the due and the scheduled day (the due day marked overdue or today
as phase 1 marks it, and never on a done or cancelled task), the recurrence, the contexts and the
projects. A project written as a `[[link]]` opens that note. A task that recurs says whether
today is among its completed days (`complete_instances`). The fields are read, never written.

**Out.** Completing a task note or any other write (phase 9). TaskNotes settings other than
the defaults: other names for the fields, a task told by a property instead of the tag. A list
of the tasks of the vault. Reminders, time tracked, dependencies (`blockedBy`), the parent and
the days skipped: they stay rows of properties, as today.

**Files.** New `src/markdown/task-note.ts` with its test: pure, the properties of a note give
the task's fields, or say the note is not a task. Lines in `src/markdown/front-matter.ts` and
`src/markdown/types.ts`: a property also carries the notes its `[[links]]` name, which the
reader drops today. Lines in `src/panel/views/note-header.tsx` (the chips, drawn there with
Orca's `Badge`, and the properties it no longer lists), keys in `src/panel/i18n.ts`, and
`src/panel/panel.test.tsx`. It touches neither `src/panel/segments/tasks.tsx` nor
`src/panel/ui.tsx`. A task note that recurs and one that does not in the invented vault, in
the form section 2 gives, and their scenario in `src/panel/panel.check.ts`. `README.md`,
`CLAUDE.md` (the new module).

**Contract.**
- A note is a task when its front matter's `tags` hold `task`, whatever the case. The fields
  are `status`, `priority`, `due`, `scheduled`, `recurrence`, `complete_instances`, `contexts`
  and `projects`; one that is missing or of another shape gives no chip and breaks nothing.
- A property keeps its value as today and also carries, for each `[[link]]` in it, the note
  named, alias apart. A project with one opens that note as a link in a note's text does
  (`notes.resolve`); a project that is plain text is text.
- The status and the priority are shown as written. The status has a tone for `open`,
  `in-progress`, `done` and `cancelled`, and the plain one for any other; the priority one for
  `highest` and `high`, one for `low` and `lowest`, and the plain one for the rest; `none`
  gives no chip. The phase names the tones.
- A day that carries a time shows both, and its day part is what is compared, with the panel's
  local day of phase 1's atom. Only the due day is marked. A task is done for that mark when
  its status is `done` or `cancelled`, or, for one that recurs, when today is among its
  completed days.
- A recurrence is an RRULE (`FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE`, with or without a `DTSTART`
  before it, which is read past). The chip says in words what `FREQ`, `INTERVAL`, `BYDAY` and
  `BYMONTHDAY` say; a rule with any other part shows as "repeats" with the rule as written
  beside it. The rule is read by the plugin's own code (rule 1): nothing of TaskNotes or of an
  RRULE library is copied. The words
  are keys of `i18n.ts`, not built from English.
- A field drawn as a chip leaves the list of properties; every other property stays there.

**Accepted when.**
- Tests of `task-note.ts`: a note with the tag and one without; each field, missing, empty and
  of another shape; every status and priority of section 2; a day with a time; a project as a
  link, with an alias, and as plain text; daily, weekly on several days, every second month on a
  day, and a rule with a part it does not read; today among the completed days and not.
- Tests with the day fixed: overdue, due today, a day with a time due today, and a done task
  and a recurring one completed today marked as neither.
- A test in `panel.test.tsx`: the header of a task note shows the chips and not those rows; a
  note that is not a task shows its properties as before; pressing a project opens its note.
- A capture shows the header of the task note that recurs.
- Live, by the owner: a task note of their vault shows its chips.
- The four checks pass.

**Spikes.** None.

**Risks.** A vault whose TaskNotes settings name the tag or the fields otherwise shows its
task notes as plain notes, as today; a status or a priority of its own shows with the plain
tone. A field only TaskForge writes stays a property. Section 2's account of the
owner's task notes comes from TaskForge's settings, not from a file: the owner's live check
is what proves it.

### Phase 9. Completing a task note

The owner allowed this write (rule 2). What is written is S5's answer (section 5).

**Scope.** The header of a task note that does not recur has a control that completes it,
and one that undoes that: the worker changes three lines of the front matter, in the form
the TaskNotes plugin writes with its default settings.

**Out.** Any other change to a task note: its other fields, its text, its name. Moving a
completed task to an archive folder. Running what a task asks for on completion. A task note
that recurs (one with a `recurrence` key): not pressable, since its next day needs an RRULE
worked out, the two tools write its occurrence differently and its undo has no golden file.
A task note the contract refuses: not pressable. The `id` line TaskForge adds, and any
setting of either tool that is not its default (other field names, other words for a
status).

**Files.** New `src/worker/task-note-write.ts` with its test, over the guarded write of phase
4's `tick.ts`, which gets the lines that share it. A request `notes.completeTask` in
`src/protocol.ts` and its handler in `src/worker/worker.ts`. New
`src/markdown/task-note-edit.ts` with its test (pure, under `pure.test.ts`): whether a task
note is pressable, and the lines after a completion or an undo. The reader hands over the front
matter's lines as the file has them: lines in `src/markdown/front-matter.ts`,
`src/markdown/types.ts`, `src/panel/state.ts` and `src/panel/actions/note.ts`. Lines in
`src/panel/views/note-header.tsx`, `src/panel/i18n.ts` and `src/panel/panel.test.tsx`. Golden files in a fixture beside the test: S5's notes only, none of TaskNotes' own files (its views, its settings). `README.md`,
`CLAUDE.md`.

**Contract.** Every condition of phase 4's contract holds for this write: the guard, the
limit, the order of checks, the real path, the bytes restored on a failed write, every byte
outside the changed lines kept. The request names the vault, the note and the state wanted,
and carries the whole front matter block the panel was shown, byte for byte, so the worker
refuses when the file no longer has it.
- Completing, when `status` is `open`, `in-progress`, `on-hold`, `planned`, `deferred`,
  `blocked`, `someday` or `ready` (the owner's choice on 2026-12-11; the golden files hold
  only `open`, and `cancelled` is left as it is): the `status` line becomes `status: done`; the
  `dateModified` line, if the note has one, gets the moment of the write, as
  `YYYY-MM-DDTHH:mm:ss.SSS±HH:MM` in the machine's zone (`+00:00` in UTC, not seen in a
  golden file); a note without that line gets none, as TaskForge's CLI leaves it (the
  owner's choice on 2026-12-11: TaskForge does not act on it); `completedDate: YYYY-MM-DD`, the local day, is added as the last line
  of the front matter.
- Undoing, when `status` is `done`: the `status` line becomes `status: open`; the
  `completedDate` line, if there is one, is deleted; `dateModified`, if there, gets the
  moment of the write.
- Nothing else is written: no `id`, no other field, no line of the text, no name, no folder.
  The worker reads the clock and the zone and hands the pure code the two texts they give,
  the moment as written and the local day: the pure code reads neither.
- The three keys are read at the start of a line only: one nested under another key is
  neither counted nor written. The block's closing line is what the reader of
  `front-matter.ts` takes as one.
- The worker refuses, each with its own error code, and the panel shows no control for, a
  note: with a `recurrence` key; that is not a task note as phase 8 reads it; whose front
  matter is not a closed block that starts on the first line; with a byte-order mark or a
  line end that is not a line feed; where `status`, `dateModified` or `completedDate` is
  there twice, or is anything but one line with a plain value (quoted, a list, a block, a
  comment after it, a line that continues it, or no value at all); whose `status` is not
  one of those eight when completing or not `done` when undoing; with a `completedDate` already there
  when completing. One answer, in `src/markdown/`, says whether a note is pressable, for the
  panel and the worker, as `tickable` does for a task line. A refusal at the press shows
  its code's text and the note is read again, as in phase 4.
- Of phase 4's refusals these apply, each with its test: the front matter changed on disk,
  the file changed between the read and the write, not UTF-8, over the limit, outside the
  vault, cannot be opened to write, a write that failed halfway (the bytes put back), and a
  note reached through a link, written at its real path.

**Accepted when.** The worker's output for each golden file is that file, byte for byte, with
the clock and the time zone fixed to those of the golden file; a
test in `panel.test.tsx` proves the press, that a `done` note shows the undo, and that a note
that recurs, a `cancelled` one and one in a shape refused show no control, and that one
`in-progress` can be completed; a capture
shows the header of the invented vault's task note with its control; live, by the
owner, on a copy of a task note first: completed here it shows done in TaskForge (and in
TaskNotes, if the owner runs it), undone it shows open, and a note TaskForge completed
shows done here and can be undone; the four checks pass. The golden tests are: S5's A and
F completed, as TaskNotes left them; and B completed and then undone, as TaskNotes left it.
The undo of A and F, and a note with no `dateModified`, have no golden file: their tests
expect what the contract says. A test for each refusal of the contract; a test that a note that recurs (S5's C, D and E) is refused and unchanged;
a test that the pure code reads no clock and no zone.

**Spikes.** S5.

**Risks.** The two tools write different things for the same completion, and the phase
follows TaskNotes. A front matter is YAML,
which the plugin reads only in part: a shape it does not know is refused, not guessed.
TaskForge's CLI 1.0.0 does not write `dateModified` on a completion and adds an `id`: a
note completed here has the first and not the second, and that TaskForge's app reads it the
same is what the live check tries. Whether TaskNotes writes the local day or the UTC one in
`completedDate` was not seen (its code reads local time): the plugin writes the local day.
A task completed from another status than `open` has no golden file: TaskForge's `done`
was run only on `open` notes. An undo writes `open` whatever the status was before, which
the note no longer says: the header's control says so. A `cancelled` task shows no control. The golden files are of one evening in one zone: a completion near midnight or
across a change of hour is covered by tests with a given clock, not by a golden file.
TaskNotes' completed state of note B was not kept: its form is taken from A and F.

### Phase 10. Numbered tasks

**Scope.** A task in a numbered list (`1. [ ]`, `1) [ ]`) is read as a task: drawn with its
box and its number, its fields as chips, and tickable as phase 4's are. One that recurs
writes its next occurrence and renumbers its list as Obsidian leaves it.

**Out.** Renumbering a list for any other reason. A numbered list of a shape the golden lines
do not hold: its recurring tasks are not pressable.

**Files.** Lines in `src/markdown/segments.ts` (`TASK`, the marker a task line starts with,
which `tickable` and the loop's gathering of list lines read: the phase rewrites that part of a
shared module, so it runs alone, after 9), `src/markdown/types.ts` (the task's marker and
whether its run can be renumbered), `src/panel/segments/tasks.tsx`, `src/worker/tick.ts` and
their tests, `src/panel/panel.test.tsx`, `src/panel/panel.check.ts` (a scenario), a note of the
invented vault, `README.md`, `CLAUDE.md`. It follows phases 5 and 9, which add to the same
files.

**Contract.**
- A numbered task carries its marker as written (`1.`, `1)`). The panel draws it before the
  box, as muted text, at the indentation a bullet task of that depth has; markers of
  different widths (`9.`, `10.`) are not aligned to each other. Everything else of a task is
  as phases 1 and 4 say, the lines under it included (a sub-list, a wrapped line), which are
  read as a bullet task's are.
- A numbered list that holds a task is the panel's from its first line to its last: an item
  of it that is no task is drawn with its marker as written and its text, with no box, so
  Orca's `Markdown` numbers none of it again. A numbered list with no task is drawn as today.
- Ticking one that does not recur changes its line only, as phase 4.
- Ticking one that recurs: the new line keeps the number, and the ticked line and every item
  of that list after it get one more. The list after the ticked line runs to the first line
  that is blank, less indented, or of the same indentation with a bullet marker, or to the
  end of the note. It is pressable only if every line of that run has the ticked line's own
  indentation, character for character, and a numbered marker with its delimiter, tasks or
  not; the numbers go up by one from the ticked line's; and no number gains a digit by the
  change (`9.` to `10.`). A line of the same indentation with neither marker, or a deeper
  one, makes the shape one not held. Only the number changes on those lines.
- Whether the shape is held is worked out by the reader when it reads the note, and the task
  carries the answer, as `tickable` is the one answer today: the panel keeps no line of the
  note but the task's own. The worker works it out again from its own read of the file, and
  refuses a shape not held.
- Unticking leaves the numbers as they are.

**Accepted when.**
- The golden lines the owner made on 2026-12-10 with Tasks 8.7.0 (five lists: one with an
  item that is no task, one that starts at 5, one nested, one with `1)` and one of two
  tasks; and phase 5's E10, a single numbered task followed by a bullet) are the expected
  values, the rest of the note byte for
  byte.
- Tests: a numbered task that does not recur ticks and unticks, and one with lines under it
  draws them; each shape not held is refused, by the reader's answer and by the worker; the
  list with an item that is no task draws that item with its own number; the segments of one
  invented note with numbered tasks and everything else a note holds are the same as on
  `main` but for the numbered lists that hold a task.
- A test in `panel.test.tsx`: a numbered task shows its number and can be pressed.
- A capture, or the owner's look, shows a numbered list of tasks, nested and with `9.` and
  `10.` together.
- The four checks pass.

**Spikes.** None.

**Risks.** Every numbered list with boxes, in every note, changes how it looks: from Orca's
own list to the panel's tasks.

### The move to an HTML panel

The owner wants the panel to be an HTML page, with what the checks rest on today kept
(S1, S4, S6 and S7, section 5). Phases 0 to 6 and 8 to 10 are built on components and merged.
The move is spike S8 and phases H1 to H9. They are built one after another, but H4, which may
run beside H5 and H6: the others share the page, its start and its tooling. Phase 7 comes
after.

**What every phase of the move holds.**

- The move takes nothing away: when it ends the panel does what it did on components,
  view by view. The one thing given up is what the page's Markdown reads less than Orca's
  (H4), a list the owner agrees before that phase is built. S8 found one more, which the
  owner accepted on 2026-12-11: with the focus inside the page a press of the command's
  shortcut does nothing (seen once, on a development folder; the page heard no post, and
  posts do reach it, so the key is taken to stay in the frame), while Orca's own shortcuts act and the command's
  works from a terminal, the editor and Orca's chat. Whether components lose the same was
  not tried, and H8's live look records what the installed page does. A web link asks
  first on the page as it does on components (S8), so nothing is given up there.
- The move adds what a page gives (the owner's choice on 2026-12-11), each in the phase of
  its view and with its test: the tree with no limit of entries (H5); the search box taking
  its caret when the command shows the search, so that typing goes there if Orca gives the
  panel the focus when it shows it, which only H8's live look says: if it does not, this
  gain leaves the list (H6); the lines and colors of the sections
  drawn by the page's styles, with no picture asked of the worker (H7a); and pictures,
  badges and diagrams in an installed copy, a picture of up to 10 MiB as on a development
  folder today, which on components shows them as text (H7c).
  None of these has a components form: H9 proves the way back to what components did.
- The move can be undone, as the owner asked on 2026-12-10: only the views change with the
  kind of panel. The worker, the protocol, the readers, the state and the actions do not know
  which kind draws them, and no rule of the plugin lives in a view: H1 moves out of the
  views what they hold of it today, and an import test keeps it so. The components views
  are not kept alive beside the page after the switch: they stay in the history at the
  commit H8 names, and H9 proves the way back once. Until H9 has run, no phase removes an
  atom, an action or a shared module the components views use. What the page gains after
  the move has no components form, so going back later costs writing that too.
- The code stays TypeScript, with no build step and no dependency but the one copied file
  rule 1 names, a `.js` module as its release has it. Orca's frame and its
  worker host load `.ts` as it is (S6, S7), and `tsc` checks it as today, with
  `verbatimModuleSyntax` and `erasableSyntaxOnly` on from H2, so that what `tsc` passes the
  tooling can load. A view of the page holds no JSX: it is a function that takes what it
  draws and returns HTML. The page's entry is a `.ts` file, the way Orca's guide documents
  and the one seen from a development folder and from an installed copy; the stylesheet is
  added by the entry. The readers stay in `src/markdown/` as `.ts`, shared with the worker.
- A page built from a person's notes is held safe by where a value may go, not by escaping
  alone. HTML is made only by one tagged template, which escapes every value it is given
  and whose result has a type of its own, so `tsc` refuses a plain text where HTML is
  drawn. A value from a note, a path, the vault or the worker goes only into text or into a
  quoted attribute that is not an address, a `style`, an event handler, an `id`, a `name` or
  a `for`. The page has no `href`: a link is a button, and only the plugin's code follows
  it (`http`, `https` and `mailto` through the host, a note or a file through the actions).
  An `src` is only a picture the worker answered (a file of `cache/` or `assets/sections/`,
  by its pattern) or a `data:` picture the page made from bytes; never an address of the
  web (rule 3). A `style` holds only values the plugin worked out and checked (a section's
  color by its pattern, an alignment of its list). The page has no inline handler, and a
  press reaches an action through one listener. A source test holds each of these, and a
  test with a note made to break out finds no element with an `on…` attribute, no `script`,
  `iframe`, `object` or `base`, and no `javascript:` in any attribute. Orca's own policy on
  the frame lets an inline handler run (S8, section 2), so the page carries its own: the
  entry's first statement, before any `await` and before anything is drawn, appends the
  `<meta>` S8 tried with `blob:` added for H7c's pictures (`default-src 'self'; img-src
  'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri
  'none'`). It applies from then on, with no reload. A test holds that it is the entry's
  first statement.
- The files the manifest's entries load stay within the 64 that `validate` checks (section
  2). When H8 names the page, the worker, the readers, the state, the actions and the
  rules keep 47 of them, and H4 adds one reader and the copied lexer, so `src/page/` has
  15 at most, a file loaded by `import()` counted. It is laid out for that: the entry; its filling of the
  host; the tagged template with the listener and the redraw; the blocks; the icons; the
  Markdown drawer; the shell; and a file per view, the segments in one and the note's
  header in another (13). A block or a kind of segment is a function with its test, not a
  file. A test counts the files the two entries load and fails over 64; a phase that
  cannot fit stops and asks before it is built.
- Until H8 the manifest names the components panel, which is what the person runs: the
  page grows in `src/page/` and is seen through the tooling only. A phase's proof is the
  tooling's tests and its captures, which the coordinator opens (section 4); the owner
  looks at the page in Orca once, at H8, before it is merged: the real run section 4 asks
  of a phase that changes what a note shows is, for H2 to H7, that one.
- Each view of the page has, in the tooling, the scenarios and the tests its components
  view has in `panel.check.ts` and `panel.test.tsx`. Before a phase is built its brief lists
  which tests it carries over and which it cannot, with the reason; the reviewer checks the
  list against `main`.
- H1a changes the code the person runs and nothing they see, and is a `refactor`; H1b
  releases a version; H2 to H7 change nothing the person runs, and are `refactor`,
  `test` or `chore` pull requests the coordinator merges; H8 releases the page.

#### Spike S8, before H2

S8 is answered (section 5): what it found is in section 2 and in the phases below.

#### Phase H1. The panel ready to be drawn by either kind

Two pull requests.

**H1a. Scope.** What the state and the actions take from Orca's components runtime comes
through one module of the plugin's own, `src/panel/host.ts`, which imports nothing: each
kind of panel fills it before the state is read (the components entry does, with Orca's).
It holds `atom` with its persistence, `derived`, `read`, `set`, `env` with its theme,
`plugin.request` with its options, `plugin.on` for the worker's three posts
(`notes.changed`, `notes.searchCommand`, `agents.noteNotSent`), the panel's end as a signal,
and opening a web address. The panel's start (the vault list and its retries, the order of
the start and the search command, following the disk) moves from `panel.tsx` to an action
both kinds call. The rules the views hold today move to modules beside the state, with
their tests: the tree's filter, counts, limit and what is drawn (`views/notes.tsx`), the
grouping of results and the recent notes (`views/search.tsx`), the tones, lists and
recurrence text of the header (`views/note-header.tsx`), a task's chips and boxes
(`segments/tasks.tsx`), an image's size (`segments/layout.tsx`); and each `set` a view calls
from a handler becomes an action. Nothing the person sees changes.

**H1a. Files.** New `src/panel/host.ts`, `src/panel/imports.test.ts`, `src/panel/actions/start.ts`
and the modules that take the views' rules, with the tests moved with them. Lines in
`src/panel/state.ts`, `src/panel/actions/*.ts`, `src/panel/panel.tsx`, the views and the
segments that lose those rules. The type `TreeItem` moves to `src/protocol.ts`. `CLAUDE.md`.

**H1a. Accepted when.** `imports.test.ts` fails if a file of the state or the actions imports
`orca`, a type included, or a view; if a view imports anything but the state, the actions,
the modules of rules, the readers and what draws; and if a view holds a `set`. Every test
of `main` passes, moved or not, none dropped; the four checks pass.

**H1b. Scope.** What the panel remembers (the vault, the last note, the trail, the recent
notes, the open folders, the tag order, the two switches and the last kind of agent) moves
from the components runtime's own keeping, which a page cannot read, to the plugin's
storage (`storage:own`), under keys no key of the worker's equals. The components panel
copies each value once, the first time it finds the storage empty of it. This is a
`feature` pull request: it must reach whoever has the plugin before H8 does.

**H1b. Files.** Lines in `src/panel/host.ts`, `src/panel/state.ts`, the components entry and
their tests. `README.md` if it says where this is kept. Rule 2's sentence on it in this plan
is corrected with this change.

**H1b. Accepted when.** A test for each remembered value: kept in the old place and not in
the storage, it is read once and written to the storage; found in both, the storage wins;
a test that no key is one the worker stores; live, by the coordinator on the clean copy,
that the vault and the last note are still there after the update; the four checks pass.

**H1b. Risks.** Whoever updates from a version before this one straight to H8's starts with
the panel's defaults; the vault list itself is the worker's and stays.

#### Phase H2. The tooling

**Scope.** The repo's own stand-in for `orca plugin check`, `shot` and the testing kit, from
S4 and S7: a loopback server that answers the page's files (a `.ts` file with its types
stripped by Node), a browser the machine already has run with no window, a stand-in for the
host, and three commands over them: tests that mount the page, press and read it; a check
that renders every scenario once in both themes; and a capture of a scenario. With it, the
page's skeleton: its entry, its filling of `host.ts` (atoms that redraw, kept in the
storage and read before the first draw, `derived`, the theme and its changes, the worker's
posts, the signal on the page's end), and a placeholder view.

**Out.** Any view beyond the placeholder. The manifest. A new package. A change to
`checks.yml` (the check runs inside `npm test`, as S6 saw on the Linux job).

**Files.** New `tools/page/` (the server, the browser driver, the stand-in host, `check`,
`shot`) with its tests, the test that counts the files the entries load among them. New
`src/page/main.ts`, `src/page/host.ts`, `src/page/scenarios.ts` (which only the tooling
loads).
`package.json` (scripts `check:page` and `shot:page`; `engines.node` with the lowest Node
the stripper was run on). `tsconfig.json` (the two flags). `CLAUDE.md`.

**Contract.**
- The stand-in host answers the page's requests. The requests that only read (the vault's
  tree, a note, the search, the tags, the backlinks, the drawings) are answered by the
  worker's own handlers over a copy of the invented vault in a temporary folder, where the
  tooling can load them: in its tests, through `orca plugin test`'s `mountWorker`. The
  check and the capture run as tests too (`check:page` and `shot:page` call `orca plugin
  test` on their own files), so the three get the same worker; if `mountWorker` cannot
  serve a page, all three get functions that read the same vault, as S4's did, and the
  report says so. The drawings are the exception: `cache.ts` writes only under the plugin's
  folder, and a write there reloads a loaded copy, so the stand-in answers a drawing with a
  picture of the fixture (the section lines the repo ships, a fixed picture for the rest),
  and the worker's own tests go on proving the drawings. Every other
  request (a folder dialog, opening an app, the launcher, the agents, a write to a note) is
  a stand-in that records what it was asked and touches nothing. It posts the worker's
  three events when a scenario says so, refuses a request over 64 KiB and an answer over
  1 MiB, and rejects as Orca's frame does (S8, section 2): an `Error` with the worker's
  `message`, its `code` if it is one of Orca's host codes and `action_failed` otherwise,
  `retryable: false`, and no other property of the worker's.
- The server sends every page with the `Content-Security-Policy` header Orca's frame sends
  (section 2), so the page's own policy, its pictures and its styles meet both in every
  run, and the check fails on any `securitypolicyviolation` event.
- A scenario names the text it must show; the day is pinned in the page before its code
  runs, as `panel.check.ts` does; what was remembered is given as the storage.
- The server answers only files of the repository's folder, on the loopback address, on a
  port the system picks, and refuses what Orca's frame refuses (an extensionless `import()`
  from a `.js` file, section 2).
- The check fails on anything the page throws, on a scenario that draws nothing or lacks
  its text, and on any request the page makes to an address that is not the server's.
- The call to Node's type stripper, marked experimental, sits in one function. If Node
  changes it, `tsc`, already here, can write the same files to a temporary folder.
- A run has a time limit and leaves no browser running, whatever happens.
- A capture is 556 pixels wide, the frame's width S6 measured, of the page on a scenario
  and nothing else: it cannot show the owner's Orca, which it never touches.
- `tools/` holds scripts for the repo's checks, which the plugin never runs: it is no
  executable the plugin ships (rule 1).

**Accepted when.** The tooling's tests pass under `orca plugin test` on Windows and on the
Linux job; tests show the check failing on a scenario that throws, one that draws nothing,
one that lacks its text and one that asks the network; that the server refuses the
extensionless `import()`; that a run past its limit ends with no browser left; a capture of
the placeholder in light and in dark is opened by the coordinator; the four checks pass
and `npm run check:page` exits 0.

**Risks.** The tooling shows the page's logic, not Orca's loader: S8 says what the frame
does, and the whole page meets it only at H8. The entry fills `host.ts`, reads what the
panel remembers from the storage, and only then loads the rest of the page with `import()`
(S8, a): nothing the entry imports statically reaches `state.ts` or the actions, which a
test holds over the entry's static imports; a view loaded that way imports the state as
today.

#### Phase H3. What draws

**Scope.** The blocks every view of the page is made of, as functions that return HTML,
and their styles on Orca's theme variables, in one module and one stylesheet (the 64
files of section 2): text, a heading, a row and a
stack, a button and an icon button with its tooltip, a link drawn as a button, a badge, a
callout, a rule, a selector, a text box, a switch, a spinner, a placeholder for what loads,
the empty state, a list and its rows, a tree with its keyboard, a table of keys and values,
a picture, inline code, a group of tools with its name, the band of views, and the icons,
drawn in the repo as inline SVG constants in a module of their own. The stylesheet sets
the page's `color-scheme` from the `light` or `dark` class Orca gives it (section 2). With them: the tagged template and its type, the
one listener that takes a press to an action named on the element, and the redraw (a change
of an atom or of the theme draws the view again and keeps the scroll, the focus, the caret
and a text being composed).

**Out.** Any view. A look of its own: the blocks follow Orca's values (section 2).

**Files.** New `src/page/draw/` (the template with the listener and the redraw, the blocks,
the icons: three modules and a stylesheet) with its tests, a scenario that shows every
block, and the
texts the blocks need in `src/panel/i18n.ts`, in every language (rule 6): Orca's components
brought their own labels, and the page supplies them.

**Accepted when.** A test per block. A web link opens only from inside the listener's
press, before any `await` (section 2). The source tests and the test of a note made to break
out that the rules above name. A test that each block that can be pressed is reached and
pressed with the keyboard, and that the browser's accessibility tree gives it a name. A
test that a redraw keeps the caret and the selection of a text box, and does not break a
text typed through an input method. Captures of the scenario in light and dark, opened.
The four checks pass.

**Risks.** The keyboard and the screen reader were Orca's work and are now the plugin's.

#### Phase H4. Markdown on the page

**Scope.** What Orca's `Markdown` draws for the panel today, drawn by the plugin: the
`markdown` segments with the vault's pictures inside their text, the bodies of callouts,
the text of a heading and of a task (struck through when done or cancelled), and a
diagram's fallback as code. The text is read by the lexer of `marked` (rule 1), which
gives its pieces and no HTML: paragraphs, emphasis, strikethrough, inline code, hard
breaks, lists with their nesting, quotes, code blocks, tables, rules, headings, links of
every form, escapes and entities. What Obsidian adds to a text (a link to a note, a tag, a
highlight) is read from the text pieces by the plugin's own `inline.ts`, as today. An
alignment comes from the segment, never from HTML.

**Out.** What the page shows as its text: raw HTML in a note, coloring code, math,
footnotes. The list is agreed with the owner before the phase is built, from his look, on
components, at the one invented note that holds everything, which shows what Orca's
`Markdown` draws of each. Any other library: coloring and math would each need one, far
larger.

**Files.** New `src/markdown/marked.esm.js`, the file `lib/marked.esm.js` of the `marked`
release the pull request names, byte for byte (59 KiB at 18.4.1; it imports nothing and
holds no `eval`), with its types beside it for `tsc` and its license. New
`src/markdown/blocks.ts` (pure: a text into the module's own tree of blocks and runs, over
the lexer and `inline.ts`) with its test; new `src/page/draw/markdown.ts` with its test;
invented notes, in a folder of the fixture of their own that the other views' scenarios do
not read, for each kind, nested lists and quotes, a callout whose body holds a list and a
table, the inline HTML READMEs use, and a note of a few hundred KiB; and, first, in a pull
request of its own, the one invented note that holds everything and its scenario in
`panel.check.ts`, from which the list of what is given up is made. `package.json` and
`package-lock.json`: `marked` among the `devDependencies`, at the same version, for the
test below and so that Dependabot says when a newer one exists. `src/markdown/pure.test.ts`
and `src/panel/imports.test.ts`, which take the one copied file by its name. `README.md`
(the license of what is copied), `CLAUDE.md`.

**Contract.**
- Only `blocks.ts` imports the copied file, and from it only the lexer: nothing of
  `marked` that writes HTML is called, and no type of `marked` leaves `blocks.ts`. A source
  test holds both.
- The module's tree holds text and kinds, never HTML: the page draws it through the
  tagged template. A piece the lexer calls HTML is drawn as its text, whole. A web address
  is kept only if it is `http`, `https` or `mailto`, checked by the plugin after the
  lexer, which keeps any address as written; any other is drawn as its text. A footnote's
  mark, which the lexer takes for a link, is drawn as its text. What the module does not
  read is drawn as its text, whole.
- The copied file is the release's: a test compares it, byte for byte, with the one
  `npm ci` installs, so a hand edit or a version that differs from `package.json` fails.
  A newer version is a pull request that replaces the file and the version together,
  reviewed as code that ships, with the title of what it changes for the person
  (`bugfix` or `feature`), never Dependabot's own.
- The lexer runs in the page only. The worker does not load it: what the worker reads of
  a note (links, tags, backlinks) stays with the readers of today.

**Accepted when.** A test per kind, with its nesting. For every block of every note of the
fixture vault, the text drawn is the block's text with its marks taken out by one
reference function of the test's own, and a construct not read appears whole. The test of
addresses and HTML made to break out, which holds every form of link the lexer reads (a
reference, an autolink, a bare address, a title). The source test and the byte test of
the contract. The copied file is served by the tooling and loaded under both policies;
`npm run validate` counts it and shows no warning. The long note drawn within a time the
brief names, on the Linux job. The captures opened, and the list of what differs from
components, by the owner's look at the same notes in Orca where no capture of components
counts (section 4). The four checks pass. Seen in Orca at H8, the installed copy
included: the frame loading a `.js` module beside `.ts` ones is S7's, on other files.

**Risks.** This is the largest piece of the move and where the page differs from
components. The copied file is code the plugin did not write, run on a person's notes: it
gets no access but the page's, makes no HTML, and is pinned to a release by a test.

#### Phase H5. The shell, the vaults page and the tree

**Scope.** The page's shell (the head with back, forward and "back to top", the vault and
its actions, the band of views, the error above them) with its first states (the spinner
while the vault list loads, the error with its retry, the page that adds a vault), and two
views: the vaults page and the tree of notes with its filter.

**Out.** The search and the reading view, which show a placeholder.

**Files.** New `src/page/shell.ts`, `src/page/views/vaults.ts`, `src/page/views/notes.ts`
with their tests and scenarios.

**Contract.** The page scrolls by itself: it has no box keyed by `toTop`, and scrolls to its
top when that atom changes, which stays. The tree draws the rows of the open folders at
every size, with no limit of entries: the note about the limit and the folders that cannot
open are not drawn (one of the things the move adds). The modules that work the limit out stay
for the components views.

**Accepted when.** The tests the brief lists as carried over pass on the page; those about
the limit are listed as not carried, with this contract as the reason. A vault of 5,000
invented entries, on the Linux job: every folder opened draws within a time the brief
names, and so does each key typed in the filter. Captures opened. The four checks pass.

#### Phase H6. The search

**Scope.** The search view: the box, the results by name and by content in their folded
groups, the note that the list was cut, the tags, the recent notes and their clearing.

**Files.** New `src/page/views/search.ts` with its tests and scenarios.

**Contract.** When the command shows the search, on the post or on the question at the
start, the page calls `focus()` on the box; showing the search any other way moves no
focus. The command runs only when the focus is outside the page (section 2), and from
there `focus()` makes the box the page's active element without giving the page the
focus: typing goes to the box only if Orca gives the panel the focus when the command
shows it, which S2 saw it not do for a components panel and nobody has seen for a page.
H8's live look records it; if Orca does not, the gain leaves the list of what the move
adds, and the call stays, harmless.

**Accepted when.** As H5, for this view; the command "Obsidian: Search notes" shows it, on
the post and on the question at the start, and a test, in the tooling's browser, finds the
box as the page's active element.

#### Phase H7. The reading view

Three pull requests, in this order.

**H7a. Scope.** The reading view and every kind of segment: headings with their lines,
tasks with their boxes and chips and their ticks, runs with their buttons, callouts,
pictures, badges, diagrams, files and references. Pictures are shown as on components,
from the files the worker writes or ships, asked again when the theme changes. The line
under a heading and each section's color are drawn by the page's styles from the color the
reader gives, checked against its pattern: the page asks the worker for no section line,
and the switch that turns the lines off still does.

**H7a. Files.** New `src/page/views/reading.ts` and `src/page/views/segments.ts` (a
function per kind) with their tests and scenarios.

**H7b. Scope.** The note's header: the folders, the title, the properties, a task note's
chips and its control, the menu that sends the note to an agent and its error.

**H7b. Files.** New `src/page/views/note-header.ts` with its tests and scenarios.

**H7c. Scope.** Pictures, badges and diagrams in an installed copy, which cannot write its
`cache/`: a write there turns the whole plugin `errored` (S8, b). The page gets every
picture the worker draws or reads as bytes, in a development folder too, where a file
written to `cache/` would load the page again (section 2): one route, the one the catalog's
copy runs. The files of `cache/`, its writes and the three requests that answer them stay
as they are for the components panel; no phase of this plan removes them, and rule 2's
sentence on `cache/` stays true. Removing them is for a later plan, after H9.

**H7c. Contract** (from S8, with the owner's yes on 2026-12-11).
- How a picture is got belongs to the kind of panel, so it sits behind `host.ts`, not in
  the actions (the rule above): `host.ts` gains one function that takes what a drawing is
  made from and answers an address and a width, or nothing, and one that frees the
  addresses it made. The components filling asks the three requests of today and answers
  their files, and frees nothing. The page's filling asks `notes.picture`, joins the
  parts and makes the address. `actions/note.ts` calls the two and keeps the answer in
  the atoms it has, as today, knowing neither route. The two reach the worker, so they
  are powers of the host that only an action may call: `imports.test.ts` names them with
  the others, and a view that calls one fails it.
- One new request, `notes.picture`. It takes what the three requests for a drawing take
  today, under a `kind`: `image` with `vault` and `target` (the link's target, resolved by
  the worker through the guard of `vault-list.ts`, as `notes.image` does), `diagram` with
  `code` and `scheme`, `badges` with `items` and `centre`; and `part`, from 0.
- With a picture it answers `type` (`image/png`, `image/jpeg` or `image/webp`, never SVG,
  as today), `width` in CSS pixels for a diagram and for badges, as their requests answer
  today, and null for an image, `size` (the picture's bytes), `parts`, and `base64`, the
  bytes of that part. A part holds at most 700 KiB of the picture before base64, so its
  answer stays under the 1 MiB an answer may have. The worker writes no file for it, in
  any copy.
- Where the three requests answer no picture today (`src: null`: no such image, one over
  10 MiB or of a kind not shown, a diagram of a kind not drawn, no system font), it
  answers `type: null` with `parts` 0 and no bytes, and the page shows the text, as today.
  It refuses, with the plugin's code in the `message` and `invalid_params` as the `code`,
  as every refusal of the worker's: what the guard of `vault-list.ts` refuses, with the
  guard's own codes; a later part of a picture it no longer holds, with `picture_gone`,
  checked first; a `part` the picture held does not have, with `picture_part`.
- The parts of one picture are the same bytes. The worker keeps, in memory, the last
  picture it answered to each panel (by the panel's id, which the request carries), until
  that panel asks another, and reads or draws only for part 0. A page loaded again is a
  new panel, so it holds the pictures of the last two panels only: a third drops the
  oldest's. A later part is of the
  picture held only if every field of the request but `part` equals those of its part 0;
  the path the target resolves to and the file on disk are not looked at again.
- The page asks one picture at a time. On `picture_gone` it asks again from part 0, once,
  and then shows the text. It drops the answers of a picture it no longer shows (the
  note was left, or the theme changed a diagram) and does not ask its other parts.
- The page's filling joins the parts into a `blob:` picture after checking `type` against
  the three, and frees it when the note is left or the theme changes a diagram. Orca's
  policy and the page's own allow `blob:` in `img-src` by their text; it is tried under
  both in the tooling, and seen in Orca for the first time at H8.
- The components panel shows what it showed: until H8 an installed copy runs it and
  shows these as text.

**H7c. Accepted when.** Tests of the worker: a picture of 700 KiB in one part and one byte
more in two; the parts joined equal the file; a part out of range refused with
`picture_part` and a part of a picture gone with `picture_gone`; a later part whose other
fields differ from its part 0 refused with `picture_gone`; two panels asking in turn, each
getting its own picture, and a third dropping the first's; `type: null` for each case that answers `src: null` today;
`width` for a diagram and for badges; the theme for a diagram; and that no file is
written, with the copy taken as installed and as a development folder. Tests of the page,
under both policies in the tooling: a picture of two parts drawn as a `blob:` picture, the
retry after `picture_gone`, the text for `type: null`, a `type` outside the three never
drawn, and a note left between part 0 and part 1, with no retry and no picture drawn. A
note of ten pictures drawn within a time the brief names. The components panel's tests
pass unchanged; `imports.test.ts` gains the two functions and a case of a view calling
one, which fails. The four checks pass. Seen in Orca at
H8, on the installed copy.

**H7c. Files.** A request in `src/protocol.ts` and its handler in `src/worker/worker.ts`,
lines in `src/worker/cache.ts`, `src/panel/host.ts`, `src/panel/components-host.ts`,
`src/panel/actions/note.ts`, `src/panel/imports.test.ts`, `src/page/host.ts` and the
page's picture block, with their tests. In `tools/page/`, the stand-in answers `notes.picture` with the worker's own
handler over the invented vault, which writes nothing (a picture over 700 KiB is made by
the test, none is committed), and can be told to answer `picture_gone`. `README.md`,
`CLAUDE.md`, where what they say of a file added to an installed copy is corrected to what
S8 saw.

**Accepted when,** each for its part. The tests the brief lists as carried over pass on
the page. A tick, a completion and a send reach the worker with the same request as on
components (a test per request, against `src/protocol.ts`). Captures of every scenario,
in light and dark, opened. The four checks pass.

#### Phase H8. The switch

The captures phases 1 to 6 and 8 to 10 still owe (section 7) are taken before this phase,
or the owner's look stands for them: `orca plugin shot` draws nothing once the components
views are gone, and the page's own captures take their place from here on.

**Scope.** The manifest names the page. The components views, their tests,
`panel.check.ts` and the components entry are removed; the state, the actions and the
modules of rules stay whole. `npm run check` runs the page's check. The pull request's
body names the last commit that holds the components panel. It is a `feature` pull
request.

**Files.** `orca-plugin.json`, `package.json`, the removal of `src/panel/panel.tsx`,
`src/panel/views/`, `src/panel/segments/`, `src/panel/ui.tsx`, their tests and
`panel.check.ts`; `README.md`, `CLAUDE.md` (the structure, the captures, how a view is
checked). The sentences of sections 2 and 3 of this plan that describe components are
changed with it, which needs the owner's yes.

**Accepted when.**
- Live, by the owner, on the clean copy, after approving it if Orca asks, only what Orca
  alone shows: the page loads; its look in light and in dark; a note with pictures; a web
  link opened; what the panel remembered is still there; the shortcut pressed from a
  terminal shows the search, and whether typing then goes to its box, recorded (H6); the
  shortcut with the focus inside the page, recorded, not a pass or a fail (the exception
  above). A tick, if any, on the invented vault.
- An installed copy, once: the coordinator unloads the development copy (two copies would
  ask for the same shortcut and the second would not load, section 2), the owner installs
  the branch's folder and approves it, the panel is seen to load, a note of the invented
  vault with a picture, a row of badges and a diagram shows the three, the shortcut is
  pressed from a terminal and with the focus in the page and what happens is recorded,
  the copy is removed and the development copy loaded again.
- The four checks pass; `npm run validate` shows no warning.

**Risks.** Orca's frame meets the whole page here. A catalog version already installed
moves to the page on its next update, with no way to choose.

#### Phase H9. The way back, proven once

**Scope.** On a throwaway branch from `main` after H8, the files H8 removed come back from
the commit it named, and the manifest and the `check` script name them again.

**Out.** Merging it. Anything the page gained after H8.

**Accepted when.** The four checks pass on that branch with the tests of that commit, and
`git diff` between `main` and the branch shows only the files H8 removed, the manifest and
`package.json`'s scripts. Anything else that had to change is a fault the coordinator
reports to the owner. The branch is deleted.

## 7. Task graph

```mermaid
graph TD
  PLAN[Plan approved] --> P0[0 Modules]
  P0 --> S1[S1 HTML panel]
  P0 --> S2[S2 Command]
  P0 --> S3[S3 Agents]
  P0 --> P1[1 Task fields]
  P1 --> P2[2 References]
  S2 --> P3[3 Command and shortcut]
  P1 --> P4[4 Ticking a task]
  P2 --> P4
  P4 --> P5[5 Tasks that recur]
  S3 --> P6[6 A note to an agent]
  P3 --> P6
  P4 --> P6
  P1 --> P8[8 Task notes]
  P8 --> P9[9 Completing a task note]
  S5[S5 A completed task note] --> P9
  P5 --> P9
  P6 --> P9
  P9 --> HTML
  P6 --> HTML
  P8 --> HTML
  I[Issues 59 to 62] --> HTML
  HTML --> H1[H1 Ready for either kind]
  HTML --> S8[S8 The frame and the page]
  H1 --> H2[H2 The tooling]
  S8 --> H2
  H2 --> H3[H3 What draws]
  H3 --> H4[H4 Markdown on the page]
  H3 --> H5[H5 Shell, vaults, tree]
  H5 --> H6[H6 The search]
  H4 --> H7[H7 The reading view]
  H6 --> H7
  H7 --> H8[H8 The switch]
  H8 --> H9[H9 The way back]
  H8 --> P7[7 Screenshots]
  S1 --> S4[S4 Tooling for an HTML panel]
  S4 --> S6[S6 Loading the reader, Linux]
  S6 --> S7[S7 The reader in the tooling, an installed copy]
  S7 --> HTML[A plan for the HTML panel]
  P9 --> P10[10 Numbered tasks]
  P5 --> P10
  P10 --> HTML
  P5 --> HTML
```

Phase 2 waits for 1 for the invented vault its scenario uses. Phase 4 rewrites the loop of
`segments.ts`, so it runs alone: after 1 and 2, which add lines there, and before 5 and 6.
Phase 5 adds to phase 4's `tick.ts`. Phase 6 waits for 3 because both add to the manifest and
to the worker's start. Phase 8 touches neither `segments.ts` nor `inline.ts`, so it runs beside
2 and 3. Phase 9 builds on the write of `tick.ts`, which 5 adds to, and adds to the header
lines 6 adds to, so it follows both. The plan for the HTML panel waits for phases 5, 6, 9 and 10; S5, S6 and S7 are answered and issues 59 to 62 are closed. The phases of the move run one after another, but H4, which touches only its own module
and its own block and may run beside H5 and H6. S8 is answered. Phase 7 draws the panel
in its final form, so it follows H8.

Every phase node stands for the same chain: implementer, reviewer, fixer until the reviewer
approves, live check, merge, report.

| Wave | In parallel (at most four workers) | Waits for the owner |
| --- | --- | --- |
| Done | 0, 1, 2, 3, 4, 5, 6, 8, 9, 10, S1 to S8, the plan for the HTML panel, H1a, H1b | |
| 7 | H2, H3, then H4 beside H5 and H6, then H7a, H7b and H7c | the list of what H4 gives up, before it is built |
| 8 | H8 | the look at the page in Orca; installing a copy once; a new approval if Orca asks |
| 9 | H9, and 7 | the font of the screenshots |
| Any | The captures owed by phases 1, 2, 3, 4, 5, 6, 8, 9 and 10, by the coordinator | a look, where no capture counts |

At the end of each phase the owner gets: what went in, the proof (check output and the capture, or the owner's look where none counted),
what was not verified, the problems found and what comes next.
