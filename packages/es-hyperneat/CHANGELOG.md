# Change Log - @neat-evolution/es-hyperneat

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.11.0

Tue, 29 Dec 2026 08:43:49 GMT

### Minor changes

- Add opt-in Link Expression Output (LEO) gating candidate substrate links via CPPN output 4. (github@heygrady.net)
- Bump @neat-evolution/core to v0.10.0
- Bump @neat-evolution/cppn to v0.11.0
- Bump @neat-evolution/evaluator to v0.7.5
- Bump @neat-evolution/evolution to v0.12.0
- Bump @neat-evolution/executor to v0.7.0
- Bump @neat-evolution/hyperneat to v0.13.0
- Bump @neat-evolution/neat to v0.10.0

## 0.10.4

Mon, 28 Dec 2026 01:25:01 GMT

### Patches

- Bump @neat-evolution/core to v0.9.0
- Bump @neat-evolution/cppn to v0.10.3
- Bump @neat-evolution/evaluator to v0.7.4
- Bump @neat-evolution/evolution to v0.11.0
- Bump @neat-evolution/executor to v0.6.2
- Bump @neat-evolution/hyperneat to v0.12.2
- Bump @neat-evolution/neat to v0.9.4

## 0.10.3

Sun, 27 Dec 2026 17:54:52 GMT

### Patches

- Bump @neat-evolution/core to v0.8.0
- Bump @neat-evolution/cppn to v0.10.2
- Bump @neat-evolution/evaluator to v0.7.3
- Bump @neat-evolution/evolution to v0.10.3
- Bump @neat-evolution/executor to v0.6.1
- Bump @neat-evolution/hyperneat to v0.12.1
- Bump @neat-evolution/neat to v0.9.3

## 0.10.2

Sun, 27 Dec 2026 10:28:28 GMT

### Patches

- Document why spatial substrates matter and how to configure inputConfig/outputConfig. (not-known)
- Bump @neat-evolution/cppn to v0.10.1
- Bump @neat-evolution/evaluator to v0.7.2
- Bump @neat-evolution/evolution to v0.10.2
- Bump @neat-evolution/hyperneat to v0.12.0
- Bump @neat-evolution/neat to v0.9.2

## 0.10.1

Sun, 27 Dec 2026 05:17:56 GMT

### Patches

- Keeps the 21 functions of its CPPN, now that a plain CPPN has 8. Its runs are the same as before. (not-known)
- Bump @neat-evolution/cppn to v0.10.0
- Bump @neat-evolution/evaluator to v0.7.1
- Bump @neat-evolution/evolution to v0.10.1
- Bump @neat-evolution/executor to v0.6.0
- Bump @neat-evolution/hyperneat to v0.11.0
- Bump @neat-evolution/neat to v0.9.1

## 0.10.0

Sat, 26 Dec 2026 07:10:26 GMT

### Minor changes

- BREAKING: ES-HyperNEAT learns much better on XOR and on tasks where the inputs have a place. The CPPN also reads the length of a link, and has four outputs: weights to hidden points, weights to the outputs, weights straight from the inputs to the outputs, and biases. Painted weights are limited, so the thresholds of the search mean the same in every network, and links between known points are painted without a search. So a genome saved by an earlier version does not fit: train it again. The same seed gives another run than before. New defaults: varianceThreshold, divisionThreshold and bandThreshold are 0.03, initialSearchDepth and maxSearchDepth are 3, and iterationLevel is 1. Remove your own values for them, because they were made for weights without a limit. exploreSubstrate and ConnectionSearch take the number of the CPPN output, and exploreSubstrate takes a list of known points instead of a flag. paintLinks, limitWeight, CPPNOutput, cppnInitConfig and MAX_WEIGHT are new. (not-known)
- BREAKING: remove `eshyperneat()`. `EvolutionSession` of `@neat-evolution/evolution-session` runs every evolution. (not-known)
- Bump @neat-evolution/core to v0.7.3
- Bump @neat-evolution/cppn to v0.9.0
- Bump @neat-evolution/evaluator to v0.7.0
- Bump @neat-evolution/evolution to v0.10.0
- Bump @neat-evolution/executor to v0.5.1
- Bump @neat-evolution/hyperneat to v0.10.0
- Bump @neat-evolution/neat to v0.9.0

