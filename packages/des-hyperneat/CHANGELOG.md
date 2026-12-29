# Change Log - @neat-evolution/des-hyperneat

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.10.0

Tue, 29 Dec 2026 08:43:49 GMT

### Minor changes

- Add opt-in Link Expression Output (LEO) gating substrate links via node/link CPPN output 2. (github@heygrady.net)
- Bump @neat-evolution/core to v0.10.0
- Bump @neat-evolution/cppn to v0.11.0
- Bump @neat-evolution/es-hyperneat to v0.11.0
- Bump @neat-evolution/evaluator to v0.7.5
- Bump @neat-evolution/evolution to v0.12.0
- Bump @neat-evolution/executor to v0.7.0
- Bump @neat-evolution/hyperneat to v0.13.0
- Bump @neat-evolution/neat to v0.10.0

### Patches

- Skip connections.setEdge for recurrent links in DES-HyperNEAT splitLink. (github@heygrady.net)

## 0.9.4

Mon, 28 Dec 2026 01:25:01 GMT

### Patches

- Bump @neat-evolution/core to v0.9.0
- Bump @neat-evolution/cppn to v0.10.3
- Bump @neat-evolution/es-hyperneat to v0.10.4
- Bump @neat-evolution/evaluator to v0.7.4
- Bump @neat-evolution/evolution to v0.11.0
- Bump @neat-evolution/executor to v0.6.2
- Bump @neat-evolution/hyperneat to v0.12.2
- Bump @neat-evolution/neat to v0.9.4

## 0.9.3

Sun, 27 Dec 2026 17:54:52 GMT

### Patches

- Bump @neat-evolution/core to v0.8.0
- Bump @neat-evolution/cppn to v0.10.2
- Bump @neat-evolution/es-hyperneat to v0.10.3
- Bump @neat-evolution/evaluator to v0.7.3
- Bump @neat-evolution/evolution to v0.10.3
- Bump @neat-evolution/executor to v0.6.1
- Bump @neat-evolution/hyperneat to v0.12.1
- Bump @neat-evolution/neat to v0.9.3

## 0.9.2

Sun, 27 Dec 2026 10:28:28 GMT

### Patches

- Document why spatial substrates matter and how to use Point[][] planes. (not-known)
- Bump @neat-evolution/cppn to v0.10.1
- Bump @neat-evolution/es-hyperneat to v0.10.2
- Bump @neat-evolution/evaluator to v0.7.2
- Bump @neat-evolution/evolution to v0.10.2
- Bump @neat-evolution/hyperneat to v0.12.0
- Bump @neat-evolution/neat to v0.9.2

## 0.9.1

Sun, 27 Dec 2026 05:17:56 GMT

### Patches

- Keeps the 21 functions of its CPPNs, now that a plain CPPN has 8. Its runs are the same as before. (not-known)
- Bump @neat-evolution/cppn to v0.10.0
- Bump @neat-evolution/es-hyperneat to v0.10.1
- Bump @neat-evolution/evaluator to v0.7.1
- Bump @neat-evolution/evolution to v0.10.1
- Bump @neat-evolution/executor to v0.6.0
- Bump @neat-evolution/hyperneat to v0.11.0
- Bump @neat-evolution/neat to v0.9.1

## 0.9.0

Sat, 26 Dec 2026 07:10:26 GMT

### Minor changes

- BREAKING: DES-HyperNEAT learns much better, and a generation takes a small part of the time. The small CPPNs also read the length of a link, painted weights are limited, and inputs have links straight to the outputs. A new network starts with one hidden node next to those links, and with 10 mutations instead of 100. Every node has a bias, so the option useBias is gone: remove it from your settings. The search has the new defaults of ES-HyperNEAT. A genome saved by an earlier version does not fit: train it again. The same seed gives another run than before. (not-known)
- BREAKING: remove `deshyperneat()`. `EvolutionSession` of `@neat-evolution/evolution-session` runs every evolution. (not-known)
- Bump @neat-evolution/core to v0.7.3
- Bump @neat-evolution/cppn to v0.9.0
- Bump @neat-evolution/es-hyperneat to v0.10.0
- Bump @neat-evolution/evaluator to v0.7.0
- Bump @neat-evolution/evolution to v0.10.0
- Bump @neat-evolution/executor to v0.5.1
- Bump @neat-evolution/hyperneat to v0.10.0
- Bump @neat-evolution/neat to v0.9.0

