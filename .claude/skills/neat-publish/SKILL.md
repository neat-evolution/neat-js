---
name: neat-publish
description: Automates the neat-js commit, PR, beachball change-file, merge, and manual release workflow using the scripts in this skill. Use when checking branch/PR status, verifying changed workspaces, committing changes, opening or merging a PR, adding change files, or releasing packages from main.
---

# Neat Publish

Run each step the user asked for. When the user only asked for one phase, pause before starting
the next; an explicit request for multiple phases (or a release) covers them. Merging a pull
request never publishes packages; releases run only when started by hand on `main`
([0007](../../../docs/decisions/0007-manual-releases.md)).

For human-facing setup, interactive `yarn change`, previewing `yarn beachball bump`, or recovering
from a half-failed release, see [development.md](../../../development.md).

## 1. Check status and branch

Check the current branch's PR and release status (pass `<branch>` to inspect another branch):

```bash
node .claude/skills/neat-publish/scripts/check-status.js
```

It prints JSON with `branch`, `pr`, `workflow`, and `summary`:

| `summary`             | What to do                                                              |
| --------------------- | ----------------------------------------------------------------------- |
| `no_pr` on `main`     | Create a feature branch before editing: `git checkout -b <branch-name>` |
| `no_pr` on a branch   | Continue working; open a PR when ready                                  |
| `pr_open`             | Continue working on the open PR (this script does not report CI state)  |
| `pr_closed`           | PR was closed without merging; start a new branch from `main`           |
| `merged`              | Merged and not yet released; run step 6 only when asked to release      |
| `release_in_progress` | Release workflow is running; wait instead of pushing or starting again  |
| `release_failed`      | Release workflow failed after merge; inspect its logs before retrying   |
| `complete`            | Release succeeded after merge; switch to `main` and delete the branch   |

## 2. Verify and commit

While iterating, run the targeted verifier on workspaces with uncommitted changes:

```bash
node .claude/skills/neat-publish/scripts/verify.js          # runs check, format, test
node .claude/skills/neat-publish/scripts/verify.js --check  # runs check only
```

See [references/verify.md](references/verify.md) for all flags and output fields.

Before committing, run the repo-level checks from the root:

```bash
yarn fmt         # alias: yarn format; fixes format and lint
yarn check:repo  # check + package exports + beachball check (--no-fetch)
yarn test        # all tests in packages/
```

Write conventional commit messages as `<type>(<scope>): <description>`. The `pre-commit` hook blocks
commits to `main` and runs `yarn vp staged && yarn vp check --no-fmt --quiet`; the `commit-msg` hook
enforces `@commitlint/config-conventional` and `@commitlint/config-workspace-scopes`.

- **Scope:** a workspace package folder name without `@neat-evolution/` (e.g., `core`, `neat`).
  Omit the scope for repo-level commits.
- **Types that trigger bumps in `generate-change-files.js`:** `feat` (`minor`), and `fix`, `perf`,
  `refactor` (`patch`). `docs`, `style`, `test`, `build`, `ci`, and `chore` are skipped.

```text
feat(core): add genome validation helper
fix(neat): handle empty species list
chore: update root devDependencies
```

## 3. Push and open a PR

```bash
git push -u origin HEAD
gh pr create --title "..." --body "..."
```

Summarize the changes in the title and body.

## 4. Add change files

Check these behaviors of `generate-change-files.js` before running it:

- **It commits and pushes immediately.** Preview with `--dry-run` first.
- **Breaking changes on `0.x` packages:** every package is still `0.x`, so breaking changes should
  use `minor` with a `BREAKING:` comment (see [references/beachball.md](references/beachball.md)).
  `generate-change-files.js` currently writes `major` for `!` commits (tracked in
  [261225-repo-breaking-change-type.md](../../../.devnotes/tickets/open/261225-repo-breaking-change-type.md)).
  Create breaking change files manually until that is fixed.
- **Skipped commits vs `beachball check`:** the generator skips unscoped commits and `docs`,
  `style`, `test`, `build`, `ci`, and `chore` commits, but CI's `yarn check:beachball` requires a
  change file for every modified package that is published. Add a `none` change file when a package changed with no
  publishable bump.

```bash
node .claude/skills/neat-publish/scripts/generate-change-files.js --dry-run
node .claude/skills/neat-publish/scripts/generate-change-files.js
```

To add a change file manually (for a `0.x` breaking change, a `none` entry, or a custom message):

```bash
yarn beachball change --no-commit --package @neat-evolution/<pkg> --type <type> --message "<msg>"
```

After adding manual change files, commit `change/` and push (`chore: add change files`).

## 5. Merge the PR

If the PR has merge conflicts, `merge-and-release.js` automatically rebases onto `origin/main` and
runs `git push --force-with-lease`. If conflicts need manual resolution, it aborts the rebase and
exits. Both CI polling and workflow watching time out after 5 minutes.

```bash
node .claude/skills/neat-publish/scripts/merge-and-release.js [<pr-number>]
```

It waits for PR CI checks to pass, merges with `gh pr merge --rebase --delete-branch`, switches to
`main`, pulls `--rebase origin main`, deletes the local and remote feature branch, and stops—printing
`gh workflow run release.yml`.

Manual equivalent:

```bash
gh pr checks
gh pr merge --rebase --delete-branch
```

## 6. Release from `main`

Run this when explicitly asked to publish:

```bash
node .claude/skills/neat-publish/scripts/merge-and-release.js --release
```

On `main`, `--release` watches an in-progress `Release` run if one exists, or dispatches
[release.yml](../../../.github/workflows/release.yml) (`gh workflow run release.yml --ref main`),
watches it, and pulls `main` after it succeeds. For what `release.yml` runs, previewing versions,
and recovering from a halfway failure, see [development.md#release](../../../development.md#release).

## When CI fails

Start with `gh pr checks` to get the failing run's link and ID, then read its logs, fix the root
cause, and push a new commit:

```bash
gh pr checks
gh run view <run-id> --log-failed
```

CI ([pr.yml](../../../.github/workflows/pr.yml)) runs these checks that are not part of
`yarn check:repo && yarn test`:

- `yarn workspace @neat-evolution/demo cartpole:acceptance`
- `yarn check:beachball` (fetching `main`)
- `yarn test:browser` (Chromium)

## References and neighbours

| File                                                                       | Owns                                                                       |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [references/beachball.md](references/beachball.md)                         | Change-file JSON format, bump types, `none` entries, `beachball.config.cjs` |
| [references/verify.md](references/verify.md)                               | `verify.js` flags, output format, and usage examples                       |
| [development.md](../../../development.md)                                  | Human setup, Vite+ config map, `yarn beachball bump` preview, release steps |
| [AGENTS.md](../../../AGENTS.md)                                            | Repo commands, package ownership table, TypeScript/ES module rules, layout |
| [0007-manual-releases.md](../../../docs/decisions/0007-manual-releases.md) | Why merging never publishes and releases run by hand from `main`           |
