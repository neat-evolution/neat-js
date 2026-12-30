---
title: Adopt @heygrady/publish (ciMode auto) in place of Beachball, neat-publish, and commitlint
status: closed
track: repo
created: 2026-12-27
updated: 2026-12-27
---

Align `neat-js`'s publishing rig with `vibes-repo` and `hexagonoids`
([project 02](../../projects/02-publish-alignment/README.md)). Replace `beachball`, the custom
`neat-publish` scripts, generic parts of `scripts/check-package-exports.mjs` (once ported to
`vibes-repo`), and `@commitlint/*` with `@heygrady/publish` in standalone `"auto"` CI mode
(automatic path-based conventional-commit versioning + optional `.changeset/*.md` overrides +
publish on merge to `main`).

Supersedes [261225-repo-breaking-change-type](261225-repo-breaking-change-type.md) and ADR
[0007-manual-releases.md](../../../docs/decisions/0007-manual-releases.md) once landed.

**Blocked on:** `vibes-repo` project `11-publish-alignment` shipping:
- `node` ecosystem `yarn.lock` refresh
- packed-artifact verification (ported from `scripts/check-package-exports.mjs`)
- topological publishing with `access: "public"` & npmjs provenance readiness
- `publish.ciMode: "auto"` support
- standalone `@heygrady/publish` contract (without requiring `@heygrady/flow`)

## Done when

- [ ] Install/pin `@heygrady/publish` (and `@heygrady/vibes-config` if needed) from GitHub Packages
  (using a temporary `read:packages` token while `vibes-repo` finishes its public-readiness review)
  and configure `publish.ciMode: "auto"` with `access: "public"` on GitHub Packages.
- [ ] Replace `.github/workflows/release.yml` (`beachball publish` on `workflow_dispatch`) with
  `vibes-publish ci` on `push: [main]` (and `workflow_dispatch` for manual reruns).
- [ ] Replace generic pack/export/type checks in `scripts/check-package-exports.mjs` with
  `vibes-publish`'s packed-artifact verifier (keeping the `evolution.fixture.ts` runtime smoke test
  in `neat-js`).
- [ ] Wire `@heygrady/publish`'s commit-msg validator into `.vite-hooks/commit-msg` and remove
  `beachball`, `beachball.config.cjs`, `change/`, `.claude/skills/neat-publish/`, and
  `@commitlint/*`.
- [ ] Close [261225-repo-breaking-change-type](261225-repo-breaking-change-type.md) as superseded
  and supersede ADR [0007](../../../docs/decisions/0007-manual-releases.md).
- [ ] Verify end-to-end: `yarn vibes-publish status` computes expected bumps across the 22-package
  graph, and a merge to `main` versions, refreshes `yarn.lock`, verifies packed exports, publishes
  in topological order, tags, and creates GitHub Releases cleanly.
- [ ] Update `AGENTS.md` and `development.md` to document the new release workflow.

## Log

- 2026-12-27: Filed from [project 02](../../projects/02-publish-alignment/README.md); waits on
  `vibes-repo` project `11-publish-alignment`.
- 2026-12-30: Migrated on `feat/adopt-vibes-publish`: installed `@heygrady/publish@^0.16.0` and
  `@heygrady/vibes-config@^0.8.0` (removing `beachball`, `.claude/skills/neat-publish`, and
  `@commitlint/*`, -119 packages / -4.47 MiB), added `vibes.json` (`ciMode: "auto"`), updated
  `release.yml`, `pr.yml`, `.vite-hooks/commit-msg`, `AGENTS.md`, `development.md`, recorded ADR
  `0015-vibes-publish-auto.md` (superseding ADR 0007), and closed `261225-repo-breaking-change-type`
  as superseded. `yarn check:repo` + `vibes-publish verify` (23 packages, 29 exports) green. Closed
  (completed).