### Patches

- Two inputs or two outputs of one node cannot have the same place. Before, they silently became one node. (not-known)

## 0.8.2

Sat, 26 Dec 2026 06:21:31 GMT

### Patches

- Bump @neat-evolution/core to v0.7.2
- Bump @neat-evolution/cppn to v0.8.2
- Bump @neat-evolution/es-hyperneat to v0.9.1
- Bump @neat-evolution/evaluator to v0.6.3
- Bump @neat-evolution/evolution to v0.9.2
- Bump @neat-evolution/executor to v0.5.0
- Bump @neat-evolution/hyperneat to v0.9.0
- Bump @neat-evolution/neat to v0.8.2
- Bump @neat-evolution/utils to v0.7.2

## 0.8.1

Sat, 26 Dec 2026 00:09:06 GMT

### Patches

- Rewrite the README and describe the package in package.json. (not-known)
- Building a network takes about a third of the time, with the same result. (not-known)
- Collecting the links of a network takes much less time, with the same result. (not-known)
- Bump @neat-evolution/core to v0.7.1
- Bump @neat-evolution/cppn to v0.8.1
- Bump @neat-evolution/es-hyperneat to v0.9.0
- Bump @neat-evolution/evaluator to v0.6.2
- Bump @neat-evolution/evolution to v0.9.1
- Bump @neat-evolution/executor to v0.4.2
- Bump @neat-evolution/hyperneat to v0.8.1
- Bump @neat-evolution/neat to v0.8.1
- Bump @neat-evolution/utils to v0.7.1

## 0.8.0

Fri, 25 Dec 2026 22:29:18 GMT

### Minor changes

- BREAKING: `initialResolution` is `initialSearchDepth` and `maxResolution` is `maxSearchDepth`. Remove `iterationLevel` and `singleCPPNState`, which had no effect, and `resolution`, `maxVariance`, `relativeVariance`, `medianVariance`, `onlyLeafVariance` and `createDESHyperNEATDevelopmentProfile`. (not-known)
- BREAKING: networks read their inputs unchanged, and hidden nodes use tanh by default. A network that was saved by an older version gives other answers now and has to be trained again. (not-known)
- BREAKING: a task with one output is an error until `outputActivation` is set, for example to `Sigmoid`. The default is a softmax, and over one output that is always 1, so nothing was learned before. (not-known)
- BREAKING: remove `TopologyConfigOptions` and `defaultTopologyConfigOptions`, a copy of `NEATConfigOptions` and its defaults. `config.neat` sets how the bias of the nodes changes, and `config.cppn` that of the small networks. (not-known)
- Bump @neat-evolution/core to v0.7.0
- Bump @neat-evolution/cppn to v0.8.0
- Bump @neat-evolution/es-hyperneat to v0.8.0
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

- BREAKING: `createNode` and `createLink` are gone, use `createNodeFactory` and `createLinkFactory`. `DESHyperNEATAlgorithm` no longer has `moduleSpecifier` and `usesCPPNActivations`. A population can be created without settings. (github@heygrady.net)
- BREAKING: genome operations take an RNG. Add substrate node biases (`useBias`), `createDESHyperNEATDevelopmentProfile` and `PopulationCreator`. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
- Bump @neat-evolution/core to v0.6.0
- Bump @neat-evolution/cppn to v0.7.0
- Bump @neat-evolution/es-hyperneat to v0.7.0
- Bump @neat-evolution/evaluator to v0.6.0
- Bump @neat-evolution/evolution to v0.8.0
- Bump @neat-evolution/executor to v0.4.0
- Bump @neat-evolution/hyperneat to v0.7.0
- Bump @neat-evolution/neat to v0.7.0
- Bump @neat-evolution/utils to v0.7.0

