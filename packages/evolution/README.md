# @neat-evolution/evolution

Manages populations, species, and reproduction.

An app does not install this package. [`evolution-session`](../evolution-session/README.md) makes the
population, runs its generations, and hands out the settings below. Read on when you work on selection,
species, or reproduction.

## One generation

A `Population` holds the organisms in their species. It takes three calls, each with a seeded random
generator:

1. `start(rng)` gives the first genomes their links and mutations. It is needed once.
2. `evaluate(rng)` asks the evaluator for a score for every organism.
3. `evolve(rng)` shares out the places in the next generation, copies the best organisms, breeds the
   rest through a `Reproducer`, and sorts them into species.

`toFactoryOptions()` returns everything a population needs to go on later. A checkpoint of a session is
built on it.

## What to know

- **Species** are groups of similar genomes that have children with each other, so that a network
  with a new node competes with its own kind until its weights fit. That is the idea of NEAT. Here
  the default is a single species, because it did better in our runs
  ([decision 0010](../../docs/decisions/0010-tested-defaults.md)). `speciesTarget` sets how many.
- **Heroes:** with the option `heroes`, each organism has a record of its scores, and the best ones by
  their record are copied into the next generation. `ScoreRecord.ts` tells skill from luck.
- **Transactional evaluation:** fitness values must be finite. Unknown, duplicate, or missing
  results throw and reject the entire generation so no score is half-applied.
- **Worker-safe mutation:** selection and crossover run in one place (`breed()`), while only
  mutation may move to workers. Each child receives its own seed so worker completion order never
  affects the result.
- **Options:** see [Settings](../../docs/settings.md) for population and species defaults and which
  ones to tune first.

## License

MIT. See [LICENSE](../../LICENSE).
