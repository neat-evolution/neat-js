---
title: Show what the indirect algorithms are for
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

The maintained demos are Iris and CartPole, with four inputs each. Neither has the spatial layout that
HyperNEAT and its variants are meant to use, so the demos cannot show whether they are worth their
cost. Add a small task with real geometry and compare against NEAT at equal computing time.

## Done when

- [x] A demo has a task where the positions of the inputs matter.
- [x] It compares NEAT with HyperNEAT, ES-HyperNEAT and DES-HyperNEAT at equal computing time, over
      enough seeds to tell a real difference from luck.
- [ ] The demo README says what was found, with the number of runs.

## Log

- 2026-12-25: filed from the old board.
- 2026-12-25: the study of the settings gives a start. HyperNEAT and ES-HyperNEAT did worse than NEAT
  on XOR and Iris, and HyperNEAT learned nothing in a small game with 42 inputs whose places it was not
  told. The options that steer the search of ES-HyperNEAT and DES-HyperNEAT were not tested at all, so
  test them on this task.
- 2026-12-25: `compare-settings` in `demo` tells the three HyperNEATs the places of the ring and of the
  falling rocks, and has a ring with 192 sensors. HyperNEAT was compared with NEAT there, at equal computing
  time. ES-HyperNEAT and DES-HyperNEAT follow in
  [261225-algorithms-own-defaults](../closed/261225-algorithms-own-defaults.md).
- 2026-12-25: all three HyperNEATs were compared with NEAT on both rings and the rocks, over 24 seeds
  ([0010](../../../docs/decisions/0010-tested-defaults.md#es-hyperneat-and-des-hyperneat)). The demo README has
  the command. DES-HyperNEAT shows the method best: it is ahead of NEAT on both rings.
