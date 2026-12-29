# Change Log - @neat-evolution/core

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.10.0

Tue, 29 Dec 2026 08:43:49 GMT

### Minor changes

- Add opt-in 1-tick recurrence support via allowRecurrentLinks on GenomeOptions, optional recurrent flag on Link/LinkFactoryOptions, and optional recurrentLinks on Phenotype. (github@heygrady.net)

### Patches

- Skip connections.delete for recurrent links in pruneGenome, and avoid bypassing cycle checks when mutationAddNode reuses an existing hidden node. (github@heygrady.net)

## 0.9.0

Mon, 28 Dec 2026 01:25:01 GMT

### Minor changes

- Rebalance default NEAT structural mutation rates (addLinkProbability 0.1, removeLinkProbability 0.03, removeNodeProbability 0.01) to prevent unbounded link bloat while preserving topology growth. (github@heygrady.net)

## 0.8.0

Sun, 27 Dec 2026 17:54:52 GMT

### Minor changes

- Add deterministic pruneLinkWeights and pruneGenome utilities to drop weak links while preserving outputs, enforcing minLinks, and cleaning up orphaned hidden nodes. (not-known)

## 0.7.3

Sat, 26 Dec 2026 07:10:26 GMT

### Patches

- CoreGenome.addRandomLink() is protected, so that an algorithm can start with its own links. (not-known)

## 0.7.2

Sat, 26 Dec 2026 06:21:31 GMT

### Patches

- Bump @neat-evolution/utils to v0.7.2

## 0.7.1

Sat, 26 Dec 2026 00:09:06 GMT

### Patches

- Rewrite the README and describe the package in package.json. (not-known)
- Bump @neat-evolution/utils to v0.7.1

## 0.7.0

Fri, 25 Dec 2026 22:29:18 GMT

### Minor changes

- BREAKING: a new network has a link from every input to every output (`initialLinkProbability` is 1), and a mutation moves a tenth of the weights: `mutateLinkWeightShare` replaces `mutateOnlyOneLink`. The bias of nodes evolves in every algorithm: add `mutateBiasProbability` (0.2) and `mutateBiasSize` (0.5). Add `initialMutations` (0), which was an option of the run before. (not-known)
- BREAKING: remove `onlyHiddenNodeDistance` and `linkDistanceWeight`. Links and hidden nodes count for one half each when two networks are compared, as before. (not-known)
- BREAKING: `removeLinkProbability` and `removeNodeProbability` are 0 by default, because small networks got stuck without links. They were 0.08 and 0.006. (not-known)
- Add `assertOutputActivation`, which throws when a softmax covers only one output. (not-known)

## 0.6.0

Fri, 25 Dec 2026 17:14:36 GMT

### Minor changes

- BREAKING: `Activation`, `NodeType` and `PhenotypeActionType` are constant objects instead of enums. The values are the same. To use one member as a type, write `typeof Activation.ReLU`. (github@heygrady.net)
- BREAKING: mutation and crossover take the random number generator as an argument, so a seeded run repeats exactly. Add evaluation result and telemetry types and output activation groups. Mutation and genome distance do less work. (github@heygrady.net)
- BREAKING: an `Algorithm` no longer has `moduleSpecifier` and `usesCPPNActivations`. Workers receive algorithms as objects. (github@heygrady.net)
- BREAKING: remove what nothing uses: `isNode`, `toNodeRef`, `toNodeRefTuple`, `nodeKeyToRefTuple`, `nodeTupleToKey`, `nodeRefsToLinkKey`, `NodeRefTuple`, `NEATStateData`, and the link methods `release` and `_resetData`. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
- Bump @neat-evolution/utils to v0.7.0

## 0.5.0

Tue, 10 Mar 2026 23:01:45 GMT

### Minor changes

- add AnyErasedAlgorithm and AnyErasedGenome type aliases; replace innovation-key hashing with node-pair-based split innovation; refine AlgorithmContext generics and optimize Connections; introduce AlgorithmContext to replace verbose generic type params (github@heygrady.net)

## 0.3.9

Fri, 27 Feb 2026 09:07:42 GMT

### Patches

- optimize CoreGenome distance and crossover logic; implement static object pooling for Connections and incremental cache updates (github@heygrady.net)

## 0.3.7

Thu, 26 Feb 2026 22:05:36 GMT

### Patches

- apply Biome formatting (github@heygrady.net)

## 0.3.5

Tue, 02 Dec 2025 18:45:22 GMT

### Patches

- chore: update quick-lru to ^7.3.0 (github@heygrady.net)

## 0.3.3

Fri, 28 Nov 2025 20:11:15 GMT

### Patches

- Upgrade dependencies and update scripts (github@heygrady.net)
- Bump @neat-evolution/utils to v0.2.5

## 0.3.0

Mon, 18 Dec 2023 17:46:28 GMT

### Minor changes

- feat: remove innovation log, use hash key for node and link ids (github@heygrady.net)
- Bump @neat-evolution/utils to v0.2.2

## 0.2.1

Wed, 29 Nov 2023 17:31:33 GMT

### Patches

- fix: format (github@heygrady.net)
- Bump @neat-evolution/utils to v0.2.1

## 0.2.0

Thu, 09 Nov 2023 08:12:03 GMT

### Minor changes

- feat: rework types, rename NEATGenome to CoreGenome (github@heygrady.net)
- Bump @neat-evolution/utils to v0.2.0
