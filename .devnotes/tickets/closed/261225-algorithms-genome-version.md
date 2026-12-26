---
title: Mark the version of saved genomes
status: closed
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Session checkpoints have a version number, but a champion that an app stores by itself, and exported
genomes and populations, do not. The Gaussian
change (`docs/decisions/0002-gaussian-formula.md`) shows why it matters: an older genome still loads,
gives different output, and nothing warns you.

## Done when

- [x] An exported genome and an exported population each say which version wrote them.
- [x] Loading one from an unsupported version fails with a clear message.
- [x] It is decided what happens to files saved before versions existed, and the README says so.

## Log

- 2026-12-25: filed from the old board.
- 2026-12-25: the new session has champions, which apps may store without the checkpoint. Added them.
- 2026-12-25: a champion of `evolution-session` 0.2.0 loads in 0.3.0 and plays differently, because
  NEAT reads its inputs as they are now. Champions of 0.3.0 play the same.
- 2026-12-25: done. The exported genome is `SavedGenome`, and the exported population is the
  checkpoint. Files without a version are refused
  ([0012](../../../docs/decisions/0012-versions-of-saved-genomes.md)). Completed.
