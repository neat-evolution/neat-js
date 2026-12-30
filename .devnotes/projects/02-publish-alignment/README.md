# Project 02: Align Publishing with `vibes-repo` and `hexagonoids`

**Goal:** Retire `beachball`, the custom `neat-publish` scripts, `scripts/check-package-exports.mjs`
(once ported), and `@commitlint/*`, and adopt `@heygrady/publish` from `vibes-repo` in `"auto"` CI
mode (automatic versioning from conventional commits + optional `.changeset/*.md` overrides +
publish on merge to `main`).

**Status:** planned (2026-12-27). Blocked on `vibes-repo` project `11-publish-alignment` shipping
the required improvements first.

## Why

`neat-js` currently runs `beachball` with manual `workflow_dispatch` releases (ADR
[0007](../../docs/decisions/0007-manual-releases.md)) and a custom
`.claude/skills/neat-publish/scripts/generate-change-files.js` script that parses commit scopes
(silently skipping unscoped/multi-package commits and misclassifying `0.x` breaking changes as
`major` — [261225-repo-breaking-change-type](../../tickets/open/261225-repo-breaking-change-type.md)).

Aligning on `@heygrady/publish` gives `neat-js`:
- Automatic path-based conventional-commit versioning with proper `0.x` breaking-change semantics
  (breaking -> `minor`, `1.0.0` only via explicit `.changeset/*.md` override) and transitive
  `workspace:` dependent patch cascades.
- Publish on merge to `main` (`publish.ciMode: "auto"`), superseding ADR 0007 so small releases
  happen automatically on merge without manual `workflow_dispatch` ceremonies.
- One strict Conventional Commits parser shared between `.vite-hooks/commit-msg` and the
  versioner, retiring `@commitlint/*`.

## What `neat-js` Contributes Back to `vibes-repo`

Before migrating `neat-js`, two things it already does best are being ported into `vibes-repo`
(project `11-publish-alignment`):

1. **Packed-artifact verification (`scripts/check-package-exports.mjs`):** Packing every public
   workspace, unpacking into an isolated store with only declared dependencies, verifying runtime
   `import` of every export, and type-checking under both `bundler` and `nodenext`. (Plus CLI `bin`
   `--help` checks in `vibes-repo`.) `neat-js` can keep its evolution runtime smoke test as a small
   repo-specific hook or test while delegating the generic pack/export/type check to `vibes-repo`.
2. **Topological public-package publishing:** Publishing a 22-package dependency graph to GitHub
   Packages (with `access: "public"`, and ready for npmjs.com OIDC `--provenance` if needed later).

## Plan

1. Wait for `vibes-repo` project `11-publish-alignment` tickets to ship and publish updated
   `@heygrady/publish` (and `@heygrady/vibes-config` / `@heygrady/git-hooks`).
2. Execute [261227-repo-adopt-vibes-publish](../../tickets/open/261227-repo-adopt-vibes-publish.md)
   in `neat-js` (which also supersedes
   [261225-repo-breaking-change-type](../../tickets/open/261225-repo-breaking-change-type.md) and
   ADR [0007](../../docs/decisions/0007-manual-releases.md)).

## Companion Projects

- `vibes-repo` (owner): `.devnotes/projects/11-publish-alignment/README.md`
- `hexagonoids`: `.devnotes/projects/06-publish-alignment/README.md`
