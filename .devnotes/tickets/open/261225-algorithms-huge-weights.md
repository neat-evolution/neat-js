---
title: Substrate weights can grow without a limit
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

HyperNEAT, ES-HyperNEAT and DES-HyperNEAT use what the CPPN returns as the weight of a link, as it is.
The default CPPN activations include `Exp` and `Square`, so a few of them in a row give enormous
weights. In 18 generations of DES-HyperNEAT on CartPole one network had a weight of 1.4e307, and many
others were above 1e20.

Such a network overflows: one signal becomes `Infinity`, another `-Infinity`, and their sum is not a
number. With softmax outputs that ended the whole run with `Activation input 0 must not be NaN`. The
executor now repeats that pass with a limit on every signal, so the run goes on. The weights are still
useless, though, and the search spends time on them.

- The original HyperNEAT scales the CPPN output to a fixed range of weights, such as -3 to 3.
- The Iris demo already leaves `Exp` and `Square` out for this reason (`IRIS_CPPN_ACTIVATIONS`).
- An output that is not softmax silently becomes 0 when it overflows (`createExecutor.ts`).

Any limit changes the results of seeded runs, so decide it on purpose.

## Done when

- [x] It is decided whether weights get a range, and the decision is in `docs/decisions/`.
- [ ] Overflow in a softmax output and in any other output is handled the same way.

## Log

- 2026-12-25: filed after finding the cause of the failed DES-HyperNEAT runs.
- 2026-12-25: no range for HyperNEAT. Three kinds of limits were never better
  ([0010](../../../docs/decisions/0010-tested-defaults.md#hyperneat)). For ES-HyperNEAT and DES-HyperNEAT it is
  open: their search compares weights with fixed thresholds, so large weights also make it find more points.
  [261225-algorithms-own-defaults](../closed/261225-algorithms-own-defaults.md) tests that.
- 2026-12-25: ES-HyperNEAT and DES-HyperNEAT have a limit now: painted weights go through tanh, times three
  ([0010](../../../docs/decisions/0010-tested-defaults.md#es-hyperneat-and-des-hyperneat)). HyperNEAT has none,
  because it made no difference there. What is left is how an output that overflows is handled.
