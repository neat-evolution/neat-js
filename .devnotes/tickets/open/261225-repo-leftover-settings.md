---
title: Remove a secret that nothing uses
status: open
track: repo
created: 2026-12-25
updated: 2026-12-25
---

The repository has a secret `BEACHBALL_GH_TOKEN` that nothing reads. Publishing uses `GITHUB_TOKEN`.
Only the owner can remove it: `gh secret delete BEACHBALL_GH_TOKEN`.

## Done when

- [x] The secret is gone from `release.yml`.
- [ ] The secret is gone from the repository settings.

## Log

- 2026-12-25: filed.
- 2026-12-25: removed the root scripts that ran nothing in this repository, and the secret from
  `release.yml`.
