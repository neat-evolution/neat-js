# 0002: Gaussian formula

- Status: decided
- Date: 2026-07-16

**Decision:** `Gaussian` and `OffsetGaussian` use the formulas from the Rust program this library was
translated from. The translation had squared `x` but not the 2.5.

| Activation | Before | Now |
| --- | --- | --- |
| `Gaussian` | `exp(-2.5 * x²)` | `exp(-(2.5 * x)²)`, which is `exp(-6.25 * x²)` |
| `OffsetGaussian` | `2 * exp(-2.5 * x²) - 1` | `2 * exp(-6.25 * x²) - 1` |

The new curve is narrower. At `x = 0.5`, `Gaussian` was 0.54 and is now 0.21.

## What this means for saved genomes

A genome saved before the change still names the same activation, so nothing warns you, but its output
is different if it uses either one.

- CPPN, HyperNEAT and ES-HyperNEAT genomes can use both. They are in the default set that evolution
  picks from.
- DES-HyperNEAT is very likely to be affected. Its identity mapping, on by default, sets a CPPN
  output to `Gaussian`.
- A NEAT genome is affected only if it was configured to use one of them.

In the HyperNEAT family a small change in CPPN output can add or remove connections, so the
difference in behaviour can be large.

## What to do

Evolve again if you can. Do not compare fitness from before and after the change.

To keep an old genome, multiply the bias and every incoming link weight of each affected node by
`sqrt(0.4)`, about 0.632. This cancels the change, since `6.25 * 0.4 = 2.5`. It follows from
the formula, but no converter exists and it has not been tried on a saved genome.

There is no option for the old formula. Two curves under one name would make every saved genome
ambiguous.
