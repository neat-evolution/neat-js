# Change Log - @neat-evolution/cppn

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.11.0

Tue, 29 Dec 2026 08:43:49 GMT

### Minor changes

- Serialize and hydrate recurrent links as 5-tuples, exclude recurrent links from the feedforward DAG during bulkAdd, and emit recurrentLinks in createPhenotype. (github@heygrady.net)
- Bump @neat-evolution/core to v0.10.0
- Bump @neat-evolution/evaluator to v0.7.5
- Bump @neat-evolution/evolution to v0.12.0
- Bump @neat-evolution/neat to v0.10.0
- Bump @neat-evolution/executor to v0.7.0

## 0.10.3

Mon, 28 Dec 2026 01:25:01 GMT

### Patches

- Bump @neat-evolution/core to v0.9.0
- Bump @neat-evolution/evaluator to v0.7.4
- Bump @neat-evolution/evolution to v0.11.0
- Bump @neat-evolution/neat to v0.9.4
- Bump @neat-evolution/executor to v0.6.2

## 0.10.2

Sun, 27 Dec 2026 17:54:52 GMT

### Patches

- Bump @neat-evolution/core to v0.8.0
- Bump @neat-evolution/evaluator to v0.7.3
- Bump @neat-evolution/evolution to v0.10.3
- Bump @neat-evolution/neat to v0.9.3
- Bump @neat-evolution/executor to v0.6.1

## 0.10.1

Sun, 27 Dec 2026 10:28:28 GMT

### Patches

- Bump @neat-evolution/evaluator to v0.7.2
- Bump @neat-evolution/evolution to v0.10.2
- Bump @neat-evolution/neat to v0.9.2

## 0.10.0

Sun, 27 Dec 2026 05:17:56 GMT

### Minor changes

- BREAKING: CPPN has defaults of its own. A node chooses from 8 functions instead of 21, and `addNodeProbability` is 0.1 instead of 0.03. It learns pictures that mirror or repeat much better, and other tasks as well as before. The same seed gives another run than before. For the old behavior, set `hiddenActivations`, `outputActivations` and `config.neat.addNodeProbability` yourself. (not-known)
- Bump @neat-evolution/evaluator to v0.7.1
- Bump @neat-evolution/evolution to v0.10.1
- Bump @neat-evolution/neat to v0.9.1
- Bump @neat-evolution/executor to v0.6.0

## 0.9.0

Sat, 26 Dec 2026 07:10:26 GMT

### Minor changes

- BREAKING: remove `cppn()`. `EvolutionSession` of `@neat-evolution/evolution-session` runs every evolution. (not-known)
- Bump @neat-evolution/core to v0.7.3
- Bump @neat-evolution/evaluator to v0.7.0
- Bump @neat-evolution/evolution to v0.10.0
- Bump @neat-evolution/neat to v0.9.0
- Bump @neat-evolution/executor to v0.5.1

## 0.8.2

Sat, 26 Dec 2026 06:21:31 GMT

### Patches

- Bump @neat-evolution/core to v0.7.2
- Bump @neat-evolution/evaluator to v0.6.3
- Bump @neat-evolution/evolution to v0.9.2
- Bump @neat-evolution/neat to v0.8.2
- Bump @neat-evolution/utils to v0.7.2
- Bump @neat-evolution/executor to v0.5.0

## 0.8.1

Sat, 26 Dec 2026 00:09:06 GMT

### Patches

- Rewrite the README and describe the package in package.json. (not-known)
- Bump @neat-evolution/core to v0.7.1
- Bump @neat-evolution/evaluator to v0.6.2
- Bump @neat-evolution/evolution to v0.9.1
- Bump @neat-evolution/neat to v0.8.1
- Bump @neat-evolution/utils to v0.7.1
- Bump @neat-evolution/executor to v0.4.2

## 0.8.0

Fri, 25 Dec 2026 22:29:18 GMT

### Minor changes

- BREAKING: remove `mutateHiddenBiasProbability`, `mutateHiddenBiasSize`, `mutateOutputBiasProbability` and `mutateOutputBiasSize`: `mutateBiasProbability` and `mutateBiasSize` in the `neat` settings take their place. Remove `padMissingOutputs`, which had no effect. The outputs start with random activations. (not-known)
- BREAKING: a softmax over one output is an error when a population is created, because that output is always 1. The message names the option, `standaloneOutputActivation`. (not-known)
- Bump @neat-evolution/core to v0.7.0
- Bump @neat-evolution/evaluator to v0.6.1
- Bump @neat-evolution/evolution to v0.9.0
- Bump @neat-evolution/neat to v0.8.0
- Bump @neat-evolution/executor to v0.4.1

