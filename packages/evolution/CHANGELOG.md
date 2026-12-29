# Change Log - @neat-evolution/evolution

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.12.0

Tue, 29 Dec 2026 08:43:49 GMT

### Minor changes

- Add composable Phased Search, Novelty Search, and Hall of Fame evolution policies. (github@heygrady.net)
- Bump @neat-evolution/core to v0.10.0
- Bump @neat-evolution/evaluator to v0.7.5

## 0.11.0

Mon, 28 Dec 2026 01:25:01 GMT

### Minor changes

- Restore balanced multi-species defaults (populationSize 120, speciesTarget 6, dropoffAge 30, interspeciesReproductionProbability 0.05) validated across short and long horizons. (github@heygrady.net)
- Bump @neat-evolution/core to v0.9.0
- Bump @neat-evolution/evaluator to v0.7.4

## 0.10.3

Sun, 27 Dec 2026 17:54:52 GMT

### Patches

- Bump @neat-evolution/core to v0.8.0
- Bump @neat-evolution/evaluator to v0.7.3

## 0.10.2

Sun, 27 Dec 2026 10:28:28 GMT

### Patches

- Bump @neat-evolution/evaluator to v0.7.2

## 0.10.1

Sun, 27 Dec 2026 05:17:56 GMT

### Patches

- Bump @neat-evolution/evaluator to v0.7.1

## 0.10.0

Sat, 26 Dec 2026 07:10:26 GMT

### Minor changes

- BREAKING: remove `evolve()`, `EvolutionOptions`, `defaultEvolutionOptions`, `createReproducer`, `GenerationRecord` and `RunSummaryRecord`. `EvolutionSession` of `@neat-evolution/evolution-session` runs every evolution. (not-known)
- Bump @neat-evolution/core to v0.7.3
- Bump @neat-evolution/evaluator to v0.7.0

## 0.9.2

Sat, 26 Dec 2026 06:21:31 GMT

### Patches

- `population.toJSON()` no longer shares the state of a species with the living population. (not-known)
- Bump @neat-evolution/core to v0.7.2
- Bump @neat-evolution/evaluator to v0.6.3
- Bump @neat-evolution/utils to v0.7.2

## 0.9.1

Sat, 26 Dec 2026 00:09:06 GMT

### Patches

- Rewrite the README and describe the package in package.json. (not-known)
- Bump @neat-evolution/core to v0.7.1
- Bump @neat-evolution/evaluator to v0.6.2
- Bump @neat-evolution/logger to v0.2.1
- Bump @neat-evolution/telemetry to v0.2.1
- Bump @neat-evolution/utils to v0.7.1

## 0.9.0

Fri, 25 Dec 2026 22:29:18 GMT

### Minor changes

- BREAKING: remove `youngAgeLimit`, `youngSpeciesFitnessMultiplier`, `stagnantSpeciesFitnessMultiplier`, `mutateOffspring` and `interspeciesTournamentSize`. `tournamentSize` counts for every parent. (not-known)
- BREAKING: remove `speciationThreshold` and `speciationThresholdMoveAmount`. The limit moves by itself, and `population.speciationThreshold` has it. Scores of zero and below work. (not-known)
- BREAKING: `elites` replaces `elitesFromOffspring`, `globalElites` and `guaranteedElites`: how many of its best networks each species copies. The best network of all always stays, unless this is 0. (not-known)
- BREAKING: `evolve()` takes only what you change. `iterations` is `generations`, `patience` replaces the three `earlyStop` options, and `logInterval: 0` prints nothing. Remove `initialMutations`, `logTimeIntervalMs`, `afterEvaluateInterval`, `handleNewBest`, `afterEvolve`, `afterEvolveInterval` and `quiet`. Add `Population.start()`, which makes the first networks ready. (not-known)
- BREAKING: `speciesTarget` is 1 by default. It was 8. (not-known)
- Bump @neat-evolution/core to v0.7.0
- Bump @neat-evolution/evaluator to v0.6.1

## 0.8.0

Fri, 25 Dec 2026 17:14:36 GMT

### Minor changes

- BREAKING: `EvolutionOptions` no longer has `threadCount`, `iterationOffset`, `onIterationStart` and `onIterationComplete`. `ErasedAlgorithmDefinition` and `Population.evaluatorReady` are gone. Add `breed` and `copyElites`. (github@heygrady.net)
- BREAKING: evolution and reproduction pass one seeded RNG through every step, and reproducers return their organisms in a fixed order. Fitness is applied only from a complete evaluation. Add `PopulationCreator`, run records and structured logging. (github@heygrady.net)
- BREAKING: remove the type `AnyOrganism`, which was the same as `Organism`. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
- Bump @neat-evolution/core to v0.6.0
- Bump @neat-evolution/evaluator to v0.6.0
- Bump @neat-evolution/logger to v0.2.0
- Bump @neat-evolution/telemetry to v0.2.0
- Bump @neat-evolution/utils to v0.7.0

### Patches

- Use quick-lru 8. (github@heygrady.net)

## 0.7.0

Tue, 10 Mar 2026 23:01:45 GMT

### Minor changes

- add ErasedAlgorithmDefinition and improve generic constraints; adopt AlgorithmContext-based generics; adopt AlgorithmContext-based generics (github@heygrady.net)

## 0.5.4

Thu, 26 Feb 2026 22:05:36 GMT

### Patches

- apply Biome formatting (github@heygrady.net)

## 0.5.2

Tue, 02 Dec 2025 18:45:22 GMT

### Patches

- chore: update quick-lru to ^7.3.0 (github@heygrady.net)

## 0.5.0

Fri, 28 Nov 2025 20:11:15 GMT

### Minor changes

- Add populationFactoryOptions and abort signal support (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.3
- Bump @neat-evolution/evaluator to v0.5.0
- Bump @neat-evolution/utils to v0.2.5

### Patches

- Fix type mismatch between QuickLRU and Map (github@heygrady.net)

## 0.3.2

Mon, 18 Dec 2023 17:46:28 GMT

### Patches

- feat: remove innovation log, use hash key for node and link ids (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.0
- Bump @neat-evolution/evaluator to v0.3.2
- Bump @neat-evolution/utils to v0.2.2

## 0.3.1

Wed, 29 Nov 2023 17:31:33 GMT

### Patches

- fix: format (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.1
- Bump @neat-evolution/evaluator to v0.3.1
- Bump @neat-evolution/utils to v0.2.1

## 0.3.0

Thu, 16 Nov 2023 03:32:05 GMT

### Minor changes

- fix(evolution): remove reproducer options (github@heygrady.net)
- Bump @neat-evolution/evaluator to v0.3.0

## 0.2.0

Thu, 09 Nov 2023 08:12:03 GMT

### Minor changes

- feat: evolution (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.0
- Bump @neat-evolution/evaluator to v0.2.0
- Bump @neat-evolution/executor to v0.2.0
- Bump @neat-evolution/utils to v0.2.0
