# @neat-evolution/es-hyperneat

Evolves a CPPN and uses quadtree search to place hidden nodes where weights vary.

Install this package when your inputs and outputs have a place, such as the cells of a grid, and the
algorithm should find out where hidden nodes are needed. The search makes it much slower than
[HyperNEAT](../hyperneat/README.md), where you lay out the hidden nodes yourself. The
[root README](../../README.md#which-algorithm-to-pick) compares all five.

The method is from
[An Enhanced Hypercube-Based Encoding for Evolving the Placement, Density, and Connectivity of Neurons](https://doi.org/10.1162/ARTL_a_00071)
by Sebastian Risi and Kenneth O. Stanley (2012).

## Install

```sh
npm install @neat-evolution/es-hyperneat @neat-evolution/core @neat-evolution/evolution-session @neat-evolution/environment
```

Configure the GitHub Packages registry and token first; see [Install](../../README.md#install).

## What it evolves

Evolvable Substrate HyperNEAT (ES-HyperNEAT) evolves the same 4-input, 2-output CPPN as HyperNEAT,
but does not fix the hidden layers in advance. A quadtree search queries the CPPN and puts hidden
nodes and links where weights vary, leaving flat regions sparse and varying regions detailed.

## Quick start

Pass `ESHyperNEATAlgorithm` to `EvolutionSession` with an environment like the 2-input XOR
`createEnvironment()` in the [root README](../../README.md#quick-start):

```ts
// main.ts
import { Activation } from '@neat-evolution/core'
import { ESHyperNEATAlgorithm } from '@neat-evolution/es-hyperneat'
import { championExecutor, EvolutionSession } from '@neat-evolution/evolution-session'

import { createEnvironment } from './environment.ts'

const session = new EvolutionSession({
  algorithm: ESHyperNEATAlgorithm,
  environment: createEnvironment(),
  genomeOptions: {
    iterationLevel: 1,
    outputActivation: Activation.Sigmoid,
  },
})
await session.evolve({ generations: 20 })

const best = session.checkpoint?.best
if (best != null) {
  console.log(best.fitness, championExecutor(ESHyperNEATAlgorithm, best).forward([1, 0]))
}
```

This runs inline in one thread. To use worker threads, add the worker file shown in the
[evolution-session README](../evolution-session/README.md).

## Options

ES-HyperNEAT adds search `genomeOptions`:

- `varianceThreshold` and `divisionThreshold`: variance thresholds that control when a quadtree
  region becomes a single point or divides further.
- `bandThreshold`: how much a point has to differ from its neighbours on both sides to be kept, so
  the search finds bands in the pattern. `0` keeps every point.
- `initialSearchDepth` and `maxSearchDepth`: starting and finest quadtree grid depths.
- `iterationLevel`: how many forward search steps follow from discovered hidden points.
- `maxDiscoveries` and `maxOutgoing`: caps on discoveries per point and outgoing links kept (`0`
  means no limit).
- `hiddenActivation` and `outputActivation`: activation functions for the substrate's hidden and
  output nodes.

`inputConfig` and `outputConfig` come from [HyperNEAT](../hyperneat/README.md#options), and
[CPPN genome options](../cppn/README.md#options) also apply. See
[Settings](../../docs/settings.md) for all defaults, ranges, and what to tune first.

## How this version differs

- **100 mutations before the first generation,** like
  [HyperNEAT](../hyperneat/README.md#how-this-version-differs).
- **Forward, reverse, and prune:** the search steps forward from inputs `iterationLevel + 1` times,
  runs one reverse step from outputs, and removes nodes not on a path from input to output. If the
  CPPN paints a flat pattern, a network can emerge with no hidden nodes or no links.
- **Caps on the search:** `maxDiscoveries` and `maxOutgoing` bound the cost of exploring dense
  regions (`0` removes the cap).

## License

MIT. See [LICENSE](../../LICENSE).