## 0.7.0

Fri, 25 Dec 2026 17:14:36 GMT

### Minor changes

- BREAKING: `CPPNAlgorithm` no longer has `moduleSpecifier` and `usesCPPNActivations`. (github@heygrady.net)
- BREAKING: creating, mutating and crossing genomes takes an RNG, so genomes and node activations repeat from a seed. Add `pickActivation`, `defaultHiddenActivations` and `PopulationCreator`. Creating links and nodes is faster. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
- Bump @neat-evolution/core to v0.6.0
- Bump @neat-evolution/evaluator to v0.6.0
- Bump @neat-evolution/evolution to v0.8.0
- Bump @neat-evolution/neat to v0.7.0
- Bump @neat-evolution/utils to v0.7.0
- Bump @neat-evolution/executor to v0.4.0

## 0.6.8

Tue, 10 Mar 2026 23:01:45 GMT

### Patches

- pass createGenome factory to CPPNGenome constructor in benchmark; extract mutateNodeSelection helper and optimize createPhenotype; adopt refined AlgorithmContext-based generics; adopt AlgorithmContext-based generics (github@heygrady.net)

## 0.6.6

Fri, 27 Feb 2026 09:07:42 GMT

### Patches

- optimize CPPNGenome initialization and serialization (github@heygrady.net)

## 0.6.4

Thu, 26 Feb 2026 22:05:36 GMT

### Patches

- apply Biome formatting and update test fixtures (github@heygrady.net)

## 0.6.0

Fri, 28 Nov 2025 20:11:15 GMT

### Minor changes

- Pass populationFactoryOptions through algorithm packages (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.3
- Bump @neat-evolution/evaluator to v0.5.0
- Bump @neat-evolution/evolution to v0.5.0
- Bump @neat-evolution/executor to v0.3.5
- Bump @neat-evolution/neat to v0.6.0
- Bump @neat-evolution/dataset-environment to v0.5.0
- Bump @neat-evolution/utils to v0.2.5

## 0.4.1

Mon, 18 Dec 2023 17:46:28 GMT

### Patches

- feat: remove innovation log, use hash key for node and link ids (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.0
- Bump @neat-evolution/evaluator to v0.3.2
- Bump @neat-evolution/evolution to v0.3.2
- Bump @neat-evolution/executor to v0.3.2
- Bump @neat-evolution/neat to v0.4.1
- Bump @neat-evolution/dataset-environment to v0.3.2
- Bump @neat-evolution/utils to v0.2.2

## 0.4.0

Wed, 29 Nov 2023 17:31:33 GMT

### Minor changes

- feat(cppn): create population (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.1
- Bump @neat-evolution/evaluator to v0.3.1
- Bump @neat-evolution/evolution to v0.3.1
- Bump @neat-evolution/executor to v0.3.1
- Bump @neat-evolution/neat to v0.4.0
- Bump @neat-evolution/dataset-environment to v0.3.1
- Bump @neat-evolution/utils to v0.2.1

## 0.3.0

Thu, 16 Nov 2023 03:32:05 GMT

### Minor changes

- Bump @neat-evolution/evaluator to v0.3.0
- Bump @neat-evolution/evolution to v0.3.0
- Bump @neat-evolution/executor to v0.3.0
- Bump @neat-evolution/neat to v0.3.0
- Bump @neat-evolution/dataset-environment to v0.3.0

### Patches

- fix(cppn): remove reproducer options (github@heygrady.net)

## 0.2.0

Thu, 09 Nov 2023 08:12:03 GMT

### Minor changes

- feat: cppn algorithm (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.0
- Bump @neat-evolution/evaluator to v0.2.0
- Bump @neat-evolution/evolution to v0.2.0
- Bump @neat-evolution/executor to v0.2.0
- Bump @neat-evolution/neat to v0.2.0
- Bump @neat-evolution/dataset-environment to v0.2.0
- Bump @neat-evolution/utils to v0.2.0
