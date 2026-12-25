# @neat-evolution/hyperneat

The `@neat-evolution/hyperneat` package implements the HyperNEAT
(Hypercube-based NeuroEvolution of Augmenting Topologies) algorithm. HyperNEAT
is an extension of NEAT that uses Compositional Pattern Producing Networks
(CPPNs) to evolve the connectivity patterns of a larger, fixed-topology neural
network called a "substrate." This approach allows for the evolution of highly
complex and regular neural network structures, often exhibiting properties like
repetition and symmetry.

## Purpose

The primary purpose of the `@neat-evolution/hyperneat` package is to:

- **Implement HyperNEAT:** Provide a robust implementation of the HyperNEAT
  algorithm, enabling the evolution of substrate-based neural networks.
- **Leverage CPPNs:** Utilize CPPNs (from `@neat-evolution/cppn`) as the
  "indirect encoding" mechanism to generate the weights and connections of the
  substrate network.
- **Evolve Complex Architectures:** Facilitate the evolution of neural networks
  with intricate and spatially organized connectivity, which can be beneficial
  for tasks with inherent spatial relationships (e.g., vision, robotics).
- **Provide Substrate Management:** Define and manage the substrate network,
  including its nodes, connections, and the process of querying the CPPN to
  determine its structure.

## How it Fits into the Ecosystem

The `hyperneat` package is a significant extension of the core NEAT and CPPN
functionalities. It integrates with other packages in the `neat-js` monorepo as
follows:

- **`@neat-evolution/core`**: Provides fundamental NEAT concepts and data
  structures.
- **`@neat-evolution/neat`**: HyperNEAT builds upon the evolutionary mechanisms
  and genome structure defined in the `neat` package.
- **`@neat-evolution/cppn`**: This is a crucial dependency, as CPPNs are used as
  the "brain" that designs the substrate network. The `hyperneat` package will
  query a CPPN genome to determine the properties of the substrate's
  connections.
- **`@neat-evolution/evolution`**: The `hyperneat` function orchestrates the
  evolutionary process by creating a population of CPPN genomes and calling the
  `evolve` function from this package.
- **`@neat-evolution/evaluator`**: Requires an `Evaluator` instance to assess
  the fitness of evolved HyperNEAT (CPPN) genomes by evaluating the performance
  of their generated substrate networks.
- **`@neat-evolution/demo`**: The `demo` package uses
  `@neat-evolution/hyperneat` to demonstrate the HyperNEAT algorithm in action.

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
yarn add @neat-evolution/hyperneat
```

### npm

Create a `.npmrc` file in your project root:

```
@neat-evolution:registry=https://npm.pkg.github.com
```

Then install:

```sh
npm install @neat-evolution/hyperneat
```

This package also requires several peer dependencies to function correctly.
Ensure you have installed the necessary `@neat-evolution` packages as described
in the main repository `README.md`.

## Key Components

The `hyperneat` package exposes several important classes, interfaces, and
functions:

- **`HyperNEATAlgorithm`**: An object conforming to the `Algorithm` interface,
  encapsulating the factory functions for creating HyperNEAT-specific
  configurations, genomes (which are CPPN genomes), phenotypes, and states.
- **`hyperneat(...)` function**: The main entry point for running the HyperNEAT
  algorithm. It takes a `ReproducerFactory`, an `Evaluator`, `EvolutionOptions`,
  `NEATConfigOptions`, `PopulationOptions`, and `HyperNEATGenomeOptions` to set
  up and execute the evolutionary process. Note that the "genome" being evolved
  here is actually a CPPN genome.
- **`HyperNEATGenomeOptions` and `defaultHyperNEATGenomeOptions`**: Define
  configurable parameters specific to HyperNEAT, such as the structure of the
  substrate and how the CPPN maps to it.
- **`Substrate`**: Represents the fixed-topology neural network whose
  connections and biases are determined by the CPPN. It defines the input,
  hidden, and output layers, and how the CPPN is queried to establish
  connections, weights, and biases.
- **`Point`**: The type of a 2D coordinate on the substrate.
- **`SubstrateAction`**: Defines actions that can be performed on the substrate,
  such as activating a node or creating a link, along with their spatial
  coordinates.

## Settings

HyperNEAT has settings for the places of the inputs and outputs, the hidden layers and their functions.
[Settings](../../docs/settings.md#hyperneat) explains them, lists the others, and says which to try first.

## Usage

Give `HyperNEATAlgorithm` to an [evolution session](../evolution-session/README.md), with an
[environment](../environment/README.md) that scores a network. Every setting has a default.

```ts
// main.ts
import { Activation } from '@neat-evolution/core'
import { championExecutor, EvolutionSession } from '@neat-evolution/evolution-session'
import { HyperNEATAlgorithm } from '@neat-evolution/hyperneat'

import { createEnvironment } from './environment.ts'

const session = new EvolutionSession({
  algorithm: HyperNEATAlgorithm,
  environment: createEnvironment(),
  // One hidden layer with three nodes. The default has eight.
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

`championExecutor` runs the substrate network that the evolved CPPN describes. This run uses one thread. For workers, add the small worker file that the
session's README shows.

`hyperneat()` is the plain loop without a session. The
[evolution README](../evolution/README.md) shows how to run one.

## License

This package is licensed under the MIT License. See the [LICENSE](../../LICENSE)
file for details.
