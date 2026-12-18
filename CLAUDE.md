# Obsidian Notes for Orca — Project Memory

Orca plugin that shows an Obsidian vault in the sidebar: a components panel (`src/panel/`), its
Node worker (`src/worker/`) and the reading of a note they share (`src/markdown/`).

`README.md` is the cover for visitors, laid out like every moilolon repo: *What this is*, *How
it works*, *Getting started* and the shared footer, with no folder tree, long code or roadmap.
The details below are for Claude. `docs/plan.md` is the build plan: ground rules, the shape of
the plugin, how a phase is proven and merged by a coordinator and its workers, spikes and
phases. Changing it needs the owner's yes, and a large request becomes phases there before any
code.

## Structure

- `orca-plugin.json`: the manifest (panel, worker, icon and cover; access `trusted-worker` and
  `storage:own`). The repo has the GitHub topic `orca-plugin`, so the Orca Community Plugins
  catalog lists each version tag (`vX.Y.Z`) on its own; a listed version never changes.
- `src/protocol.ts`: the contract between panel and worker, and the type `TreeItem` of the tree's
  rows (a copy of Orca's, so the state can name it). The panel cannot import Node modules:
  everything it reads from disk it asks the worker for.
- `src/markdown/`: a note's text into what the panel draws. Pure: each module imports only the
  files beside it (`pure.test.ts` checks it), since the panel loads them and the worker reads
  them too, for the backlinks and the tags. `types.ts` (the segments and their pieces),
  `segments.ts` (`noteSegments`, the one way a note becomes segments: headings, callouts, tasks, numbered ones included (`1. [ ]`, `1) [ ]`: the task carries its `marker`, and a numbered list that holds a task is the panel's from its first line to its last, but an item of indented code splits it (tasks, Markdown, tasks), an item that is no task a `plain` one drawn with its marker and no box, so Orca's `Markdown` numbers none of it; `renumberRun` says whether ticking a numbered task that recurs can renumber its list, and the task carries the answer as `renumber`),
  wrapped lines joined because Orca's `Markdown` breaks wherever the file does (but never
  indented code outside a list, display math, a setext underline, a link reference definition or a
  line of a definition list), README HTML blocks read like the rest of the note with their `align`
  kept: a `<details>` block is read by one rule (`readDetails`; first, by `splitDetailsLines`, a `<details>` opens a block only on a paragraph's line and only when a closing tag pairs with it (the tags paired over the whole note first: one that never closes stays text of its line), and there it starts a line, and a `</details>` that closes a block ends its line, what follows it text (a block mark escaped); any other tag, on a heading, table row, task, list item, quote, footnote or definition list's line, stays text of its line, and one escaped, in code (indented too), display math, an HTML table or a link's text counts nowhere (`blockTags`, the one answer for every HTML block, a table's included, its name ending at a space, `/` or `>` as `HTML_BLOCK_OPEN`'s, so `<div</div>` opens none; a block, details included, closes by the strictest reading that closes it (`READINGS`, `blockCloser`, each reading one pass): those tags, then those of indented and quoted lines too (a README's), then every tag outside a fence, as `main` read them, else it holds the rest of the note, but a tag in the middle of a line, read only the first way, and what follows a block's closing tag on its line, which opens a block only where one closes it and never a details block or a table; at the top a line indented four columns starts none, and a table's line a block before took in goes on as written: any other closes at its closing tag that counts, what follows it on its line read as a line of its own (but a table's, which stays the table's, as written, closing tags alone, which go, and an indented line's, past the block where the line is code, which stays code)); the block reader closes a block where the split paired its tag (`depths`); a mid-line tag inside a block takes the closing tag after it, which the outer block then lacks; a setext heading's line cut after a closing tag ends with a blank line, so its underline is a rule; a list item's lazy line and a table row without a leading `|` count as a paragraph's), its tags paired by depth and its own summaries those outside the blocks it holds and outside fences: one that closes and whose first own summary leads it (or that has none) is a `fold` segment (that summary the title as plain text by `summaryText`: tags, inline marks and entities read as their text, an image as its alt; `open` its attribute, its body read by `noteSegments` like the rest (as Markdown from its first line when a blank line follows the summary), tasks with `line` and `raw` only on a whole line of the file, `wholeLinesOf`); every other own summary, and every one of a block that never closes or whose summary comes later, is a bold line of its own where it stands, its Markdown kept and its tags dropped (but an `<img>`), and what such a block holds is read like the rest, each block inside it by the same rule, so a closed one folds under its own summary; `allSegments` lists a note's segments with what folds taken out, for the files, the images and the headings' colors), and a `<table>` a Markdown table when
  it is one, else the whole block goes on as written, its tags with it; what Orca's `Markdown` would
  show as written or mangle is made what it means before it gets it: reference links written out as CommonMark resolves them (any
  label, the three forms and their images, a task's box and a callout's type excepted) and their
  definitions blanked but one a label left in brackets names, so no address is lost, an embedded image in a line a Markdown image, math as code (display
  math a fence, inline `$x$` inline code: it cannot be typeset), a highlight bold, an inline
  footnote `^[text]` a reference footnote whose text ends its piece, a block id `^id` hidden, `<www.…>` without its brackets; an embedded image is a Markdown image only in the `Markdown` that has its images mapped, never in a callout, a task, a plain numbered item or a heading; a link's `http`, `https` or `mailto` scheme in lower case, the brackets still open before a note link escaped where a `]` before a `(` closes them, never in a tag or an autolink (`[a [b](c.md) d](e.md)` holds one link, `[b](c.md)`; a heading's or a callout's title, read as plain text, drops them); no pass rewrites inside code, an HTML tag (its name letters, digits and `-`, `TAG_NAME`: `<a:b>` is text), an image (an embed's caption included), a link's destination, a wikilink (not an escaped `\[[x]]`) or an address: each goes through `replaceInProse` (`code.ts`), whose `WHOLE` is the one list of what stays whole, and the runs read it too; a code block, fenced or indented, a quote's and a callout's included, is code for every pass, the block ones too, and draws as written: `codeLines` (`segments.ts`) is the one answer to which lines are: an indented one is four columns (a tab to the next stop of four) past where its container's text starts, the margin, a quote's or a list item's, after a blank line, so a line that goes on a paragraph, a list item's second paragraph, a nested list or a line right after a reference definition is none (but a quote's, which opens a new container; a tab after `>` is its space and two columns), while an item whose own text starts five columns or more past its marker is code, and a paragraph indented less than an item's text ends the item (a block after it is the margin's); a definition's title on the line after it (`"t"`, `'t'` or `(t)`) is the definition's, read into the link and hidden with it; a reference is not read inside math or in an HTML table handed on whole (whose labels keep their definitions in view), and a task's box keeps none; display math in a list item keeps the item's indentation; an inline `<!--` that never closes, or one inside a tag, is text; a reference definition is only a line `isReferenceDefinition` says so that does not go on a paragraph or list item; a
  callout inside a callout is one of `nested` and drawn as a `Callout` inside the outer one; a callout whose type is followed by `-` or `+` (`[!note]-`) carries `fold`, `closed` or `open`, and any other has none),
  `front-matter.ts` (properties
  and tags, and `frontMatterBlock`, the block as the file has it), `links.ts` (the patterns of a note's links and its reference links; an escaped `\[[` is text, `UNESCAPED` in `code.ts`, in `headingText` (but in code) and `summaryText` too; `noteLinks` and `fileLinks`, which list them, are in `segments.ts` and read the note as `noteSegments` does: `readNote`, `readableLines`, so no line of code, display math or HTML table handed on whole; a note `needsReading` finds none of that in skips them, its test in `links.test.ts`), `inline.ts` (a line as runs, see
  below; strong and highlight marks need a word beside them and `__` none inside a word, a highlight is the one `HIGHLIGHT` of `code.ts` (no `=` inside; it and a strong text start and end outside code, math, a tag or an address, and may hold them whole: strong text closes at the next mark past one inside them, but a mark that can only open first, by CommonMark's flanking, starts a pair of its own) and what it or a strong text holds is read as a line, a label of a button is plain (a wikilink in it its name, its code and math as written), an autolink is `AUTOLINK` and no HTML tag, an escaped `!` or autolink is text), `images.ts` (images on a line or inside text, badge lines), `html.ts`, `code.ts`
  (fences, inline code, comments of Obsidian and of HTML, block ids), `chunks.ts` (pieces under 16 KiB), `sections.ts` (the title,
  the folders, each section's own color, a hue no other section of the note has, and `layoutOf`: each segment's section, a `##` heading inside a details block starting one, and the key each fold is remembered by),
  `plain.ts`, `paths.ts`, `recurrence.ts` (a task's repeat rule, as the Tasks plugin writes it, and
  the days of the next occurrence: only the rules a golden line covers are read, the rest answer
  null; it works on calendar days and never reads the clock) and `task-fields.ts` (the fields at the end of a task line as Obsidian's
  Tasks plugin reads them, from the end backwards; it never reads the day: `localDay` and
  `dueState` take it as an argument), `task-note.ts` (a note whose `tags` hold `task`, as TaskNotes
  keeps it: its properties read into the status, priority, due and scheduled days, recurrence (an
  RRULE read here, in words), completed days, contexts and projects, which the note's header draws
  as chips; also pure and clock-free), `task-note-edit.ts` (whether a task note's front matter can
  be completed or undone, and its lines after: `status` in place, `dateModified` moved when there,
  `completedDate` last; it takes only a block each of whose lines it reads as YAML does, the rule
  in its module comment, and refuses the rest (a key may hold any Unicode letter and single inner
  spaces, but not pass for one of the four names it acts on: `lookAlike`); `taskNotePressable` is the one answer for the panel and the worker, as
  `tickable` is for a task line, and it reads no clock and no zone: the moment and the day are
  arguments),
  `refs.ts` (the issues and pull requests a line refers to, as `owner/repo#123` or a GitHub or
  GitLab address, each as a short name and an address built from the text alone: nothing is
  fetched).
    - Time: a note is read in time that grows with its size, never with its square (`long-lines.test.ts`
      holds it on lines of every opening mark that never closes, long paragraphs, lists, deep ones too, tables and
      quotes, each pattern timed where its square would show). Inline code is found by `codeSpans` (`code.ts`), as
      `` (`+)[\s\S]*?\1 `` reads it but without its square on a run of backticks.
      A pattern that starts at an opening mark and scans for its closing one is bounded, each bound a
      constant of `code.ts` that every pattern reading the construct shares, so one construct is read
      to one length everywhere (past a bound the text stays as written, whole, never half-read): a
      link's text 1,000 (`LINK_TEXT_MAX`), an image's alt 1,000 (`IMAGE_ALT_MAX`), an address 2,000
      (`ADDRESS_MAX`, an image inside a link takes the same; every destination holds parentheses that pair, `bareAddress` and `INNER_DESTINATION`, as a bare address does, `WEB_ADDRESS_PATH`, and a link's text images and brackets that pair but none a destination follows, at either level, and a code span whole at every level, as CommonMark binds it tighter than the brackets (a run of 1 to `CODE_TICKS_MAX` backticks that closes within `LINK_TEXT_MAX` pieces, any other run text: `CODE_IN_TEXT`), `LINK_TEXT`, `BRACKETED_TEXT` and `linkDestination`, each character read one way, all in `code.ts` for every reader), emphasis, strong and highlight text 2,000 (`EMPHASIS_MAX`), a domain and each of its labels 253 (`DOMAIN_MAX`, `AUTOLINK_LITERAL`), a title 1,000 (`TITLE_MAX`), a wikilink's
      target 300, heading 300 and alias 500 (`WIKI_*_MAX`, 1,102 whole), a reference label 999 as
      CommonMark has it (`LABEL_MAX`), an inline footnote 2,000 (`FOOTNOTE_MAX`), a tag 1,000, an
      `<img>` tag and a `<summary>` 2,000, a table cell 5,000 and a row 20,000. A `data:` address is
      read whole, to its closing parenthesis (`DATA_ADDRESS`): it excludes brackets, so no two marks
      scan the same characters and the read stays linear. Two bounded runs that can match the same
      characters cost their product, so they are kept apart (a title must start after white space).
      An HTML block nests at most 8 deep (`MAX_NESTING`), a `<details>` or any other: one deeper is its lines as written, as is a line's rest past 8 blocks one after another; a `<details>` whose summary is
      over its bound is left as written. A tag is searched only up to the
      last `>` of the text (`throughTags`), where one that opens always closes; and what a paragraph, a
      line or a pass learns about the text after it is worked out once, not again from each line. A new
      pattern of the kind is bounded the same way, from a constant, and gets a line in that test.
- `src/panel/`: laid out like Orca's own sidebars.
    - `panel.tsx`: the shell. A head with back and forward through the views and notes shown,
      as in a browser, "back to top", the vault and its actions; a band of segments, as Orca's
      "Names | Contents", for the tree, the search and the note; then the open view. The head
      stays in place and the rest scrolls in a `Box` of its own, keyed by `toTop` (`state.ts`):
      Orca gives a panel no way to scroll, so a new key draws the box again, at its top. The
      button raises it, and so does a view switched to or a note opened from another (a
      followed link, back or forward), so each is read from its start. It costs one line of
      room for the note, and the pictures load again from the cache on each draw.
    - `host.ts`: the one place the state and the actions take Orca's runtime from, which keeps `orca` out of them and lets a test run them without it: `atom`
      with its persistence, `derived`, `read`, `set`, `env` (language and theme), `request` and
      `on` for the worker, `openUrl`, and the panel's end as a signal. It imports nothing:
      `components-host.ts` fills it with Orca's through `fillHost` before the state is read, and
      it throws if it is used before. `panel.tsx` imports that module first, as does a test that
      reaches the state without the panel (`state.ts` makes its atoms
      when it is first imported, and imports run in the order they are written). What the panel remembers (the atoms with a key and `persist`) is kept in the plugin's
      storage (`storage:own`, reached by the panel itself, no request of the worker) under `panel.`
      and the atom's key, which no key of the worker's (`vaults`) equals; Orca loads them before the
      first draw. Earlier versions kept them in the components runtime's own place: `components-host.ts`
      holds each atom's old copy too, and `settled` (`whenStored` in `host.ts`, awaited first by
      `actions/start.ts`) copies it to the storage once, only when the storage has no value of its
      own (found in both, the storage wins), and never erases it, so a panel closed mid-start loses
      nothing. `plugin.ts` types
      the worker's requests and posts by the protocol on top of it. The state, the actions and the
      rules import `orca` nowhere, types included, and `imports.test.ts` fails if they do.
    - `state.ts`: every atom, the persisted ones with their keys (a renamed key loses what the
      person had), and the helpers every module uses (`text`, `guarded`, `errorText`). It asks
      the worker nothing.
    - `rules/`: what the views read to decide what to draw: `tree.ts` (the
      filter, the counts, the limit of 2,000 rows and what is drawn, with `treeModel`; its
      `tree.test.ts` holds the tests of the limit), `views.ts` (what the other
      views hold: results by folder, the recent notes, the tags, tones, lists, a task note's
      chips, the recurrence in words, which properties go where, a task's chips and boxes, an
      image's size, the markdown an alignment wraps, how a link is found). They may read the state and the readers,
      never `orca` or a view.
    - `actions/`: what the panel does, and the only modules that call `plugin.request`:
      `navigation.ts` (the view shown and the trail), `note.ts` (opening a note, following its
      links, and the pictures a note needs: its images and what the worker draws), `vaults.ts` (the vault list, the tree and its filter and folding), `start.ts` (the panel's start: the vault
      list and its retries, the order of the start and the search command, following the disk;
      `panel.tsx` calls `startPanel` once it is mounted), `search.ts` (the search, the tags and the folding of the results),
      `agents.ts` (sending the open note to an agent: the targets and the press that sends;
      picking a kind or a workspace asks the worker nothing, only `sendTo`, from a press on a
      running agent's row or on the new agent's button, asks `agents.send`).
      They import `state.ts`, `host.ts`, `plugin.ts`, `rules/` and each other, never a view.
    - `views/`: one file per view (`notes.tsx` the tree with its filter, `search.tsx`,
      `reading.tsx` with `note-header.tsx`, `vaults.tsx` the vaults page). A render reads atoms
      and calls actions; it never awaits and never calls `set`. A view (this, `segments/`,
      `ui.tsx` and `panel.tsx`) imports only the state, the actions, `rules/`, the readers, the
      protocol's types and what draws (`orca` and the panel's own drawing files); `imports.test.ts`
      holds it. That test reads every module of `src/panel/` (but its `fixtures/`), `src/markdown/`
      and the protocol, of any ending a loader runs, with a tokenizer of its own, so the spacing
      and spelling of an import do not matter; a file it cannot be sure of (a `/` right after a
      `}`, a `<T>(` in a `.tsx` file) fails rather than being read wrong. Every relative import
      of those modules must lead to exactly one file it read, and every module must be `.ts` or
      `.tsx`. It fails if a module a view may import, or one it re-exports from, hands on the
      host's `set`, `atom`, `request`… or the plugin in any way but calling them, and it loads
      those modules to compare their exports with them. An `import()` or `require()` of anything
      but a string, `eval`, the `Function` constructor, a property named `constructor` and the
      globals `orca`, `globalThis`, `window` and `self` (but after `typeof` or where a `const`,
      `let`, `var`, `function` or `class` of that name hides them) fail it too. A function of
      an action that only wraps `set` passes, as any action does: review catches that.
    - Orca draws no tree past 2,000 items in one `Tree`, every level counted: when the vault has
      more, `notes.tsx` hands the Tree (the rules are in `rules/tree.ts`) only the rows of the open folders (closed ones are one row
      that loads when it opens), a folder opens with the rows that still fit, and a note above
      the tree says so. Its rows come from the last notes of its own level and its parents'
      levels, never from their folders; one that finds no row, or would close or shorten another
      folder drawn open, stays closed (Expand all opens only the folders that can). The plugin
      never closes a folder the person opened to make room, and the note is worked out from what
      is drawn: it says to fold folders only when a fold would help, and to search otherwise.
      Expand all and the note come from one pass over the tree (`walkTree`), never a `canOpen`
      per folder, so their cost grows with the entries, not with their square.
    - `segments/`: one file per kind of segment, and `segment.tsx`, which sends each segment to
      the file of its kind: a new kind is a file and a line there, within the 64 files below.
      What they share (alignment, the bullet column) is in `ui.tsx`. A `fold` segment (a `<details>` block) is drawn with Orca's `Collapsible`
      (`open` and `onChange`, never `defaultOpen`); a callout with `fold` is a `Box` row (`gap` xs, `align` start) of a `Box` that grows and shrinks, holding the plain `Callout` (its own icon, tone and title, and its body only when open), and beside it a small ghost `IconButton` (`expand` closed, `collapse` open; label "Show"/"Hide", `foldShow`/`foldHide` in `i18n.ts`) at the right of the title row: Orca's `Callout` holds no control on its title row and draws a title of its own when given none, so neither a `Collapsible` in it nor a title-less `Callout` gives the plain row; and the closed ones are as the note has them until a press (`setFold`, `folds` in `state.ts`, by its key from `layoutOf`), so a redraw of the note,
      a tick in it, or the same note read again, leaves them as they were; another note set clears them. They are kept by kind, title and a count of equal ones (`layoutOf`), so a block added above leaves the others as they were; one renamed or reordered among equal ones takes another's state. A `<details>` with no summary reads "Details" (`i18n.ts`). `markdown.tsx` points a text's vault images at their copies; an image that cannot be drawn (a web one, a missing one, one not ready) leaves its alt text, in italics and parentheses, where it was.
    - `fixtures/vault/`: an invented vault the scenarios of `panel.check.ts` read from disk (no real
      name, path or content), reached from the check file by `import.meta.url`. Beside it,
      `fixtures/markdown/` is a second one, kept in its own folder so those scenarios never read it: an
      invented note that holds every kind of Markdown (`Everything.md`), for looking at what the
      panel draws of each. The check file
      pins `new Date()` to one day so a task due today looks the same in every run; the panel's
      `today` (`state.ts`) is that day, worked out again each time a note is read.
    - `ui.tsx`: the blocks more than one view draws (small-capital section heads, the tag chip, alignment and the bullet column).
    - `panel.check.ts` (the scenarios of `orca plugin check`) and `i18n.ts` (texts per language
      and the worker's error codes; a new language is a table with every key of the English
      one).
- `src/worker/`: `worker.ts` holds `activate()`, one handler per request of the protocol, over
  the modules beside it.
    - `tick.ts`: the guarded write every change to a note goes through (`guardedWrite`, one at a time) and the tick (`notes.tick`, a task's box pressed). It works on the
      file's bytes, in place at the note's real path: size and time, read, compare the line with the
      panel's `raw`, size and time again, write; it changes the mark and the `✅` day of that line
      and nothing else, but that ticking a task that recurs also writes the line of its next
      occurrence above it, in the same write (a numbered one renumbers its list as phase 10 says), puts the bytes back if a write
      fails, and refuses with its own error code each thing that does not hold. A task carries `line` and `raw` (`segments.ts`, counting the
      front matter and the comments it leaves out: `stripComments` says where each kept line was; inside an HTML block, at any depth, only when its line is a whole line of the file, and a numbered one there renumbers only a list of the block's whole lines);
      `tickable` (`segments.ts`) is the one answer, for the panel and the worker, to whether a
      task's box can be pressed: a task that recurs only with a rule `recurrence.ts` reads, and a
      numbered one that recurs only in a shape `renumberRun` holds (the worker refuses the rest with
      `task_renumber`): ticking it writes the next occurrence with the same number and adds one to the
      number of the ticked line and every line of its list after it, as the Tasks plugin does. Its golden
      files are the invented `fixtures/golden-numbered-*.md`. Its tests write only in a temporary folder they make.
    - `task-note-write.ts`: the other write (`notes.completeTask`, the control in a task note's
      header), over `guardedWrite`: it reads the clock and the zone, hands `task-note-edit.ts` the
      moment as `YYYY-MM-DDTHH:mm:ss.SSS±HH:MM` and the local day, and writes only from the first
      changed front matter line on. The request carries the whole front matter block the panel was
      shown (`frontMatterBlock`, kept in `OpenNote.frontMatter`); the worker refuses, each with its own
      `tasknote_*` code, when the file no longer starts with it or the note is one the contract does
      not allow (recurs, not a task note, a status outside the eight or not `done`, a key twice or
      not a plain one-line value, CRLF or a byte-order mark, a `completedDate` already there). Its
      golden files are S5's invented notes in `fixtures/task-notes/`.
    - `vault-list.ts` (the vaults the person added, in the plugin's storage, and the guard of
      what the panel may reach: a known vault, a note inside it after following links),
      `vault-index.ts` (a vault's tree and files, watched with `fs.watch`; a change tells the
      panel with `notes.changed`), `notes.ts` (a note's text, the search, the tags, the
      backlinks), `vault.ts` (paths inside the vault, ordering, link resolution, the Obsidian
      URL), `open.ts` (opens the other files a note links to in the system's app, never one
      that could run code), `folder-picker.ts` (PowerShell on Windows, `osascript` on macOS,
      `zenity` on Linux), `launcher.ts` (Orca's own launcher, `bin/orca.exe` under
      `process.resourcesPath` on Windows and `bin/orca` elsewhere, with no `orca` of the PATH as a
      fallback, which runs the two commands the worker has outside its access list: `plugin open
      <key> --panel=notes`, no shell, with `local.notes` or `moilolon.notes`, the two constants
      the plugin can have, the one that worked first next time, nothing from a vault or the
      person; and `terminal send --terminal <id> --text <line> --enter --json`, for a running agent
      outside the focused workspace (`sendToTerminal`): no shell, the line as one argument, an id
      from the host's list that cannot pass for a flag, a time limit, `ORCA_ENVIRONMENT` and
      `ORCA_PAIRING_CODE` blanked for both commands, and only `ok: true` with an `accepted: true`
      in the receipt is a send: `accepted: false` is `agent_refused`, anything else, a non-zero
      exit or a time-out `agent_launcher_failed`, whose text says the line may have arrived). It serves the command
      "Obsidian: Search notes" (`notes.search`,
      default shortcut `Mod+Alt+O`, both in the manifest): the worker keeps a flag, posts
      `notes.searchCommand` to an open panel and runs the launcher; the panel shows the search
      view on the post or on asking `notes.searchPending` when it mounts, both after the panel's
      start, and either clears the flag; one launcher runs at a time, and a press while it runs
      joins it. The search box takes no focus: Orca's `Input` cannot.
    - `agents.ts`: the one place a note's text leaves the plugin, only on `agents.send`, which
      takes the vault, the note and a target of `agents.targets`, never a text: the worker reads
      the note itself through the guard of `vault-list.ts`. The targets are this machine's
      (`hostId` local): a running agent is one with a `terminalId` and a state of `waiting`,
      `done` or `working` (not `blocked`), in any workspace of this machine (the host's
      `terminal.send` takes only a terminal of the focused workspace: there the line goes by the
      host, elsewhere by the launcher), and only when the note's full path holds no character a
      shell
      acts on, no control character and no invisible format one (the joiners U+200C and U+200D
      excepted). A new agent starts in the focused workspace only if `workspace.list` holds it, with
      no prompt: `agent.launch` may answer a terminal and never deliver one (the plugin cannot
      know), so `deliverWhenReady` (not awaited by the request, which answers at once) asks
      `agents.list` every 3 s for a minute (`waiting`, a clock the tests replace) until that
      terminal is `waiting` or `done` (`blocked` and `working` get nothing), then types it the
      running agent's line once by the same route; a minute without it, or a failed line, posts
      `agents.noteNotSent` and the note's header says the agent started without the note
      (`noteNotSent`). Nothing is persisted: a worker restarted mid-wait loses the delivery, and its
      timers are unref'd so they never keep it alive. Only a path that cannot go on the line, or a
      host API below 1.10, keeps the opening lines (English, fixed), the path and the note's text as
      the prompt of `agent.launch` (over 4,096 characters, the lines and the path only). A running agent is asked again first, and gets one line,
      `enter: true` (typed and sent), with the path and every control character and line end taken
      out, and no text of the note. The kinds of a new agent: of the kinds the host API's types
      name (`PROGRAMS`, with the program name of each), those whose program is found by file name
      in the folders of the worker's own `PATH` (the endings of `PATHEXT` on Windows; folders are
      read, files only, a second at most each, none on the network (`\\` or `//`); nothing is run,
      and `hostMachine` lets a test pass its own), and the kinds of the agents the list shows
      running; with no `claude` found the PATH is taken as not the person's, and the kinds are
      `claude` and those running. The session history would tell more but needs `history:read`,
      which the plugin does not ask for. A kind not offered at the send is refused. The panel
      shows it in the note's header (`views/note-header.tsx`): two groups under small-capital heads
      with a rule between: the running agents as rows, each the button that sends (title, then
      kind and workspace muted, and that it works), then the selectors of kind (the last picked is
      remembered) and workspace side by side, their labels kept for screen readers and not drawn,
      and one button, "Start <kind>". A press sends at once, with no confirmation and no result
      text: the menu closes, or on a failure stays open with the error; another press while a
      send is under way does nothing. The four accesses it needs (`workspace:read`, `agent:read`,
      `agent:launch`, `terminal:send`) are in the manifest, and `engines.orca` is 1.4.248. Before
      host API 1.10 (`orca.api`; a missing or odd one counts as older), `agents.list` cannot be
      asked per workspace: no running agent is offered, and a running target is refused. Its tests
      use a stand-in host and never start an agent or type into a terminal.
    - `cache.ts`: copies the images to `cache/` of a development folder, because Orca's
      `Image` only shows the plugin's own files; it writes there only when it must, since every
      write reloads the plugin and a write per view loops, and requests that come at once for one
      file share one write (`writeOnce`, a partial name of its own, dated now). An installed copy (its folder named
      by a 64-digit hash) writes nothing: Orca checks it against its hash, and a file added to it
      turns the whole plugin `errored` (`declarative content changed since it was reviewed`), not
      only its panel (seen once, `docs/plan.md` section 2). There the section lines come from
      `assets/sections/` (drawn by `node assets/draw-sections.mjs`, from `sections-ahead.ts`; a
      test fails when they are stale), and images, badges and diagrams show as text.
    - The drawings: `mermaid.ts` (flowcharts parsed and laid out in ranks; a wide left-to-right
      chart goes top to bottom to fit the sidebar; other diagrams stay as code), `badges.ts`
      (README badges from their shields.io address, nothing downloaded) and `scenes.ts` (the
      line under a section, a pixel of its color) make a scene that `raster.ts` draws into a
      PNG with the system's TrueType fonts read by `font.ts` (color emojis from COLR on
      Windows).
- Orca checks a plugin's host calls against its access list in the first 64 files its entries
  load, and warns of the rest (`validate`, `check`). The files of all the manifest's entries
  count together, each once, those reached only by `import type` included; a test, or a file no
  entry loads, does not count. The worker and the panel come to exactly 64: a new module needs
  another merged or removed.
- What draws a heading (`segments/heading.tsx`, `HeadingText`) is set by the segment: `#` is always
  Orca's `Markdown` of `markdown` (its size is not Orca's `Heading`'s, and nothing else matches it; one
  with a link to a note or a file carries `runs` and is a row of pieces, each stretch of text its own
  `Markdown` of `# text`, escaped by `runMarkdown` so it reads as the text it is (italics, strikethrough
  and highlight lost: the runs carry none), and each link a button; a web link in it opens). A
  `##` to `####` heading with nothing in it is Orca's `Heading` of `text` (a `####` the small semibold
  `Text`). One with anything in it, which `headingText` would drop (emphasis, strong, strikethrough,
  highlight, code, a link, an image, an escape) or a link to a note or a file or an issue reference, carries
  `runs` and is drawn by `Runs` as pieces of that same `Heading`, so its size, color and case are the plain
  one's: no `Text` nests in it, so emphasis, strong, strikethrough, highlight and code read as plain text; web
  links and issue references are `Link`s (their label in capitals in a `###`, as Orca's level 3 `Heading` draws its text, which a `Link` does not take), links to notes and files pressable buttons; an image is its alt text
  in parentheses, never a Markdown image. `text` is always the plain one: what a heading with no `runs` draws, and the note's title when it is
  the `#` one that opens it. A section's color comes from its place among the note's `##` headings
  (`sections.ts`); nothing matches the `#Heading` of a link against a heading's text. `headingText` drops `~~` too, reads an escaped character as itself (`\#` a `#`), and its only other reader, a callout's title,
  wants it plain as well.
- The line under a `###` or `####` heading is as long as its text by layout, not by measuring:
  the worker cannot know the font Orca is set to. A `Box` in a `Row` is as wide as the heading
  it holds, and under it a `Box` 3 pixels tall holds an `Image` (`size="full"`, `fit="cover"`,
  `rounded`) of one pixel of the section's color, which fills the width and is clipped to the
  height. The heading stays Orca's own text, so it can be copied and follows Orca's font. A
  `##` heading has its line too, because Orca's tones are only four.
  The person can turn the lines off with a switch on the vaults page (`sectionLines` in `state.ts`,
  on by default, persisted under the plugin's own key, no new access): off, the headings keep their
  room and the neutral band, and the reading view does not ask the worker for the lines.
- Orca's `Image`, and the images inside its `Markdown`, show only `.png`, `.jpg`/`.jpeg` and
  `.webp` files of the plugin, never SVG, and `Markdown` draws every image the full width,
  whatever its `width`: what needs a size or alignment is a segment the panel draws itself.
- Orca's `Markdown` opens only `http`, `https` and `mailto` links: a link to a note or a file in
  it is text that does nothing. So `inline.ts` turns the paragraphs and lists that have such
  links into runs, which the panel draws itself (`segments/runs.tsx`): the text as `Text`, each
  link as a small outline `Button` that opens the note or the file. An embed of a note, a heading
  or a block (`![[Note#Tools]]`, `![[Note|caption]]`, `![x](note.md)`) is such a link too, with the
  `layers` icon where a link has `link` (the run's `embed`), its caption or name shown as a link's
  alias is; it counts as a link of the note and a backlink of the embedded one, and where the panel
  draws no button (a callout, a task, a heading) it is bold text, as a link is. Its content is not
  drawn, and an embed of an image or another file is as before, but for an image in a paragraph with such an embed or a link: the line is runs, so the image shows as its alt text, as beside any link. Tasks are drawn with
  components too, because Orca's `Markdown` gives them a bullet.
- Each module has its tests next to it (`*.test.ts`, `*.test.tsx`); `panel.test.tsx` mounts the
  whole panel, view by view.
- Each module opens with a `/** … @module */` comment whose first sentence says what it is, in
  one line: the code reference shows it beside the module. A new module starts with one.
- `site/`: the project's page on GitHub Pages (https://moilolon.github.io/orca-obsidian-notes/),
  published by `.github/workflows/pages.yml` on each push to `main` and built on every pull
  request. `build.mjs` writes the cover from three sections of the README (*What this is*, *How
  it works*, *Getting started*) and fails if the output names a local path; TypeDoc
  (`typedoc.json`, intro in `reference.md`) writes the reference to `out/reference/`. It has its
  own `package.json` because TypeDoc supports TypeScript up to 6 and the plugin uses 7. The
  workflow builds it.
- `assets/draw-images.ps1` (`powershell -NoProfile -File assets/draw-images.ps1`) draws `icon.png`
  (the plugin's and the project's icon in Orca) from shapes, and `cover.png` (also the plugin's
  cover), the GitHub social preview (`social-preview.png`, uploaded by hand in Settings) and the
  gallery (`assets/screenshots/<view>-<theme>.png`, the manifest's `screenshots`: the three tabs, each in
  light and dark) around captures of
  the real panel: `Draw-Screenshot` puts `assets/screenshots/cover.png` in the cover's window and
  `Save-Gallery` puts each `assets/screenshots/panel/<view>-<theme>.png` in its own image (the
  window around it is the same dark one in both themes). The base is
  shared by every repo (the one in `moilolon/workbench`); only the repo's own part changes here. It
  is saved as UTF-8 with BOM, or PowerShell 5.1 breaks the accents.
- **Gallery captures:** the images of `assets/screenshots/panel/` (`tree`, `search` and `note`,
  each `-light` and `-dark`) are taken with `orca plugin shot local.notes --out <file>`, no
  `--theme` (it does not change the theme for real: `themeApplied` true left the panel's old
  ground) and no `--width` (the panel comes out 614×1282; `--height` is only for editors), with
  Orca set to that theme by the owner and its window minimized. They read the invented vault
  `src/panel/fixtures/demo-vault/` of the main checkout, never the tests' `fixtures/vault/`. Never
  capture the Vaults page or any vault that is not the demo one: they show paths and notes of the
  person's PC. A capture is a PNG written outside the repository (`--out` to a scratch folder) and
  copied in afterwards: Orca watches the plugin's folder and its worktrees, so writing in a
  worktree (or `npm install`) while capturing reloads the plugin.
    - Give the plugin the demo vault, with `<checkout>` the absolute path of the main checkout:
      `orca plugin dev request local.notes vaults.add --data '{"path":"<checkout>\\src\\panel\\fixtures\\demo-vault"}'`
      (on Windows; use forward slashes elsewhere). The open panel keeps the vault list it read when
      it mounted: open another panel of Orca (`orca plugin open <other plugin> --panel <id>`) and
      then this one (`orca plugin open local.notes --panel notes`) to mount it anew, after which the
      vault list has both vaults. Do not remove the person's vault or restart the plugin. Afterwards take the demo one away with
      `orca plugin dev request local.notes vaults.remove --data '{"path":"<the same path>"}'`, open
      the plugin's own panel again, and check that the person's vaults and active vault are as
      before. With two vaults the header shows the vault selector, which the one-vault captures lack.
    - What was observed with Orca 1.4.309, not a rule of Orca: an `--act` run does not show its
      effects in its own capture, and they are undone seconds after, the vault switch included. So
      each view is one `--act` run (at most 20 actions) that switches to the demo vault and gets the
      panel to the view, followed at once, in the same shell command, by a run without `--act` that
      is the capture. A press needs the control it names to be drawn already, so the lists put
      filler presses (`T` below) between steps; more filler, or a pause, and the capture finds the
      person's vault again: look at each one, and a capture that shows anything but the demo vault
      is deleted, not kept. Images may still be loading: repeat it.
    - `T` is `{"press":{"text":"↑"}}`, `V` is `{"press":{"label":"Vaults"}},T,T,{"press":{"label":"Use demo-vault"}},T,T`. The lists, one per view, each `[V, …]`:
        - `tree` (Raised beds highlighted): `{"press":{"text":"Notes"}},T,T,{"press":{"label":"Expand all folders"}},T,T,{"selectItem":{"label":"Notes tree"},"key":"Garden/Raised beds.md"},T,{"press":{"text":"Notes"}},T`
        - `note` (Raised beds): the same up to the `selectItem`, then `T,T`.
        - `search`: `{"press":{"text":"Search"}},T,T,{"type":{"label":"Search"},"text":"beds","submit":true,"replace":true},T,T,T`
    - `assets/screenshots/cover.png` is a copy of `panel/note-dark.png`. After the six captures are
      in place, redraw with `draw-images.ps1`.

## Development

```bash
npm install           # only the types (TypeScript and @types/node)
npm run typecheck     # orca plugin types, then tsc, emitting nothing
npm test              # orca plugin test .
npm run check         # orca plugin check: renders each scenario of panel.check.ts
npm run validate      # orca plugin validate: the manifest and its access list
powershell -NoProfile -File assets/draw-images.ps1   # redraws the icon, cover, preview and gallery
node assets/draw-sections.mjs                        # redraws the section lines shipped in assets/sections/
```

All four must exit 0 before a pull request. `.github/workflows/checks.yml` runs the types, the
tests and `orca plugin check` on every pull request (Dependabot's too) with the Orca CLI of the
latest release (its Linux package). The job is `checks`, the status the `main` ruleset requires.

- **Captures:** the tests can pass with a blank panel, so look at each change to a view.
  `orca plugin shot . --scenario <name> --json` draws a scenario of `src/panel/panel.check.ts`
  with the worker on a stand-in host, without loading the plugin, into `.orca/shots/`. It is
  not reliable: it has exited 0 having drawn Orca's own sidebar, the owner's sessions in it,
  with Orca's window visible and with it minimized, or the scenario asked before; `--theme`
  may not show; and a scenario draws images as placeholders. Open every PNG: one that is not
  the panel on the scenario asked is deleted at once and never attached anywhere. Never bring
  the window forward or change what the owner sees. When no capture comes out right, say so
  and the owner looks at the panel in Orca. While a plan is built, who takes it is in
  `docs/plan.md`, section 4.
- **Loading the plugin** (`orca plugin dev load`) runs its code with its access list, so only
  the owner approves it; never pass `--approve` on their behalf. Every worktree holds a copy
  with the same id, and a folder load is keyed `local.notes`, so Orca treats the copies as one
  development plugin: one copy loaded at a time. `orca plugin list --json` shows whether one is.
- **Where the plugin runs from.** Day to day, from the repository's checkout: Orca reloads it
  on every file change, so the owner sees what the checkout has. Not while workers build a
  phase (`docs/plan.md`): Orca watches the whole development folder, `.claude/worktrees/`
  included, so the plugin would reload, and its worker restart, every time an agent saves a file
  in any worktree, and several worktrees push the folder past the 2,000 entries Orca loads
  (`plugin_invalid`). For that time, and for a live check of a branch, it runs from a clean copy
  outside the repository:
    1. `git archive <ref> | tar -x -C <dir>`, with `<dir>` a new, empty folder outside the
       repository (no worktrees, no `.git`, no `cache/`). It needs no `npm install`: the
       plugin has no runtime dependencies.
    2. `orca plugin dev unload` the folder loaded before, then the owner loads `<dir>`
       (`orca plugin dev load <dir>`). A folder Orca has not approved needs the owner's
       approval; never pass `--approve`.
  For the next round, extract the new ref into the same `<dir>` (empty it first, but for its
  `cache/`): Orca reloads it once. When the work ends and its worktrees are removed, unload the
  copy and the owner loads the checkout again.
- `node_modules` is shared by every worktree (an Orca shared path): never `npm install` from a
  worktree.

## Git

The full workflow (commits, branches and pull requests) is in `.claude/rules/git-workflow.md`.

- **`gh`:** always as `GH_TOKEN=$(gh auth token --user moilolon) gh …`, command by command. gh's
  active account is the work one, which must not act on this repo; do not switch it. `git`
  already uses `moilolon` through the `includeIf` of `C:/Developer/PERSONAL/`.
