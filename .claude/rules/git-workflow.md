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

## This repo

- **Versions:** a version bump is its own pull request (`chore: bump the version to X.Y.Z`), then
  an annotated tag `vX.Y.Z` on its commit and a GitHub release with the changes. Check that `main`
  already has the new version before tagging: the catalog never accepts a moved tag. The Orca
  Community Plugins catalog lists the tag on its next run, as `moilolon.notes`.
- **In Orca**, the plugin runs as a development plugin (`local.notes`) from a clean copy of
  `main` outside the repository, never from this folder: Orca reloads a development folder on
  every file change in it, the worktrees under `.claude/worktrees/` included, so agents at work
  would restart the owner's panel. After a merge, extract `main` into that folder again
  (`CLAUDE.md`, *Loading the plugin for a live check*): Orca reloads it once. New access needs a
  new approval. Do not install `moilolon.notes` next to it: Orca would show two *Obsidian*
  panels.
- **Phases:** a request too large for one pull request is built as `docs/plan.md` says: phases
  written there first, with the owner's yes, then a pull request per phase.
