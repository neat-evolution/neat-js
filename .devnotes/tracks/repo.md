# Track: repo

**Purpose:** keep the repository easy to build, check and release. **Status:** active.

## Scope

Root settings, `pack.config.ts`, `scripts/`, the GitHub workflows, the Git hooks, the `neat-publish`
skill, `AGENTS.md`, `development.md`, `docs/` and these notes.

## Policies

- **Merging publishes nothing.** Releases are started by hand
  ([0007](../../docs/decisions/0007-manual-releases.md)).

## Now

- The next release waits for the simple session
  ([261225-repo-next-release](../tickets/parked/261225-repo-next-release.md)).

## Backlog

- Correct change files for breaking changes, before the next one is made
  ([261225-repo-breaking-change-type](../tickets/open/261225-repo-breaking-change-type.md)).
- Checks that need no build
  ([261225-repo-source-imports](../tickets/open/261225-repo-source-imports.md)).
- Smaller files ([261225-repo-large-files](../tickets/open/261225-repo-large-files.md)).
- Leftover settings
  ([261225-repo-leftover-settings](../tickets/open/261225-repo-leftover-settings.md)).
