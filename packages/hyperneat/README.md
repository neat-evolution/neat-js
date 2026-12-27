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
small network, a CPPN, that paints the weights and biases of a larger one with a fixed layout, the
**substrate**. The genome does not grow with the substrate, and neighbouring nodes naturally get
related weights.

The CPPN looks at one link at a time:

- **It reads five numbers:** where the link starts (`x1, y1`), where it ends (`x2, y2`), and how long it
  is.
- **It writes one weight for each pair of layers** that have links between them, and one bias for the
  node where the link ends.

Every layer has links to the next one, and the inputs also have links straight to the outputs. So with
one hidden layer the CPPN has four outputs: input to hidden, hidden to output, input to output, and the
bias.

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

- `inputConfig` and `outputConfig`: explicit `Point[]` coordinates in `-1..1`, or `'line'` (default).
  **Give the real places of your inputs and outputs.**
- `hiddenLayerSizes`: number of nodes per hidden layer, or `hiddenLayers` for explicit `Point[][]`
  coordinates. Try `[]` early: without a hidden layer a run takes little more than half the time, and it
  was as good or better on every task with a shape. It cannot learn anything that needs hidden nodes,
  such as XOR.
- `hiddenActivation` and `outputActivation`: activation functions for the substrate's hidden and
  output nodes.

All [CPPN genome options](../cppn/README.md#options) also apply because the evolved genome is a
CPPN. See [Settings](../../docs/settings.md) for all defaults, ranges, and what to tune first.

## Why spatial substrates matter

HyperNEAT's advantage comes from the **geometry** of its inputs and outputs. The CPPN is a function of
link endpoints `(x1, y1, x2, y2)` and link length: it naturally discovers regular, symmetric, and
local weight patterns across space.

- **Default `'line'` destroys 2D and radial symmetry.** Placing a grid of pixels or a ring of sensors
  on a single horizontal line forces the CPPN to re-learn which nodes are actually neighbors. On a
  line, HyperNEAT is typically no better than plain NEAT.
- **Structured 2D or multi-plane substrates unlock locality.** Matching the layout to the task (a 2D
  grid for vision/boards, a ring for radial sensors) lets the CPPN share connectivity motifs and can
  cut error rates dramatically.
- **Plain `NEAT` and standalone `CPPN` ignore coordinates.** Only `HyperNEAT`, `ES-HyperNEAT`, and
  `DES-HyperNEAT` read `inputConfig`/`outputConfig`.

Use the built-in helpers to build normalized `[-1, 1]` coordinates snapped to `POINT_SCALE`:

```ts
import { grid, point, ring } from '@neat-evolution/hyperneat'

const genomeOptions = {
  inputConfig: grid(3, 3), // 9-cell 2D board as Point[]
  outputConfig: ring(4, 0.5), // 4 directional outputs centered at y = 0.5
  hiddenLayers: [
    [point(-0.5, 0), point(0, 0), point(0.5, 0)],
  ],
}
```

If an environment describes `environment.description.substrate` (`{ inputs?, outputs? }`),
`EvolutionSession` automatically forwards it into `inputConfig` and `outputConfig` whenever you do
not explicitly override them.

## How this version differs

- **The CPPN reads the length of a link.** The first HyperNEAT
  ([Gauci and Stanley, 2007](https://gpbib.pmacs.upenn.edu/gecco2007/docs/p997.pdf)) reads the two places,
  and in one experiment also the differences between them. In our runs the length helped much more than
  the differences ([decision 0010](../../docs/decisions/0010-tested-defaults.md#hyperneat)).
- **Direct links next to a hidden layer:** the first HyperNEAT had only direct links, from the inputs to
  the outputs. This one has a hidden layer too, and a weight output of its own for each pair of layers.
- **100 mutations before the first generation:** the CPPN has only five inputs, and it needs hidden
  nodes before it paints a useful pattern. NEAT and CPPN start without this step. Change it with
  `config: { neat: { initialMutations } }`.
- **Biases on the substrate:** the CPPN outputs both `weight` and `bias` for every queried
  connection and node.
- **No limit on weights:** a painted weight above 0.1, or below -0.1, makes a link with that weight.
  The first HyperNEAT scales it to a range from -3 to 3. In our runs that made no difference.
- **Coordinate layout:** `'line'` places inputs at `y = -1`, outputs at `y = 1`, and hidden layers
  evenly between them, scaling `-1..1` coordinates internally by `POINT_SCALE` (`2^20`).

## License

MIT. See [LICENSE](../../LICENSE).
