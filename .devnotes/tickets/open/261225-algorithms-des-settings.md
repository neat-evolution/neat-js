---
title: Remove settings of DES-HyperNEAT that make no difference
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Several settings of DES-HyperNEAT changed neither the score nor the time in our runs
([docs/settings.md](../../../docs/settings.md#des-hyperneat)). Each one is code to maintain, and a question
for whoever reads the settings.

- `mutateAllComponents`: all CPPNs or about three of each gave the same scores.
- `enableIdentityMapping`: no clear difference. It comes with the function that inserts the copying nodes.
- `mutateNodeDepthProbability`, `maxHiddenSubstrateDepth`, `maxInputSubstrateDepth`,
  `maxOutputSubstrateDepth` and `staticSubstrateDepth`: without any inner layers the scores were the same.
  But inner layers are the "deep" part of the method, so the hidden ones should stay.

The runs were short: 4,000 networks, on XOR, the ring, a puzzle and tic-tac-toe.

## Done when

- [ ] The owner has decided which of them stay for the sake of the method.
- [ ] The others are gone, with a change file that says so.

## Log

- 2026-12-25: filed after the study of ES-HyperNEAT and DES-HyperNEAT.
