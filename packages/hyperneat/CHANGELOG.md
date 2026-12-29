# Change Log - @neat-evolution/hyperneat

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.13.0

Tue, 29 Dec 2026 08:43:49 GMT

### Minor changes

- Add configurable weightThreshold and opt-in Link Expression Output (LEO) with geometric locality bias. (github@heygrady.net)
- Bump @neat-evolution/core to v0.10.0
- Bump @neat-evolution/cppn to v0.11.0
- Bump @neat-evolution/evaluator to v0.7.5
- Bump @neat-evolution/evolution to v0.12.0
- Bump @neat-evolution/executor to v0.7.0
- Bump @neat-evolution/neat to v0.10.0

## 0.12.2

Mon, 28 Dec 2026 01:25:01 GMT

### Patches

- Bump @neat-evolution/core to v0.9.0
- Bump @neat-evolution/cppn to v0.10.3
- Bump @neat-evolution/evaluator to v0.7.4
- Bump @neat-evolution/evolution to v0.11.0
- Bump @neat-evolution/executor to v0.6.2
- Bump @neat-evolution/neat to v0.9.4

## 0.12.1

Sun, 27 Dec 2026 17:54:52 GMT

### Patches

- Bump @neat-evolution/core to v0.8.0
- Bump @neat-evolution/cppn to v0.10.2
- Bump @neat-evolution/evaluator to v0.7.3
- Bump @neat-evolution/evolution to v0.10.3
- Bump @neat-evolution/executor to v0.6.1
- Bump @neat-evolution/neat to v0.9.3

## 0.12.0

Sun, 27 Dec 2026 10:28:28 GMT

### Minor changes

- Add point, grid, and ring substrate helpers and document why spatial substrates matter. (not-known)
- Bump @neat-evolution/cppn to v0.10.1
- Bump @neat-evolution/evaluator to v0.7.2
- Bump @neat-evolution/evolution to v0.10.2
- Bump @neat-evolution/neat to v0.9.2

## 0.11.0

Sun, 27 Dec 2026 05:17:56 GMT

### Minor changes

- `defaultPaintingCPPNOptions` is new: the options of a CPPN that paints weights. HyperNEAT keeps its 21 functions, now that a plain CPPN has 8. Its runs are the same as before. (not-known)
- Bump @neat-evolution/cppn to v0.10.0
- Bump @neat-evolution/evaluator to v0.7.1
- Bump @neat-evolution/evolution to v0.10.1
- Bump @neat-evolution/executor to v0.6.0
- Bump @neat-evolution/neat to v0.9.1

## 0.10.0

Sat, 26 Dec 2026 07:10:26 GMT

### Minor changes

- BREAKING: remove `hyperneat()`. `EvolutionSession` of `@neat-evolution/evolution-session` runs every evolution. (not-known)
- Bump @neat-evolution/core to v0.7.3
- Bump @neat-evolution/cppn to v0.9.0
- Bump @neat-evolution/evaluator to v0.7.0
- Bump @neat-evolution/evolution to v0.10.0
- Bump @neat-evolution/executor to v0.5.1
- Bump @neat-evolution/neat to v0.9.0

### Patches

- createPainter, which paints many links at once, can be imported. ES-HyperNEAT and DES-HyperNEAT use it for the links between known points. (not-known)

## 0.9.0

Sat, 26 Dec 2026 06:21:31 GMT

### Minor changes

- BREAKING: HyperNEAT learns tasks with a shape much better. The CPPN also reads the length of a link, the inputs also have links straight to the outputs, and each pair of layers has a weight output of its own. So a HyperNEAT genome saved by an earlier version does not fit: train it again. The option weightThreshold is gone, because it made no difference: remove it from your settings. createSubstrate(layers, scale) replaces createLayeredSubstrateFromLayers, layeredFromLayers and the old createSubstrate, and a link action has a pair. createCPPNInitConfig is new. (not-known)
- Bump @neat-evolution/core to v0.7.2
- Bump @neat-evolution/cppn to v0.8.2
- Bump @neat-evolution/evaluator to v0.6.3
- Bump @neat-evolution/evolution to v0.9.2
- Bump @neat-evolution/executor to v0.5.0
- Bump @neat-evolution/neat to v0.8.2
- Bump @neat-evolution/utils to v0.7.2

### Patches

- Building a network is about 2.5 to 4.5 times as fast when it has 100 links or more, and the networks are the same to the last bit. An output of the CPPN with Softmax counts as a number of its own, like the others. (not-known)