### Patches

- An input and an output, or two of either, cannot have the same place. Before, they silently became one node. (not-known)

## 0.9.1

Sat, 26 Dec 2026 06:21:31 GMT

### Patches

- Bump @neat-evolution/core to v0.7.2
- Bump @neat-evolution/cppn to v0.8.2
- Bump @neat-evolution/evaluator to v0.6.3
- Bump @neat-evolution/evolution to v0.9.2
- Bump @neat-evolution/executor to v0.5.0
- Bump @neat-evolution/hyperneat to v0.9.0
- Bump @neat-evolution/neat to v0.8.2
- Bump @neat-evolution/utils to v0.7.2

## 0.9.0

Sat, 26 Dec 2026 00:09:06 GMT

### Minor changes

- BREAKING: the class `ConnectionSearch` replaces `findConnectionsPoints`, and `exploreSubstrate` takes the phenotype of the CPPN instead of an executor. `QuadPoint`, `WeightFn` and `reportCacheStats` are gone. Building a network takes about a third of the time, with the same result. (not-known)
- An output in the middle of a cell of the search grid no longer ends a run with "cannot add existing connection". Building a network is faster, with the same result. Add `LinkCollector`. (not-known)
- Bump @neat-evolution/core to v0.7.1
- Bump @neat-evolution/cppn to v0.8.1
- Bump @neat-evolution/evaluator to v0.6.2
- Bump @neat-evolution/evolution to v0.9.1
- Bump @neat-evolution/executor to v0.4.2
- Bump @neat-evolution/hyperneat to v0.8.1
- Bump @neat-evolution/neat to v0.8.1
- Bump @neat-evolution/utils to v0.7.1

### Patches

- Rewrite the README and describe the package in package.json. (not-known)

## 0.8.0

Fri, 25 Dec 2026 22:29:18 GMT

### Minor changes

- BREAKING: networks read their inputs unchanged, and hidden nodes use tanh by default. A network that was saved by an older version gives other answers now and has to be trained again. (not-known)
- BREAKING: `initialResolution` is `initialSearchDepth` and `maxResolution` is `maxSearchDepth`. Remove `resolution`, `maxVariance`, `relativeVariance`, `medianVariance`, `onlyLeafVariance` and `createESHyperNEATSearchProfile`. Add `SearchOptions`. (not-known)
- BREAKING: a task with one output is an error until `outputActivation` is set, for example to `Sigmoid`. The default is a softmax, and over one output that is always 1, so nothing was learned before. (not-known)
- Bump @neat-evolution/core to v0.7.0
- Bump @neat-evolution/cppn to v0.8.0
- Bump @neat-evolution/evaluator to v0.6.1
- Bump @neat-evolution/evolution to v0.9.0
- Bump @neat-evolution/executor to v0.4.1
- Bump @neat-evolution/hyperneat to v0.8.0
- Bump @neat-evolution/neat to v0.8.0

### Patches

- Creating a population no longer writes the size of the task into the given options. (not-known)

## 0.7.0

Fri, 25 Dec 2026 17:14:36 GMT

### Minor changes

- BREAKING: genome operations take an RNG. Large connection searches reuse earlier CPPN results. Add `createESHyperNEATSearchProfile`, `reportCacheStats` and `PopulationCreator`. (github@heygrady.net)
- BREAKING: `ESHyperNEATAlgorithm` no longer has `moduleSpecifier` and `usesCPPNActivations`. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
- Bump @neat-evolution/core to v0.6.0
- Bump @neat-evolution/cppn to v0.7.0
- Bump @neat-evolution/evaluator to v0.6.0
- Bump @neat-evolution/evolution to v0.8.0
- Bump @neat-evolution/executor to v0.4.0
- Bump @neat-evolution/hyperneat to v0.7.0
- Bump @neat-evolution/neat to v0.7.0
- Bump @neat-evolution/utils to v0.7.0

