---
title: Remove two unused methods from `CoreLink`
status: closed
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Nothing in this repository calls `CoreLink._resetData` or `CoreLink.release`. They are left over from
an idea to reuse link objects. Both are public in a published package, so removing them needs a
change file.

## Done when

- [x] Both methods are gone, with a change file for `core`.

## Log

- 2026-12-25: filed from the old board. No caller found in `packages/`.
- 2026-12-25: closed. Nothing in the main app calls them either.
