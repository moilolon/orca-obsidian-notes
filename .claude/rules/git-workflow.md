# Git workflow

Repository: `moilolon/orca-obsidian-notes`. Default branch: `main`.

## Branches

Format `<type>/<short-description>`, lowercase kebab-case, always off `main`.

Types: `feature`, `bugfix`, `hotfix`, `refactor`, `docs`, `style`, `test`, `chore`.

## Commits

Conventional format, imperative, lowercase; in English, pull request titles too:

```text
type(scope): description

[optional body: the why, when not obvious]
```

- The scope is optional; the types are the ones above.
- One line of at most 72 characters with no trailing period, for example
  `feature(settings): add the settings page`.
- A body only when the why is not obvious: a blank line, then lines wrapped at 72.
- No `Co-Authored-By` or other attribution.
- Commits, including those made through the GitHub API, carry the account's primary address (the
  one in `git config user.email`): with the noreply one, GitHub adds a `Co-authored-by` to the
  squash.

## Pull requests

- Title `type: Description`, squash-merged into `main` (GitHub appends `(#N)`), with the PR title
  and body as the commit.
- Body: *What changes*, *Why* and *How to check it*.
- Assignee: `moilolon`. The labeler workflow adds it when a pull request is opened or reopened; it
  skips Dependabot's, which come assigned from `dependabot.yml`.
- Checks (`.github/workflows/checks.yml`, job `checks`), if the repo has them, must be green before
  merging.

## Versions

- The version lives in `package.json` (and, where they exist, in `package-lock.json`,
  `orca-plugin.json` and `src/manifest.base.json`). It is never changed by hand: the
  `moilolon-release` app writes it.
- The pull request's title decides the version: `feature` bumps the minor, `bugfix` and `hotfix`
  the patch, and a `!` after the type (`feature!: …`) the major. Any other title, and Dependabot's
  pull requests, release nothing. A repo's first version is `0.1.0`.
- When the pull request is opened, reopened or edited (its title, for example), or gets new
  commits, `.github/workflows/version.yml` gives it its size label and, only while its title
  releases a version, the `major`, `minor` or `patch` one. If the branch does not carry the version
  it should (the next one if the title releases, `main`'s if not), the app adds the commit
  `chore: bump the version to X.Y.Z` to it: `git pull` before working on it again. When another
  pull request releases a version, `.github/workflows/release.yml` adds that commit to the ones
  still open that need it. Dependabot's pull requests, and any from a fork, are left out.
- When a pull request whose title releases a version is merged, `.github/workflows/release.yml`
  tags the squash commit as `vX.Y.Z` and publishes the release, with its notes grouped by label
  (`.github/release.yml`).
- Those two workflows, their script (`.github/scripts/release.mjs`), `.github/release.yml`, the
  labeler workflow and the common block of `.github/labeler.yml` come from workbench's templates:
  they are changed there, not here.

## This repo

- **Catalog:** the Orca Community Plugins catalog lists each new tag on its next run, as
  `moilolon.notes`, and never accepts a moved tag: every merged pull request whose title
  releases a version reaches whoever installed the plugin from it.
- **In Orca**, the plugin runs from this folder as a development plugin (`orca plugin dev load .`,
  `local.notes`): Orca reloads it on every file change, so what the main checkout has, its branch
  and its uncommitted edits, is what runs; nothing needs reinstalling. While workers build a
  phase it runs from a clean copy outside the repository instead, and comes back here when they
  end (`CLAUDE.md`, *Where the plugin runs from*). New access needs a new approval. Do not
  install `moilolon.notes` next to it: Orca would show two *Obsidian* panels.
- **Phases:** a request too large for one pull request is built as `docs/plan.md` says: phases
  written there first, with the owner's yes, then a pull request per phase.