## 0.6.8

Tue, 10 Mar 2026 23:01:45 GMT

### Patches

- adopt refined AlgorithmContext-based generics; adopt AlgorithmContext-based generics (github@heygrady.net)

## 0.6.6

Fri, 27 Feb 2026 09:07:42 GMT

### Patches

- optimize QuadPoint with object pooling and refactor findConnections for performance (github@heygrady.net)

## 0.6.4

Thu, 26 Feb 2026 22:05:36 GMT

### Patches

- apply Biome formatting and update test fixtures (github@heygrady.net)

## 0.6.2

Tue, 02 Dec 2025 18:45:22 GMT

### Patches

- fix: improve explore substrate correctness, performance improvements (github@heygrady.net)

## 0.6.0

Fri, 28 Nov 2025 20:11:15 GMT

### Minor changes

- Pass populationFactoryOptions through algorithm packages (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.3
- Bump @neat-evolution/cppn to v0.6.0
- Bump @neat-evolution/evaluator to v0.5.0
- Bump @neat-evolution/evolution to v0.5.0
- Bump @neat-evolution/executor to v0.3.5
- Bump @neat-evolution/hyperneat to v0.6.0
- Bump @neat-evolution/neat to v0.6.0
- Bump @neat-evolution/dataset-environment to v0.5.0
- Bump @neat-evolution/utils to v0.2.5

## 0.4.1

Mon, 18 Dec 2023 17:46:28 GMT

### Patches

- feat: remove innovation log, use hash key for node and link ids (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.0
- Bump @neat-evolution/cppn to v0.4.1
- Bump @neat-evolution/evaluator to v0.3.2
- Bump @neat-evolution/evolution to v0.3.2
- Bump @neat-evolution/executor to v0.3.2
- Bump @neat-evolution/hyperneat to v0.4.1
- Bump @neat-evolution/neat to v0.4.1
- Bump @neat-evolution/dataset-environment to v0.3.2
- Bump @neat-evolution/utils to v0.2.2

## 0.4.0

Wed, 29 Nov 2023 17:31:33 GMT

### Minor changes

- feat(es-hyperneat): create population (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.1
- Bump @neat-evolution/cppn to v0.4.0
- Bump @neat-evolution/evaluator to v0.3.1
- Bump @neat-evolution/evolution to v0.3.1
- Bump @neat-evolution/executor to v0.3.1
- Bump @neat-evolution/hyperneat to v0.4.0
- Bump @neat-evolution/neat to v0.4.0
- Bump @neat-evolution/dataset-environment to v0.3.1
- Bump @neat-evolution/utils to v0.2.1

## 0.3.0

Thu, 16 Nov 2023 03:32:05 GMT

### Minor changes

- Bump @neat-evolution/cppn to v0.3.0
- Bump @neat-evolution/evaluator to v0.3.0
- Bump @neat-evolution/evolution to v0.3.0
- Bump @neat-evolution/executor to v0.3.0
- Bump @neat-evolution/hyperneat to v0.3.0
- Bump @neat-evolution/neat to v0.3.0
- Bump @neat-evolution/dataset-environment to v0.3.0

### Patches

- fix(es-hyperneat): remove reproducer options (github@heygrady.net)

## 0.2.0

Thu, 09 Nov 2023 08:12:03 GMT

### Minor changes

- feat: es-hyperneat algorithm (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.0
- Bump @neat-evolution/cppn to v0.2.0
- Bump @neat-evolution/evaluator to v0.2.0
- Bump @neat-evolution/evolution to v0.2.0
- Bump @neat-evolution/executor to v0.2.0
- Bump @neat-evolution/hyperneat to v0.2.0
- Bump @neat-evolution/neat to v0.2.0
- Bump @neat-evolution/dataset-environment to v0.2.0
- Bump @neat-evolution/utils to v0.2.0
