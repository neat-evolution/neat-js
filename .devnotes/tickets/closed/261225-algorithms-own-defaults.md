---
title: Find the best defaults for each algorithm
status: closed
track: algorithms
created: 2026-12-25
updated: 2026-12-26
---

The defaults were tuned on NEAT ([0010](../../../docs/decisions/0010-tested-defaults.md)) and the other
four algorithms took them over. No task of that study told the inputs and outputs where they are, which
is what HyperNEAT and its variants are made for. So nobody knows whether other defaults suit them better.

- Order: HyperNEAT, then DES-HyperNEAT and ES-HyperNEAT, then CPPN.
- The owner keeps all five algorithms in the demos, slow or not. If a setting makes the time explode,
  tune it. A setting that only makes networks smaller is not a reason to change a default: the network
  has to be as good for the same computing time.
- With the new defaults, four generations of DES-HyperNEAT in a tic-tac-toe game take about 66 s instead
  of 9 s, and play much better. The first generation is already the slowest.

## Done when

- [x] HyperNEAT, ES-HyperNEAT, DES-HyperNEAT and CPPN were each tuned on tasks where places matter, and
      the best settings were confirmed on 24 seeds that no earlier comparison had used.
- [x] Each is compared with NEAT for the same number of networks and for the same computing time.
- [x] For ES-HyperNEAT and DES-HyperNEAT there are seconds for each of 50 generations.
- [x] Defaults that clearly win are in the package of their algorithm, and
      [docs/settings.md](../../../docs/settings.md) and decision 0010 say so.

## Log

- 2026-12-25: filed and started with HyperNEAT.
- 2026-12-25: HyperNEAT is done. Not its settings but its shape held it back
  ([0010](../../../docs/decisions/0010-tested-defaults.md#hyperneat)). It beats NEAT on the three tasks with
  one rule for the whole field, also for the same computing time, and stays behind where a few links decide.
  Next is DES-HyperNEAT. See whether the length of a link and the own weight outputs help there too.
- 2026-12-25: DES-HyperNEAT and ES-HyperNEAT are done
  ([0010](../../../docs/decisions/0010-tested-defaults.md#es-hyperneat-and-des-hyperneat)). Again the shape was
  the cause, and weights without a limit took most of the time of DES-HyperNEAT. A generation of it in
  tic-tac-toe went from 1 to 2 seconds down to 0.1. A simpler search, without the two parts that the paper is
  known for, was no better, so they stay. Next is CPPN.
- 2026-12-26: CPPN is done ([0010](../../../docs/decisions/0010-tested-defaults.md#cppn)). Its shape was fine, but
  with the settings of NEAT it hardly had any hidden nodes. It has 8 functions instead of 21 now, and adds nodes
  three times as often. It beats NEAT clearly on pictures that mirror or repeat, in the same computing time. All
  four are done, so this is closed.
