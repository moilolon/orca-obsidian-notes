# Git workflow

Repository: `moilolon/orca-obsidian-notes`. Default branch: `main`.

## Branches

Format `<type>/<short-description>`, lowercase kebab-case, always off `main`.

Types: `feature`, `bugfix`, `hotfix`, `refactor`, `docs`, `style`, `test`, `chore`.

## Commits

Conventional format, imperative, lowercase, in English:

```text
type(scope): description

[optional body: the why, when not obvious]
```

- The scope is optional; the types are the ones above.
- One line of at most 72 characters with no trailing period, for example
  `feature(settings): add the settings page`.
- A body only when the why is not obvious: a blank line, then lines wrapped at 72.
- No `Co-Authored-By` or other attribution.

## Pull requests

- Title `type: Description`, squash-merged into `main` (GitHub appends `(#N)`), with the PR title
  and body as the commit.
- Body: *What changes*, *Why* and *How to check it*.
- Assignee: `moilolon`. The labeler workflow assigns a pull request that has none when it is
  opened; Dependabot's come assigned from `dependabot.yml`.
- Checks (`.github/workflows/checks.yml`, job `checks`) must be green before merging.

## Versions

- The version lives in `package.json` (and, where they exist, in `package-lock.json` and
  `orca-plugin.json`). It is never changed by hand: the `moilolon-release` app writes it.
- The pull request's title decides the version: `feature` bumps the minor, `bugfix` and `hotfix`
  the patch, and a `!` after the type (`feature!: …`) the major. Any other type, and Dependabot's
  pull requests, release nothing. A repo's first version is `0.1.0`.
- When the pull request is opened, or its title changes, `.github/workflows/version.yml` gives it
  the `major`, `minor` or `patch` label and its size label, and the app adds the commit
  `chore: bump the version to X.Y.Z` to the branch: `git pull` before working on it again.
- When it is merged, `.github/workflows/release.yml` tags the squash commit as `vX.Y.Z` and
  publishes the release, with its notes grouped by label (`.github/release.yml`).
- Those two workflows, their script (`.github/scripts/release.mjs`) and the common block of
  `.github/labeler.yml` come from workbench's templates: they are changed there, not here.

## This repo

- **Catalog:** the Orca Community Plugins catalog lists each new tag on its next run, as
  `moilolon.notes`, and never accepts a moved tag: every merged `feature` or `bugfix` reaches
  whoever installed the plugin from it.
- **In Orca**, the plugin runs from this folder as a development plugin (`orca plugin dev load .`,
  `local.notes`): Orca reloads it on every file change, so what the main checkout has, its branch
  and its uncommitted edits, is what runs; nothing needs reinstalling. While workers build a
  phase it runs from a clean copy outside the repository instead, and comes back here when they
  end (`CLAUDE.md`, *Where the plugin runs from*). New access needs a new approval. Do not
  install `moilolon.notes` next to it: Orca would show two *Obsidian* panels.
- **Phases:** a request too large for one pull request is built as `docs/plan.md` says: phases
  written there first, with the owner's yes, then a pull request per phase.
