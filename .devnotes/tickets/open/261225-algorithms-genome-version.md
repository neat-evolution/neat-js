---
title: Mark the version of saved genomes
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Session checkpoints have a version number, but a champion that an app stores by itself, and exported
genomes and populations, do not. The Gaussian
change (`docs/decisions/0002-gaussian-formula.md`) shows why it matters: an older genome still loads,
gives different output, and nothing warns you.

## Done when

- [ ] An exported genome and an exported population each say which version wrote them.
- [ ] Loading one from an unsupported version fails with a clear message.
- [ ] It is decided what happens to files saved before versions existed, and the README says so.

## Log

- 2026-12-25: filed from the old board.
- 2026-12-25: the new session has champions, which apps may store without the checkpoint. Added them.
