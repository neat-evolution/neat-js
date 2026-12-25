---
title: Remove a root script and a secret that nothing uses
status: open
track: repo
created: 2026-12-25
updated: 2026-12-25
---

- The root `work-session` script runs a file in a folder outside this repository, so it fails for
  anyone else.
- `release.yml` passes the secret `BEACHBALL_GH_TOKEN` to a step that never reads it. Publishing uses
  `GITHUB_TOKEN`.

## Done when

- [ ] The script is gone from `package.json`.
- [ ] The secret is gone from `release.yml` and from the repository settings.

## Log

- 2026-12-25: filed.
