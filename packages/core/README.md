# @neat-evolution/core

Defines the genome, node, link, phenotype, and algorithm model shared by all neat-js algorithms.

Most apps only touch this package for settings types (`Activation`, `NEATConfigOptions`,
`defaultNEATConfigOptions`) or custom schedule types (`GenomeEntry`, `AnyGenome`, `FitnessData`,
`toFitnessData`). Algorithm authors extend the base classes here. See
[docs/settings.md](../../docs/settings.md) for every setting and default.

## Install

```sh
npm install @neat-evolution/core
```

Configure the `@neat-evolution` registry first; see [Install](../../README.md#install).

## How the model works

A network starts as a **genome** (`Genome`, `CoreGenome`): a blueprint holding maps of input,
hidden, and output **nodes** (`CoreNode`, `NodeType`) and directed **links** (`CoreLink`) between
them. Each node carries a `bias` (default `0`) and a numeric `NodeKey` packing its type and id.
Each link carries a `weight` and a numeric `LinkKey` computed from its two endpoint nodes. Because
`CoreState` derives both link keys and split-node ids deterministically from those endpoints rather
than a central counter, workers agree on gene identity without communicating; see
[docs/innovation-numbers.md](./docs/innovation-numbers.md).

A fresh genome has only its inputs and outputs. Calling `await genome.connect(rng)` adds its first
input-to-output links. Networks stay feed-forward: `insertLink` ignores links that would form a
cycle, while `Connections` tracks the directed acyclic graph for cycle checks and topological
sorting.

Evolution changes genomes through three operations:

- **`mutate(rng)`** may add a node, add a link, change weights and change biases, each with its own
  chance. Removing links and nodes is off by default.
- **`crossover(other, fitness, otherFitness, rng)`** aligns genes by key, averages matching genes,
  and takes non-matching genes from the fitter parent (ties go to the second parent).
- **`distance(other)`** says how different two genomes are. Links and hidden nodes count for one
  half each.

When a network needs to run, `algorithm.createPhenotype(genome)` compiles the genome into a
**phenotype** (`Phenotype`, `PhenotypeAction`): a flat, ordered list of link and activation step
tuples alongside the node count and input/output indexes. An executor from
[`executor`](../executor/README.md) runs that list without touching the genome again.

An **algorithm** (`Algorithm<Ctx>`) is the object that ties those pieces together: a name, default
settings, and the functions that make a genome and turn it into a phenotype. `NEATAlgorithm` is one.

## Example

One genome through the full path: create, connect, mutate, compile to a phenotype, and run.

```ts
import { createExecutor } from '@neat-evolution/executor'
import { NEATAlgorithm } from '@neat-evolution/neat'
import { createRNG } from '@neat-evolution/utils'

const genome = NEATAlgorithm.createGenome(
  NEATAlgorithm.createConfig(),
  NEATAlgorithm.createState(),
  NEATAlgorithm.defaultOptions,
  { inputs: 2, outputs: 1 }
)

const rng = createRNG('core')
await genome.connect(rng)
await genome.mutate(rng)

const phenotype = NEATAlgorithm.createPhenotype(genome)
const executor = createExecutor(phenotype)
console.log(executor.forward([1, 0])) // [0.5581...]
```

## License

MIT. See [LICENSE](../../LICENSE).