## 0.8.1

Sat, 26 Dec 2026 00:09:06 GMT

### Patches

- Rewrite the README and describe the package in package.json. (not-known)
- Bump @neat-evolution/core to v0.7.1
- Bump @neat-evolution/cppn to v0.8.1
- Bump @neat-evolution/evaluator to v0.6.2
- Bump @neat-evolution/evolution to v0.9.1
- Bump @neat-evolution/executor to v0.4.2
- Bump @neat-evolution/neat to v0.8.1
- Bump @neat-evolution/utils to v0.7.1

## 0.8.0

Fri, 25 Dec 2026 22:29:18 GMT

### Minor changes

- BREAKING: remove `resolution` and `layered`. Add `createConfig`, which starts networks with 100 mutations. (not-known)
- BREAKING: a task with one output is an error until `outputActivation` is set, for example to `Sigmoid`. The default is a softmax, and over one output that is always 1, so nothing was learned before. (not-known)
- BREAKING: hidden nodes use GELU by default, and there is one hidden layer of eight nodes instead of two of four. Before, hidden nodes only added up, so no run solved XOR. (not-known)
- Bump @neat-evolution/core to v0.7.0
- Bump @neat-evolution/cppn to v0.8.0
- Bump @neat-evolution/evaluator to v0.6.1
- Bump @neat-evolution/evolution to v0.9.0
- Bump @neat-evolution/executor to v0.4.1
- Bump @neat-evolution/neat to v0.8.0

### Patches

- Creating a population no longer writes the size of the task into the given options. (not-known)

## 0.7.0

Fri, 25 Dec 2026 17:14:36 GMT

### Minor changes

- BREAKING: genome operations take an RNG. Add `createSubstrateCoordinateProfile` and `PopulationCreator`. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
- BREAKING: `HyperNEATAlgorithm` no longer has `moduleSpecifier` and `usesCPPNActivations`. (github@heygrady.net)
- BREAKING: `SubstrateActionType` is a constant object instead of an enum. The values are the same. To use one member as a type, write `typeof SubstrateActionType.Link`. (github@heygrady.net)
- BREAKING: remove what nothing uses: `toPointKey`, `fromPointKey`, `PointKey` and `isSubstrateActivationAction`. (github@heygrady.net)
- Bump @neat-evolution/core to v0.6.0
- Bump @neat-evolution/cppn to v0.7.0
- Bump @neat-evolution/evaluator to v0.6.0
- Bump @neat-evolution/evolution to v0.8.0
- Bump @neat-evolution/executor to v0.4.0
- Bump @neat-evolution/neat to v0.7.0
- Bump @neat-evolution/utils to v0.7.0

## 0.6.8

Tue, 10 Mar 2026 23:01:45 GMT

### Patches

- adopt refined AlgorithmContext-based generics; adopt AlgorithmContext-based generics (github@heygrady.net)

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
- Bump @neat-evolution/cppn to v0.4.1
- Bump @neat-evolution/evaluator to v0.3.2
- Bump @neat-evolution/evolution to v0.3.2
- Bump @neat-evolution/executor to v0.3.2
- Bump @neat-evolution/neat to v0.4.1
- Bump @neat-evolution/dataset-environment to v0.3.2
- Bump @neat-evolution/utils to v0.2.2

## 0.4.0

Wed, 29 Nov 2023 17:31:33 GMT

### Minor changes

- feat(hyperneat): create population (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.1
- Bump @neat-evolution/cppn to v0.4.0
- Bump @neat-evolution/evaluator to v0.3.1
- Bump @neat-evolution/evolution to v0.3.1
- Bump @neat-evolution/executor to v0.3.1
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
- Bump @neat-evolution/neat to v0.3.0
- Bump @neat-evolution/dataset-environment to v0.3.0

### Patches

- fix(hyperneat): remove reproducer options (github@heygrady.net)

## 0.2.0

Thu, 09 Nov 2023 08:12:03 GMT

### Minor changes

- feat: hyperneat algorithm (github@heygrady.net)
- Bump @neat-evolution/core to v0.2.0
- Bump @neat-evolution/cppn to v0.2.0
- Bump @neat-evolution/evaluator to v0.2.0
- Bump @neat-evolution/evolution to v0.2.0
- Bump @neat-evolution/executor to v0.2.0
- Bump @neat-evolution/neat to v0.2.0
- Bump @neat-evolution/dataset-environment to v0.2.0
- Bump @neat-evolution/utils to v0.2.0
