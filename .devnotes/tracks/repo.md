# Track: repo

**Purpose:** keep the repository easy to build, check and release. **Status:** active.

## Scope

Root settings, `pack.config.ts`, `scripts/`, the GitHub workflows, the Git hooks, the `neat-publish`
skill, `AGENTS.md`, `development.md`, `docs/` and these notes.

## Policies

- **Publish on merge to `main`.** Releases run automatically via `@heygrady/publish` (`ciMode: "auto"`,
  [0015](../../docs/decisions/0015-vibes-publish-auto.md)).

## Now

- Migrated publishing to `@heygrady/publish@0.16.0` (`ciMode: "auto"`) on `feat/adopt-vibes-publish`
  ([02-publish-alignment](../projects/02-publish-alignment/README.md),
  [261227-repo-adopt-vibes-publish](../tickets/closed/261227-repo-adopt-vibes-publish.md)); retired
  `beachball`, `neat-publish`, `@commitlint/*`, ADR 0007, and `261225-repo-breaking-change-type`.
- The last release was on 2026-12-25
  ([261225-repo-next-release](../tickets/closed/261225-repo-next-release.md)).

## Backlog

- Correct change files for breaking changes, before the next one is made
  ([261225-repo-breaking-change-type](../tickets/open/261225-repo-breaking-change-type.md)).
- Smaller files ([261225-repo-large-files](../tickets/open/261225-repo-large-files.md)).
- A leftover secret
  ([261225-repo-leftover-settings](../tickets/open/261225-repo-leftover-settings.md)).
- Make the code smaller ([01-package-organization](../projects/01-package-organization/README.md) has
  the reasons and the order): small cleanups
  ([261225-repo-small-cleanups](../tickets/open/261225-repo-small-cleanups.md)) and three small packages
  ([261225-repo-fold-packages](../tickets/open/261225-repo-fold-packages.md)), which waits for the owner.
