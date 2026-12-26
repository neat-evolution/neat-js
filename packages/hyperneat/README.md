# @neat-evolution/hyperneat

Evolves a CPPN that assigns link weights and biases across a fixed spatial layout of nodes.

Install this package when your inputs and outputs have spatial geometry (lines, grids, rings, or
sensors), you can supply or accept a fixed hidden-layer layout, and you want indirect encoding
without the higher cost of quadtree search. Compare all five algorithms in the
[root README](../../README.md#which-algorithm-to-pick).

The method is from
[A Hypercube-Based Encoding for Evolving Large-Scale Neural Networks](https://doi.org/10.1162/artl.2009.15.2.15202)
by Kenneth O. Stanley, David B. D'Ambrosio and Jason Gauci (2009).

## Install

```sh
npm install @neat-evolution/hyperneat @neat-evolution/core @neat-evolution/evolution-session @neat-evolution/environment
```

Configure the GitHub Packages registry and token first; see [Install](../../README.md#install).

## What it evolves

HyperNEAT uses an indirect encoding: instead of evolving the target network directly, it evolves a
small 4-input, 2-output CPPN (`x1, y1, x2, y2` → `weight, bias`). That CPPN paints the weights and
biases of a larger, fixed-topology network called a **substrate**. Because the genome size does not
grow with the substrate size, neighbouring nodes naturally receive related weights.

## Quick start

Pass `HyperNEATAlgorithm` to `EvolutionSession` with an environment like the 2-input XOR
`createEnvironment()` in the [root README](../../README.md#quick-start):

```ts
// main.ts
import { Activation } from '@neat-evolution/core'
import { championExecutor, EvolutionSession } from '@neat-evolution/evolution-session'
import { HyperNEATAlgorithm } from '@neat-evolution/hyperneat'

import { createEnvironment } from './environment.ts'

const session = new EvolutionSession({
  algorithm: HyperNEATAlgorithm,
  environment: createEnvironment(),
  genomeOptions: {
    hiddenLayerSizes: [3],
    outputActivation: Activation.Sigmoid,
  },
})
await session.evolve({ generations: 20 })

const best = session.checkpoint?.best
if (best != null) {
  console.log(best.fitness, championExecutor(HyperNEATAlgorithm, best).forward([1, 0]))
}
```

To inspect node counts, query counts, and a layout hash before running, call
`createSubstrateCoordinateProfile(inputs, outputs, genomeOptions)`.

## Options

You supply or accept the node layout (the substrate) through `genomeOptions`:

- `inputConfig` and `outputConfig`: `'line'` (default) or explicit `Point[]` coordinates in
  `-1..1`.
- `hiddenLayerSizes`: number of nodes per hidden layer, or `hiddenLayers` for explicit `Point[][]`
  coordinates.
- `weightThreshold`: minimum `|weight|` required for the CPPN to emit a link.
- `hiddenActivation` and `outputActivation`: activation functions for the substrate's hidden and
  output nodes.

All [CPPN genome options](../cppn/README.md#options) also apply because the evolved genome is a
CPPN. See [Settings](../../docs/settings.md) for all defaults, ranges, and what to tune first.

## How this version differs

- **100 mutations before the first generation:** the CPPN has only four inputs, and it needs hidden
  nodes before it paints a useful pattern. NEAT and CPPN start without this step. Change it with
  `config: { neat: { initialMutations } }`.
- **Biases on the substrate:** the CPPN outputs both `weight` and `bias` for every queried
  connection and node.
- **No upper limit on weights:** a link is kept when `|weight| > weightThreshold`, and its weight is
  the CPPN output as emitted without clamping.
- **Coordinate layout:** `'line'` places inputs at `y = -1`, outputs at `y = 1`, and hidden layers
  evenly between them, scaling `-1..1` coordinates internally by `POINT_SCALE` (`2^20`).

## License

MIT. See [LICENSE](../../LICENSE).