## 0.6.8

Tue, 10 Mar 2026 23:01:45 GMT

### Patches

- update splitLink to use new getSplitInnovation signature; adopt refined AlgorithmContext-based generics; adopt AlgorithmContext-based generics (github@heygrady.net)

## 0.6.6

Fri, 27 Feb 2026 09:07:42 GMT

### Patches

- optimize DESHyperNEATGenome serialization (github@heygrady.net)

## 0.6.4

Thu, 26 Feb 2026 22:05:36 GMT

### Patches

- apply Biome formatting (github@heygrady.net)

## 0.6.0

Fri, 28 Nov 2025 20:11:15 GMT

### Minor changes

- Pass populationFactoryOptions through algorithm packages (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.3
- Bump @neat-evolution/cppn to v0.6.0
- Bump @neat-evolution/es-hyperneat to v0.6.0
- Bump @neat-evolution/evaluator to v0.5.0
- Bump @neat-evolution/evolution to v0.5.0
- Bump @neat-evolution/executor to v0.3.5
- Bump @neat-evolution/hyperneat to v0.6.0
- Bump @neat-evolution/neat to v0.6.0
- Bump @neat-evolution/utils to v0.2.5
- Bump @neat-evolution/dataset-environment to v0.5.0

## 0.4.1

Mon, 18 Dec 2023 17:46:28 GMT

### Patches

- feat: remove innovation log, use hash key for node and link ids (github@heygrady.net)
- Bump @neat-evolution/core to v0.3.0
- Bump @neat-evolution/cppn to v0.4.1
- Bump @neat-evolution/es-hyperneat to v0.4.1
- Bump @neat-evolution/evaluator to v0.3.2
- Bump @neat-evolution/evolution to v0.3.2
- Bump @neat-evolution/executor to v0.3.2
- Bump @neat-evolution/hyperneat to v0.4.1
- Bump @neat-evolution/neat to v0.4.1
- Bump @neat-evolution/utils to v0.2.2
- Bump @neat-evolution/dataset-environment to v0.3.2

## 0.4.0

Wed, 29 Nov 2023 17:31:33 GMT

### Minor changes

- feat(des-hyperneat): create population (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.1
- Bump @neat-evolution/cppn to v0.4.0
- Bump @neat-evolution/es-hyperneat to v0.4.0
- Bump @neat-evolution/evaluator to v0.3.1
- Bump @neat-evolution/evolution to v0.3.1
- Bump @neat-evolution/executor to v0.3.1
- Bump @neat-evolution/hyperneat to v0.4.0
- Bump @neat-evolution/neat to v0.4.0
- Bump @neat-evolution/utils to v0.2.1
- Bump @neat-evolution/dataset-environment to v0.3.1

## 0.3.0

Thu, 16 Nov 2023 03:32:05 GMT

### Minor changes

- Bump @neat-evolution/cppn to v0.3.0
- Bump @neat-evolution/es-hyperneat to v0.3.0
- Bump @neat-evolution/evaluator to v0.3.0
- Bump @neat-evolution/evolution to v0.3.0
- Bump @neat-evolution/executor to v0.3.0
- Bump @neat-evolution/hyperneat to v0.3.0
- Bump @neat-evolution/neat to v0.3.0
- Bump @neat-evolution/dataset-environment to v0.3.0

### Patches

- fix(des-hyperneat): remove reproducer options (github@heygrady.net)

## 0.2.0

Thu, 09 Nov 2023 08:12:03 GMT

### Minor changes

- feat: des-hyperneat algorithm (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.0
- Bump @neat-evolution/cppn to v0.2.0
- Bump @neat-evolution/es-hyperneat to v0.2.0
- Bump @neat-evolution/evaluator to v0.2.0
- Bump @neat-evolution/evolution to v0.2.0
- Bump @neat-evolution/executor to v0.2.0
- Bump @neat-evolution/hyperneat to v0.2.0
- Bump @neat-evolution/neat to v0.2.0
- Bump @neat-evolution/utils to v0.2.0
- Bump @neat-evolution/dataset-environment to v0.2.0
