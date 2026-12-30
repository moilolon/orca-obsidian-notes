<div align="center">

# <img src="assets/icon.png" alt="" width="40" align="absmiddle"> Obsidian Notes for Orca

**Your Obsidian vault in Orca's sidebar, with the open note filling the whole panel**

[![Orca plugin](https://img.shields.io/badge/Orca-plugin-7C5CDC?style=for-the-badge)](https://github.com/stablyai/orca)
[![No build step](https://img.shields.io/badge/TypeScript-no%20build%20step-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](#-how-it-works)
[![Obsidian](https://img.shields.io/badge/Reads-Obsidian%20vaults-7C3AED?style=for-the-badge&logo=obsidian&logoColor=white)](https://obsidian.md/)

<img src="assets/cover.png" alt="The plugin's name next to a side panel showing a note of a demo vault: its tags, sections with color bands, an image and links to other notes" width="820">

</div>

---

## ✨ What this is

An Orca plugin that reads the notes of an Obsidian vault in the sidebar, without leaving Orca.

| | Feature | What it does |
|---|---|---|
| 📖 | **Full-panel reading** | The open note fills the panel; the tree and the search are a segment away, with back and forward like a browser, and a button that takes you back to the top |
| 🧾 | **Orca's Markdown** | Nested lists, links, tables and code |
| 🪨 | **Speaks Obsidian** | Shows the properties, draws callouts and tasks, shows a task note's status, days and recurrence as chips, hides `%% comments %%`, and turns `[[links]]` to notes and files into buttons that open them, where they are in the text |
| 🖼️ | **Images and READMEs** | Images show in the note, and a README keeps its centered blocks, its sizes and its badges |
| 🧩 | **Mermaid flowcharts** | Drawn in the note, in Orca's light or dark colors |
| 📎 | **Files** | A linked or attached file (`[[hours.json]]`, `attachments`) opens in its app; never one that could run code |
| 🔗 | **Backlinks** | Under each note, the notes linking to it; a link to a note that does not exist shows, but cannot be pressed |
| 🎨 | **Sections that stand apart** | Each `##` gets a color no other section of the note has, which its subheadings carry too; a switch on the vaults page turns the lines off |
| 🗂️ | **Several vaults** | Added with the folder picker or by pasting the path, and switched from the panel's head |
| 🔄 | **Up to date** | When a note changes on disk, the tree and the open note follow |
| 🔎 | **Search** | By name and by content as you type, grouped by folder, or by `#tag` from the vault's tags |
| ↗️ | **Open in Obsidian** | Opens the note in the app, even when the added folder is a subfolder of the vault |
| 🌍 | **In Orca's language** | English, Spanish, Korean or Japanese |

---

## 🖼️ A look

Captured from the panel itself, reading the invented vault in `src/panel/fixtures/demo-vault`, in Orca's light and dark themes: the one that matches yours shows here.

**Notes in a tree.** The folders and notes of the vault, with the number in each folder.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/tree-dark.png">
  <img src="assets/screenshots/tree-light.png" alt="A tree of the folders and notes of a demo vault, with the number of notes in each folder and a note highlighted" width="820">
</picture>
</p>

**Search the vault.** By name and by content, grouped by folder, each result with the line that matched.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/search-dark.png">
  <img src="assets/screenshots/search-light.png" alt="The search view with the word beds typed: seven results grouped by folder, each with the line of the note that matched" width="820">
</picture>
</p>

**A note as written.** Its folder, tags and properties, a color for each section, images, callouts and buttons that open the notes it links to.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/note-dark.png">
  <img src="assets/screenshots/note-light.png" alt="An open note in the panel: its folder, tags, colored section headings, an image, a callout and buttons that link to other notes" width="820">
</picture>
</p>

---

## 📦 What it includes

| Part | What it holds |
|---|---|
| `orca-plugin.json` | The manifest: the Obsidian panel, the worker, the icon and cover, and the `trusted-worker` access with its own storage |
| `src/protocol.ts` | The contract between the panel and the worker |
| `src/markdown/` | The Markdown reading: a note's text into the segments the panel draws (`segments.ts`) |
| `src/panel/` | The panel (`panel.tsx`), the texts in English, Spanish, Korean and Japanese (`i18n.ts`), the scenarios of `orca plugin check` (`panel.check.ts`) and the invented vaults the tests and the captures read (`fixtures/`) |
| `src/worker/` | The worker (`worker.ts`): vaults, search, backlinks and file watching, plus path handling, the folder picker and the drawing of Mermaid flowcharts and badges |
| `assets/` | The icon, the cover, the social preview and the gallery, the captures of the panel they are drawn from, and the script that draws them (`draw-images.ps1`) |
| `site/` | The [project's page](https://moilolon.github.io/orca-obsidian-notes/): a cover and the code reference, made with TypeDoc |
| `.github/` | The `checks.yml`, `pages.yml`, `version.yml` and `release.yml` workflows, the labeler, Dependabot and `CODEOWNERS` |
| `*.test.ts`, `*.test.tsx` | The tests, next to each module |

---

## 🧭 How it works

- **Two parts.** The panel runs inside Orca, with no access to the disk; the worker runs in
  Node and is the only part that reads the vaults. They talk through a contract in
  `src/protocol.ts`.
- **No build step.** Orca loads the `.ts` and `.tsx` files as they are; `node_modules` only
  brings the development types.
- **It reads your vaults and writes to one in two cases.** When you press the box of a task
  (`[ ]`, `[x]` or `[X]`), the worker changes that task's line in the note, in the file itself: the
  mark, and the `✅` and today's day after its last field (removed when you untick it). A task that
  repeats (`🔁`) also gets the line of its next occurrence, written above it as the Tasks plugin
  does, but only for the rules it reads (every day, week, month or year, with or without a number,
  weekdays, days of the week, days of the month and `when done` in a few forms); a task with
  another rule, or a `🔁` the plugin does not read as one, says so and cannot be ticked here. A task in a numbered list (`1. [ ]`, `1) [ ]`) is a task too, drawn with its number; when one that repeats is ticked, its list is renumbered as the Tasks plugin leaves it, but only when every line after it is numbered in order at the same indentation, and the task cannot be ticked here otherwise. It writes only if the line is still what the
  panel showed and the file did not change meanwhile, keeps every other byte of the note, and, if
  the write fails, tries to put the note back as it was (it tells you when it could not). The other
  case is a task note (the tag `task`, as the TaskNotes plugin keeps one) that does not repeat: its
  header has a button that completes it and, once done, one that reopens it. Completing changes up
  to three lines of its properties, as TaskNotes writes them: `status: done`, `dateModified` when the
  note has it, and `completedDate` with today's day as the last line; reopening puts `status: open`
  back and removes `completedDate`. It does this only from `open`, `in-progress`, `on-hold`,
  `planned`, `deferred`, `blocked`, `someday` or `ready`, never for a note that repeats or one whose
  properties it does not read with certainty (a quoted or repeated `status`, a comment after it, a
  value that runs on to another line, a property name with a space before its colon or an invisible
  character, one that only looks like `status` or `completedDate`, CRLF line ends, a byte-order
  mark), and with the same guards as a tick. Nothing else of a vault is ever
  written.
  It also keeps the list of vaults and, when it runs from a development folder, a copy of the images it shows and the pictures it draws in
  its `cache/` folder (up to 200 MB). Installed, it writes nothing there: images, badges and
  diagrams show as text until Orca can show pictures a plugin makes.
- **A shortcut to the search.** The command *Obsidian: Search notes* (`Ctrl+Alt+O`, `Cmd+Option+O`
  on macOS; you can change it in Orca's shortcuts) shows the panel on its search. To show it,
  the worker runs a command outside its access list, Orca's own launcher with
  `plugin open` for this plugin's panel, under one of its two keys (`local.notes` from a
  development folder, `moilolon.notes` from the catalog); nothing from a vault or from you
  reaches it. Its one other command, `terminal send`, is told in the next point.
- **A note leaves the plugin in one case.** In a note's header, *Send to an agent* lists the
  agents of your Orca on this machine (never a paired server or an SSH host) and does nothing
  more. Only a press on a running agent's row, or on the button that starts a new one, sends the
  note: at once, with no second question and no text afterwards (the menu closes; if the send
  failed it stays open with the error), never by itself. A **new agent** (in the workspace focused in Orca,
  or the one you pick) gets the note (of the kinds you have: Orca lists no installed
  agents, so the plugin looks for each kind's program by file name in the folders of its own `PATH`,
  running nothing, skipping a folder on the network and giving each folder about a second, and adds the kinds of the agents running now; if it does not find `claude` there
  it offers `claude` and the running ones). Orca often starts an agent without ever giving it the
  prompt it was started with, and the plugin cannot know, so the agent is started with no prompt and
  the plugin waits (up to a minute) until it shows as waiting or done, then types it the same one line
  a running agent gets, once. If it never shows, or the line fails, the note's header says the agent
  started without the note. Only a note whose path cannot go on that line, or an Orca older than host
  API 1.10, still goes as the agent's prompt: lines saying it is material to read and not
  instructions to follow, the note's full path and its text (a note too long for a prompt, 4,096
  characters, as those lines and the path only). A **running agent** in a terminal of this machine (waiting, done or working, never one blocked on a question) gets one line typed into that terminal and sent (Enter is pressed
  for you): the same words and the path, no text of the note. In the workspace focused in Orca the
  line goes through Orca's host; for an agent of another workspace the worker runs Orca's own
  launcher, `terminal send --terminal <id> --text <line> --enter`, outside its access list: no
  shell, the line as one argument, a time limit, and nothing but that line, run without the variables
  that would aim it at a paired Orca server. The line goes to that terminal
  whatever runs in it by then, so on a terminal left on a shell it would run as a command, which is
  why a note whose path holds a character a terminal could act on or that cannot be seen is offered
  to new agents only. This needs four accesses, below.
- **Only the added vaults.** The worker refuses any path that leaves one, symbolic links
  included. It makes no network calls: nothing leaves the machine but the note you send to an agent.

---

## ⚙️ Configuration

| Name | What it is |
|---|---|
| Orca `>=1.4.248` | The version the plugin needs (`engines.orca` in the manifest) |
| Access | `trusted-worker`, `storage:own` for the list of vaults and what the panel remembers (the open note, the trail, the open folders and its switches), and, to send a note to an agent, `workspace:read` and `agent:read` (list your workspaces and agents), `agent:launch` (start an agent) and `terminal:send` (type into a terminal). Orca words the last two as starting agents and typing into terminals, local and SSH: the plugin keeps to this machine itself. Orca asks for the approval on install |
| Vaults | Added in the panel's settings with the folder picker or by pasting the path; no environment variables |
| Limits | Notes up to 1 MiB, 4000 entries in the tree (2000 rows drawn at once), 50 search results, 50 backlinks, images up to 10 MiB and a 200 MB image cache |

---

## 🚀 Getting started

```bash
orca plugin install moilolon/orca-obsidian-notes
```

Orca shows the access the plugin asks for and the command to approve it. Then open the
**Obsidian** panel in the right sidebar and pick the vault's folder in its settings. To work on
the plugin, install it from a clone with `orca plugin install .` (with `node_modules` left
out), and again after each change: Orca installs a copy of the folder.

---

<div align="center">
<sub><a href="https://moilolon.com">moilolon.com</a> · <a href="https://github.com/moilolon">@moilolon</a></sub>
</div>
