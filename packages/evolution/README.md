# @neat-evolution/evolution

Manages populations, speciation, reproduction, and the single-thread evolution loop.

Use [`@neat-evolution/evolution-session`](../evolution-session/README.md) in an app; it adds
workers, stopping, and checkpoints. Install this package only when you are writing the plain
single-thread loop yourself or working on population, speciation, or reproduction internals.

## Install

```sh
npm install @neat-evolution/evolution @neat-evolution/evaluator @neat-evolution/neat @neat-evolution/utils
```

Configure the GitHub Packages registry and token first; see [Install](../../README.md#install).

## Quick start

Each algorithm exports a plain-loop helper (`neat()`, `cppn()`, `hyperneat()`, `eshyperneat()`,
`deshyperneat()`) that builds a `Population` and passes it to `evolve()`. Pass an environment like
the 2-input XOR `createEnvironment()` in the [root README](../../README.md#quick-start):

```ts
// main.ts
import { LocalEvaluator } from '@neat-evolution/evaluator'
import { createReproducer, defaultPopulationOptions } from '@neat-evolution/evolution'
import { defaultNEATGenomeOptions, neat, NEATAlgorithm } from '@neat-evolution/neat'
import { createRNG } from '@neat-evolution/utils'

import { createEnvironment } from './environment.ts'

const best = await neat(
  createReproducer,
  new LocalEvaluator(NEATAlgorithm, createEnvironment()),
  { generations: 20, rng: createRNG('my seed') },
  {}, // default mutation config
  { ...defaultPopulationOptions, populationSize: 50 },
  defaultNEATGenomeOptions
)
console.log(best?.fitness)
```

`generations` sets the limit (`secondsLimit` and `patience` are also supported; `0` means no limit).
`logInterval` controls progress output through logger channel `neat:evolution:tui`.

## What to know

- **Signature:** `evolve(population, options?: Partial<EvolutionOptions<P>>)` returns the best
  `Organism` of the whole run (`Promise<Organism | undefined>`).
- **Plain loop helpers differ on return value:** `neat()` and `cppn()` return the best organism of
  the **whole run**, while `hyperneat()`, `eshyperneat()`, and `deshyperneat()` return the best
  organism of the **last generation**. `deshyperneat()` also takes two config arguments:
  `neatConfigOptions` (topology) and `cppnConfigOptions` (CPPNs).
- **Seeds differ between runners:** with an `rng`, runs repeat (unless `secondsLimit` cuts them
  short), and without one they are random. However, the same seed gives different networks in
  `evolve()` and in `EvolutionSession` because they derive random numbers under different labels.
- **Species** are groups of similar genomes that have children with each other, so that a network
  with a new node competes with its own kind until its weights fit. That is the idea of NEAT. Here
  the default is a single species, because it did better in our runs
  ([decision 0010](../../docs/decisions/0010-tested-defaults.md)). `speciesTarget` sets how many.
- **Transactional evaluation:** fitness values must be finite. Unknown, duplicate, or missing
  results throw and reject the entire generation so no score is half-applied.
- **Worker-safe mutation:** selection and crossover run in one place (`breed()`), while only
  mutation may move to workers. Each child receives its own seed so worker completion order never
  affects the result.
- **Options:** see [Settings](../../docs/settings.md) for population and species defaults and which
  ones to tune first.

## License

MIT. See [LICENSE](../../LICENSE).
