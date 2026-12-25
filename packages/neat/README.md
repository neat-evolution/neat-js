# @neat-evolution/neat

The `@neat-evolution/neat` package provides the core implementation of the
NeuroEvolution of Augmenting Topologies (NEAT) algorithm. It builds upon the
foundational components defined in `@neat-evolution/core` to offer a complete,
functional NEAT system capable of evolving neural network topologies, weights,
and per-node biases to solve various problems.

## Purpose

The primary purpose of the `@neat-evolution/neat` package is to:

- **Implement the NEAT Algorithm:** Provide a faithful and robust implementation
  of the original NEAT algorithm, including its mechanisms for speciation,
  crossover, and mutation.
- **Support Per-Node Biases:** Every node stores a `bias` value (on `CoreNode`).
  Bias is included in crossover (averaged), genetic distance, and
  serialization. Bias mutation is controlled by genome options and disabled by
  default.
- **Extend Core Functionality:** Specialize the generic `CoreGenome`,
  `CoreConfig`, and `CoreState` from `@neat-evolution/core` to fit the specific
  requirements of NEAT.
- **Serve as a Baseline:** Act as the standard NEAT implementation against which
  more advanced NEAT variants (like HyperNEAT) can be compared and built upon.

## How it Fits into the Ecosystem

The `neat` package is a central piece of the `neat-js` monorepo, directly
utilizing and extending several other packages:

- **`@neat-evolution/core`**: Provides the fundamental `Algorithm`,
  `CoreGenome`, `CoreConfig`, `CoreState`, `CoreNode`, and `Link` abstractions
  that `neat` specializes.

- **`@neat-evolution/evolution`**: The `neat` function orchestrates the
  evolutionary process by creating a population and calling the `evolve`
  function from this package.

- **`@neat-evolution/evaluator`**: Requires an `Evaluator` instance to assess
  the fitness of evolved NEAT genomes.

- **`@neat-evolution/executor`**: Runs the phenotypes created by this package.

- **`@neat-evolution/utils`**: Leverages utility functions for random number
  generation and other common tasks.

## Installation

This package is hosted on [GitHub Packages](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry). You'll need to configure your package manager to use the GitHub Packages registry for the `@neat-evolution` scope.

### Yarn (v2+)

Add to your `.yarnrc.yml`:

```yaml
npmScopes:
  neat-evolution:
    npmAlwaysAuth: true
    npmRegistryServer: "https://npm.pkg.github.com"
```

Then install:

```sh
yarn add @neat-evolution/neat
```

### npm

Create a `.npmrc` file in your project root:

```
@neat-evolution:registry=https://npm.pkg.github.com
```

Then install:

```sh
npm install @neat-evolution/neat
```

This package also requires several peer dependencies to function correctly.
Ensure you have installed the necessary `@neat-evolution` packages as described
in the main repository `README.md`.

## Key Components

The `neat` package exposes several important classes, interfaces, and functions:

- **`NEATAlgorithm`**: An object conforming to the `Algorithm` interface from
  `@neat-evolution/core`, encapsulating the factory functions for creating
  NEAT-specific configurations, genomes, phenotypes, and states.

- **`NEATConfig`**: Extends `CoreConfig` to provide NEAT-specific configuration
  options. It primarily wraps the `NEATConfigOptions` from
  `@neat-evolution/core`.

- **`NEATGenome`**: Extends `CoreGenome` to represent a NEAT neural network. It
  includes methods for initializing the genome, handling hidden nodes and links,
  and converting to/from factory options and JSON. Supports per-node bias
  mutation via `mutateNodeBias()`.

- **`neat(...)` function**: The main entry point for running the NEAT algorithm.
  It takes a `ReproducerFactory`, an `Evaluator`, `EvolutionOptions`,
  `NEATConfigOptions`, `PopulationOptions`, and `NEATGenomeOptions` to set up
  and execute the evolutionary process.

- **`createPhenotype`**: Decodes a genome into a `Phenotype` for execution.
  Reads each node's `bias` value.

- **Factory Functions (`createConfig`, `createGenome`, `createLink`,
  `createNode`, `createPopulation`, `createState`)**: These functions are
  responsible for instantiating the various components of the NEAT algorithm
  with their specific NEAT implementations.

## Genome Options

`NEATGenomeOptions` extends `GenomeOptions` from core and controls how genomes
are initialized and mutated.

| Option                         | Type                   | Default            | Description                                              |
| ------------------------------ | ---------------------- | ------------------ | -------------------------------------------------------- |
| `hiddenActivation`             | `Activation`           | `Activation.Sigmoid` | Activation function for hidden nodes                   |
| `outputActivation`             | `OutputActivationSpec` | `Activation.Sigmoid` | Activation function(s) for output nodes                |
| `mutateHiddenBiasProbability`  | `number`               | `0`                | Probability of mutating a hidden node's bias per generation |
| `mutateHiddenBiasSize`         | `number`               | `0.03`             | Gaussian std dev for hidden bias mutations               |
| `mutateOutputBiasProbability`  | `number`               | `0`                | Probability of mutating an output node's bias per generation |
| `mutateOutputBiasSize`         | `number`               | `0.03`             | Gaussian std dev for output bias mutations               |

`defaultNEATGenomeOptions` disables bias mutation: only structure and link
weights evolve. Set the bias mutation probabilities to evolve biases too.

## Usage

Give `NEATAlgorithm` to an [evolution session](../evolution-session/README.md), with an
[environment](../environment/README.md) that scores a network. Every setting has a default.

```ts
// main.ts
import { championExecutor, EvolutionSession } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { createEnvironment } from './environment.ts'

const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment: createEnvironment(),
  // By default only the structure and the weights evolve. This evolves biases too.
  genomeOptions: {
    mutateHiddenBiasProbability: 0.3,
    mutateOutputBiasProbability: 0.3,
  },
})
await session.evolve({ generations: 20 })

const best = session.checkpoint?.best
if (best != null) {
  console.log(best.fitness, championExecutor(NEATAlgorithm, best).forward([1, 0]))
}
```

`championExecutor` runs the evolved network itself. This run uses one thread. For workers, add the small worker file that the
session's README shows.

`neat()` is the plain loop without a session. The
[evolution README](../evolution/README.md) shows how to run one.

## License

This package is licensed under the MIT License. See the [LICENSE](../../LICENSE)
file for details.
