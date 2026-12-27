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
to every node and link in that graph to generate points, weights, and biases.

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

[ES-HyperNEAT](../es-hyperneat/README.md#options) and [CPPN](../cppn/README.md#options) options also
apply, except `iterationLevel`. See [Settings](../../docs/settings.md) for all defaults, ranges, and
what to tune first.

## Why spatial substrates matter

DES-HyperNEAT evolves a graph of substrate **planes**, where each plane is a 2D `Point[]` sheet:

- **Default `'line'` destroys 2D and radial symmetry.** Putting spatially structured inputs (a game
  board, image patch, or radial sensor ring) on a single 1D line forces every CPPN to learn arbitrary
  index permutations instead of smooth geometric rules, dramatically hurting generalization and error
  rate.
- **Use `Point[][]` planes for `inputConfig`/`outputConfig`** (unlike HyperNEAT and ES-HyperNEAT,
  which take a flat `Point[]`), using **normalized floats in `[-1, 1]`** (not pre-scaled by
  `POINT_SCALE`). Each inner `Point[]` is a separate input or output substrate node in the evolved
  topology graph. For example, on Tic-Tac-Toe passing `[grid(3, 3), grid(3, 3)]` inputs and
  `[grid(3, 3)]` outputs cut loss vs a perfect player by 10× (`90.9% → 9.0%`) and loss vs random
  from `32.77% → 7.47%` compared to `'line'`.
- **`'separate'`** puts each scalar input or output in its own 1-node substrate plane at `(0, 0)`,
  which is helpful for unrelated scalar features without shared geometry.
- **Plain `NEAT` and standalone `CPPN` ignore coordinates.** If an environment sets
  `environment.description.substrate`, `EvolutionSession` automatically forwards it into
  `inputConfig`/`outputConfig` (wrapping a flat `Point[]` into a single `[points]` plane when needed)
  whenever you do not explicitly override them.

```ts
import { grid, ring } from '@neat-evolution/hyperneat'

const genomeOptions = {
  inputConfig: [grid(3, 3), ring(8, 0)], // two input planes: 3x3 board + 8 radial sensors
  outputConfig: [ring(4, 0)], // one output plane with 4 directional actions
}
```

## How this version differs

- **It starts with one hidden node,** next to the links straight from the inputs to the outputs. A hidden
  node that comes later is of no use at first, and is often lost again.
- **10 mutations before the first generation.** Each one changes the graph of layers and all CPPNs in it.
- **Links from inputs to outputs are painted directly,** and the CPPNs also read the length of a link, as
  in [ES-HyperNEAT](../es-hyperneat/README.md#how-this-version-differs).
- **Identity mapping:** a new link between two layers starts with a CPPN that copies each point to
  the same place, plus some noise. When a link is split, one half copies and the other half keeps
  the old CPPN. So a working network still works after it grows.
- **Biases:** each point that is not an input gets the bias that the CPPN of its node paints, plus the bias
  of the node itself.
- **Component mutation cost:** with `mutateAllComponents: true`, every CPPN in the genome is
  mutated on each step, so cost grows with genome size.

## License

MIT. See [LICENSE](../../LICENSE).
