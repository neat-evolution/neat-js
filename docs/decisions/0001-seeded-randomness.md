# 0001: Seeded randomness

- Status: decided
- Date: 2026-03-20

**Decision:** code that needs randomness receives an `RNG` from its caller. The same seed, settings
and version should give the same run, with or without workers.

```ts
import { createRNG } from '@neat-evolution/utils'

const rng = createRNG('experiment-1')
const child = rng.derive('generation:0')
```

## How it works

- `derive(label)` makes a child generator from the parent's seed and the label. It does not use up a
  draw from the parent, and earlier draws from the parent do not change the child.
- `evolve()` derives one generator per generation, then separate ones for reproduction and
  evaluation. Each organism gets its own from there.
- Parent selection and crossover stay on the main thread. Each child is sent to a worker with its
  own mutation seed, so it does not matter which worker finishes first.
- A resumed session keeps counting generations from where it stopped, so it derives the same
  generators as an uninterrupted run.

## Evidence

- `evolution-session/test/EvolutionSession.test.ts` checks that a run gives identical populations without
  workers, with one worker, with three, and after it was saved and continued, for all five
  algorithms.
- `evolution-session/test/full-runs.test.ts` compares two short runs of each algorithm with stored
  results, with and without workers. So a change that gives other networks for the same seed does not go
  unnoticed. The comment in the file says what to do then.
- A comparison of 82 full runs (30 generations, population 40, all five algorithms, local and worker
  paths) was repeated five times with identical results. For DES-HyperNEAT, two lists in its shared
  state had to be sorted first, because their order depends on which worker answers first. This
  comparison was done by hand.

## What can still make runs differ

- No seed: `createRNG()` picks a random one.
- A time limit. `secondsLimit` stops on the clock, so the number of generations can vary.
- A custom schedule that omits seeds. In `evaluateIndependent` and `evaluateGroup` the task then
  gets a random generator. In `evaluateIndependentBatch` it gets a fixed one, which repeats
  every generation. Pass a seed derived from `context.rng` in all three.
- A task that calls `Math.random()` and ignores the generator in its context.
- Another type of processor. `Math.exp`, `Math.tanh` and others may round the last digit differently, so
  scores differ by about 1 in 10^16 between Intel and Apple silicon. In ten short runs the networks were
  still the same. In a long run, two scores that are nearly equal can swap places, and from there on the
  runs differ.
- The version. The generator changed from mulberry32 to xoroshiro128plus, so older seeds give
  different runs.

## Limits

- `toSeed()` returns the seed a generator started from, not its current position. To resume in the
  middle of a sequence, derive a labelled child instead.
- Seeds are reduced to 32 bits, so two different labels can, rarely, give the same generator.
- There is no global generator. Code that needs one creates it with `createRNG()` and passes it on.
