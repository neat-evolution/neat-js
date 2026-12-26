# @neat-evolution/neat

Evolves neural network topology, link weights, and node biases directly using NEAT.

Start with this one. It is the fastest of the five algorithms, it works for tasks of any shape, and
the networks it finds are small enough to read. The
[root README](../../README.md#which-algorithm-to-pick) compares all five.

The method is from
[Evolving Neural Networks through Augmenting Topologies](https://doi.org/10.1162/106365602320169811)
by Kenneth O. Stanley and Risto Miikkulainen (2002).

## Install

```sh
npm install @neat-evolution/neat @neat-evolution/evolution-session @neat-evolution/environment
```

Configure the GitHub Packages registry and token first; see [Install](../../README.md#install).

## What it evolves

NEAT uses a direct encoding: the genome is the neural network itself. Each node stores a `bias`,
each link stores a `weight`, and evolution adds or removes nodes and links directly.
`createPhenotype()` sorts the graph once into a flat list of actions that `@neat-evolution/executor`
replays on each forward pass.

## Quick start

Pass `NEATAlgorithm` to `EvolutionSession` with an environment like the 2-input XOR
`createEnvironment()` in the [root README](../../README.md#quick-start):

```ts
// main.ts
import { championExecutor, EvolutionSession } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { createEnvironment } from './environment.ts'

const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment: createEnvironment(),
  config: { neat: { addNodeProbability: 0.1 } },
  population: { populationSize: 200 },
})
await session.evolve({ generations: 20 })

const best = session.checkpoint?.best
if (best != null) {
  console.log(best.fitness, championExecutor(NEATAlgorithm, best).forward([1, 0]))
}
```

This runs inline in one thread. To use worker threads, add the worker file shown in the
[evolution-session README](../evolution-session/README.md).

## Options

NEAT has two `genomeOptions` settings:

- `hiddenActivation`: activation function used by every hidden node.
- `outputActivation`: activation function used by every output node, or grouped specs
  `[[count, activation], ...]`.

Bias mutation is controlled by `config.neat` (not `genomeOptions`). See
[Settings](../../docs/settings.md) for all defaults, ranges, and what to tune first.

## How this version differs

- **Connected start with biases:** new networks start with input-to-output links and no hidden
  nodes, and per-node biases evolve by default. Input nodes pass values through unchanged.
- **Computed innovation numbers:** instead of counting innovations in a shared global registry,
  this implementation derives each link's innovation number from its two node keys. Workers need no
  shared state to align genomes during crossover.

## License

MIT. See [LICENSE](../../LICENSE).
