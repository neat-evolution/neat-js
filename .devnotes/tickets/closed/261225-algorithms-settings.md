---
title: Make the settings clear, and the defaults good
status: closed
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

There are about 75 settings in six groups. It is not clear what each one does, and nobody tested
whether the defaults are good. They were copied from the Rust project that this library started from.

## Done when

- [x] A page in the docs says what every setting does, its default and a sensible range.
- [x] The defaults are compared with the original papers and with well-known libraries.
- [x] Seeded runs show which settings change results. A default that was wrong is changed.
- [x] Settings that do nothing, or that nobody should touch, are gone.
- [x] A short guide says which three to five settings to try first.

## Log

- 2026-12-25: filed and started.
- 2026-12-25: completed. The defaults were wrong, and four things held every network back.
  [Settings](../../../docs/settings.md) lists every setting and says which five to try first, and
  [0010](../../../docs/decisions/0010-tested-defaults.md) has the numbers. Not tested: the search
  settings of ES-HyperNEAT and DES-HyperNEAT, which wait for
  [261225-algorithms-geometry-task](../open/261225-algorithms-geometry-task.md).
