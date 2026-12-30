---
title: The change file script marks breaking changes as major
status: open
track: repo
created: 2026-12-25
updated: 2026-12-25
---

Every package is still 0.x, and a breaking change is meant to be a `minor` bump with a comment that
starts with `BREAKING:` (`.claude/skills/neat-publish/references/beachball.md`). The script
`generate-change-files.js` writes `major` for a commit marked with `!`, which would release that
package as 1.0.0.

## Done when

- [ ] For a 0.x package, a commit marked with `!` gives a `minor` change file that starts with
      `BREAKING:`.

## Log

- 2026-12-25: filed after comparing the script with its own guide.
