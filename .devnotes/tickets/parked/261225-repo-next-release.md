---
title: Release the packages
status: parked
track: repo
created: 2026-12-25
updated: 2026-12-25
---

All 21 public packages have a change file waiting in `change/`. Seven of them have never been
published. The release contains breaking changes, so apps have to move to it.

Reopen: when [261225-session-simple-session](../open/261225-session-simple-session.md) is closed.
That work changes the interface again, and apps should only have to move once.

## Done when

- [ ] The `Release` workflow has run from `main` and the new versions are in the registry.
- [ ] A new project can install `evolution-session` from the registry and run it.

## Log

- 2026-12-25: filed as parked. A practice release against a local registry passed on 2026-12-24, with
  a minor bump for each of the 21 packages.
