# @neat-evolution/es-hyperneat

Evolves a CPPN, and a search in what it paints decides where hidden nodes go.

Install this package when your inputs and outputs have a place, such as the cells of a grid, and the
algorithm should find out where hidden nodes are needed. In
[HyperNEAT](../hyperneat/README.md) you lay out the hidden nodes yourself. The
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

Evolvable Substrate HyperNEAT (ES-HyperNEAT) evolves a CPPN as HyperNEAT does, but does not fix the
hidden layers in advance. All nodes are on one plane from -1 to 1. From each input a search looks at the
weights that the CPPN paints to the rest of the plane. Where they vary it puts hidden nodes, and where they
are all alike only a few. It goes on from the hidden nodes that it found, and it searches back from the
outputs. The links straight from the inputs to the outputs need no search.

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
- `initialSearchDepth` and `maxSearchDepth`: the first and the finest grid of the search. 3 is 4 by 4 points
  and 4 is 8 by 8.
- `iterationLevel`: how many forward search steps follow from discovered hidden points.
- `maxDiscoveries` and `maxOutgoing`: caps on discoveries per point and outgoing links kept (`0`
  means no limit).
- `hiddenActivation` and `outputActivation`: activation functions for the substrate's hidden and
  output nodes.

**Inputs and outputs share one plane,** so an output cannot be where an input is. When they belong together,
as in a picture that is read and marked, put the output just next to the input, 0.02 away. Do not move all
outputs to another part of the plane: the CPPN reads how long a link is, and that then says nothing about
what belongs together.

## Why spatial substrates matter

ES-HyperNEAT uses a quadtree search to discover hidden nodes where painted weights vary. Because
that search runs directly in 2D `[-1, 1]` space:

- **Default `'line'` destroys 2D and radial symmetry.** Flattening a grid or ring of sensors onto a
  line removes true neighborhood relationships, forcing the search to place hidden nodes along a 1D
  strip and eliminating HyperNEAT's geometric bias.
- **`inputConfig`/`outputConfig` take flat `Point[]` arrays** of **normalized floats in `[-1, 1]`**
  (never pre-scaled by `POINT_SCALE`; `parseNodes` multiplies internally). All inputs and outputs
  share one 2D plane and **must be at least `0.02` apart** — overlapping `(x, y)` coordinates collide.
  Use `point(x, y)`, `grid(cols, rows)`, and `ring(count, y)` from `@neat-evolution/hyperneat` to
  match your task's geometry. (In contrast, DES-HyperNEAT takes `Point[][]` planes.)
- **Plain `NEAT` and standalone `CPPN` ignore coordinates.** If your environment defines
  `environment.description.substrate`, `EvolutionSession` automatically forwards it into
  `inputConfig`/`outputConfig` when not explicitly overridden.

`inputConfig` and `outputConfig` come from [HyperNEAT](../hyperneat/README.md#options), and
[CPPN genome options](../cppn/README.md#options) also apply. See
[Settings](../../docs/settings.md) for all defaults, ranges, and what to tune first.

## How this version differs

- **The CPPN reads the length of a link,** next to where it starts and ends, as in
  [HyperNEAT](../hyperneat/README.md#how-this-version-differs). The first network also has 100 mutations.
- **It has four outputs:** the weights to hidden points, from hidden points to the outputs, straight from
  the inputs to the outputs, and the biases.
- **Links from inputs to outputs are painted directly.** The search only looks at the middles of cells, where
  an input or an output hardly ever is. So with the search alone, networks had no such links.
- **Lower thresholds.** Painted weights go through tanh, so they are between -1 and 1, and the network uses
  three times that. The paper keeps a point that differs by 0.3 from its neighbours, and here it is 0.03.
  With 0.3, a smooth pattern leaves almost no hidden points.
- **A coarse grid.** The search looks at 4 by 4 points and the paper at 8 by 8. The scores were the same, in
  half to three quarters of the time.
- **Caps on the search:** `maxDiscoveries` and `maxOutgoing` bound the cost of exploring dense
  regions (`0` removes the cap).

[Decision 0010](../../docs/decisions/0010-tested-defaults.md#es-hyperneat-and-des-hyperneat) has the numbers
behind this.

## License

MIT. See [LICENSE](../../LICENSE).
