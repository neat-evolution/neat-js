---
title: Release the packages
status: open
track: repo
created: 2026-12-25
updated: 2026-12-25
---

All 21 public packages have a change file waiting in `change/`. Seven of them have never been
published. The release contains breaking changes, so apps have to move to it.

It waited for [261225-session-simple-session](../closed/261225-session-simple-session.md), so that apps
only have to move once.

## Done when

- [ ] The `Release` workflow has run from `main` and the new versions are in the registry.
- [ ] A new project can install `evolution-session` from the registry and run it.

## Log

- 2026-12-25: filed as parked. A practice release against a local registry passed on 2026-12-24, with
  a minor bump for each of the 21 packages.
- 2026-12-25: reopened, because the simple session is done.
