# 0015: Automatic publishing on merge to `main` via `@heygrady/publish`

- Status: decided; supersedes [0007](0007-manual-releases.md)
- Date: 2026-12-30

**Decision:** retire `beachball`, the custom `neat-publish` scripts, and `@commitlint/*`, and
publish automatically on merge to `main` using `@heygrady/publish` in `publish.ciMode: "auto"`
(`vibes.json`).

## Why

Maintaining separate publishing rigs across `vibes-repo`, `neat-js`, and `hexagonoids` duplicated
versioning scripts and drifted on `0.x` breaking-change handling. `@heygrady/publish` computes
bumps directly from path-based conventional commits (handling `0.x` breaking -> `minor` and
transitive `workspace:` cascades), supports optional `.changeset/*.md` overrides for `1.0.0` or
custom release notes, verifies packed tarballs (`vibes-publish verify`), publishes in topological
order to GitHub Packages, tags, and creates GitHub Releases in a single `release.yml` run on merge
to `main`.

## What it costs

Merging a PR with bumping conventional commits publishes immediately. If a change should wait,
keep it on a branch or commit as `chore`/`refactor`/`docs`/`test` until ready to ship.
