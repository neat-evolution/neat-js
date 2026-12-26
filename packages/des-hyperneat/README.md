# @neat-evolution/des-hyperneat

Evolves a graph of layers together with CPPNs that fill in each layer's nodes and links.

Install this package when evolution should find both the layers of a network and the connections
inside them. It is the slowest of the five algorithms, because each network is made by many small
ones. The [root README](../../README.md#which-algorithm-to-pick) compares all five.

The method is from
[DES-HyperNEAT: Towards Multiple Substrate Deep ANNs](https://doi.org/10.1109/CEC45853.2021.9504803)
by Amund Tenstad and Pauline C. Haddow (2021). This library began as a translation of
[their Rust code](https://github.com/tenstad/des-hyperneat).

## Install

```sh
npm install @neat-evolution/des-hyperneat @neat-evolution/core @neat-evolution/evolution-session @neat-evolution/environment
```

Configure the GitHub Packages registry and token first; see [Install](../../README.md#install).

## What it evolves

Deep Evolvable-Substrate HyperNEAT (DES-HyperNEAT) evolves at two levels at once: a NEAT-like
topology graph whose nodes are substrate layers (groups of points), and an individual CPPN attached
to every node and link in that graph to generate points, weights, and optionally biases.

## Quick start

Pass `DESHyperNEATAlgorithm` to `EvolutionSession` with an environment like the 2-input XOR
`createEnvironment()` in the [root README](../../README.md#quick-start):

```ts
// main.ts
import { Activation } from '@neat-evolution/core'
import { DESHyperNEATAlgorithm } from '@neat-evolution/des-hyperneat'
import { championExecutor, EvolutionSession } from '@neat-evolution/evolution-session'

import { createEnvironment } from './environment.ts'

const session = new EvolutionSession({
  algorithm: DESHyperNEATAlgorithm,
  environment: createEnvironment(),
  genomeOptions: {
    useBias: true,
    outputActivation: Activation.Sigmoid,
  },
})
await session.evolve({ generations: 20 })

const best = session.checkpoint?.best
if (best != null) {
  console.log(best.fitness, championExecutor(DESHyperNEATAlgorithm, best).forward([1, 0]))
}
```

This runs inline in one thread. To use worker threads, add the worker file shown in the
[evolution-session README](../evolution-session/README.md).

## Options

DES-HyperNEAT takes two config sets: `config.neat` for the topology graph of layers, and
`config.cppn` for the CPPNs inside its nodes and links.

In `genomeOptions`, it adds:

- `inputConfig` and `outputConfig`: `'line'`, `'separate'`, or explicit `Point[][]` coordinates.
- `mutateNodeDepthProbability`, `maxInputSubstrateDepth`, `maxOutputSubstrateDepth`,
  `maxHiddenSubstrateDepth`, and `staticSubstrateDepth`: control how many inner layers each node may
  evolve (`-1` lets depth evolve).
- `mutateAllComponents`: mutates every node and link CPPN each generation when `true`, or a subset
  when `false`.
- `enableIdentityMapping`: initializes new links with an identity CPPN so added structure passes
  signals through instead of breaking a working network.
- `useBias`: enables substrate and topology node biases (off by default).

[ES-HyperNEAT](../es-hyperneat/README.md#options) and [CPPN](../cppn/README.md#options) options also
apply, except `iterationLevel`. See [Settings](../../docs/settings.md) for all defaults, ranges, and
what to tune first.

## How this version differs

- **100 mutations before the first generation,** on the graph of layers and on the CPPNs inside it.
- **Identity mapping:** a new link between two layers starts with a CPPN that copies each point to
  the same place, plus some noise. When a link is split, one half copies and the other half keeps
  the old CPPN. So a working network still works after it grows.
- **Optional biases:** topology node biases only mutate when `useBias: true`. When enabled, each
  non-input point receives the node CPPN's bias output plus the topology node's bias.
- **Component mutation cost:** with `mutateAllComponents: true`, every CPPN in the genome is
  mutated on each step, so cost grows with genome size.

## License

MIT. See [LICENSE](../../LICENSE).
