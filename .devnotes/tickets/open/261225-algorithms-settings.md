---
title: Make the settings clear, and the defaults good
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

There are about 75 settings in six groups. It is not clear what each one does, and nobody tested
whether the defaults are good. They were copied from the Rust project that this library started from.

## Done when

- [ ] A page in the docs says what every setting does, its default and a sensible range.
- [ ] The defaults are compared with the original papers and with well-known libraries.
- [ ] Seeded runs show which settings change results. A default that was wrong is changed.
- [ ] Settings that do nothing, or that nobody should touch, are gone.
- [ ] A short guide says which three to five settings to try first.

## Log

- 2026-12-25: filed and started.
