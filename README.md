# @neat-evolution: Evolving Neural Networks in TypeScript

## Introduction

Welcome to `@neat-evolution`, a TypeScript library offering a modular
implementation of the NEAT (NeuroEvolution of Augmenting Topologies) algorithm
and its advanced variants, including HyperNEAT, ES-HyperNEAT, and DES-HyperNEAT.

Born from the translation of a Rust reference implementation, `@neat-evolution`
bridges the gap between the robustness of Rust and the flexibility of
TypeScript. It enables the evolution and execution of neural networks directly
within both browser and Node.js environments. This project adheres to a monorepo
structure that encapsulates a suite of packages, each tailored to specific
aspects of neural network evolution and execution.

### Why `@neat-evolution`?

- **TypeScript**: Embrace the full power of TypeScript's static typing and
  modern syntax to build and evolve neural networks with confidence and clarity.
- **Browser & Node.js**: Run neural networks client-side or on the server,
  providing versatility for web applications and server-side solutions alike.
- **Monorepo**: A carefully structured monorepo ensures that all the moving
  parts of NEAT and its extensions are easily accessible and maintainable.

The core of NEAT's philosophy is to mimic natural evolution, introducing
concepts from biology such as genomes, species, and mutations to optimize neural
networks. By employing a genetic algorithm, `@neat-evolution` evolves a
population of organisms over time, dynamically growing complexity and adapting
structures to solve tasks ranging from simple XOR problems to controlling
complex robotic systems.

Whether you're an academic, hobbyist, or professional developer,
`@neat-evolution` provides the tools to experiment with and deploy
neuroevolution strategies. Step into the world of evolvable neural topologies
with `@neat-evolution` and discover the power of evolutionary algorithms for
neural network training.

## Installation

`@neat-evolution` is a highly modular and flexible library designed for the
implementation of NeuroEvolution of Augmenting Topologies (NEAT) algorithms. It
allows users to easily evolve neural networks for a variety of tasks.

This repo's packages are hosted on [GitHub Packages](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry). You'll need to configure your package manager to use the GitHub Packages registry for the `@neat-evolution` scope.

### Configuration

#### Yarn (v2+)

Add to your `.yarnrc.yml`:

```yaml
npmScopes:
  neat-evolution:
    npmAlwaysAuth: true
    npmRegistryServer: "https://npm.pkg.github.com"
```

#### npm

Create a `.npmrc` file in your project root:

```
@neat-evolution:registry=https://npm.pkg.github.com
```

### Quick Start

```sh
yarn add @neat-evolution/environment @neat-evolution/evolution-session @neat-evolution/neat
```

First the task. It scores one network at a time, and here it teaches them XOR:

```ts
// environment.ts
import type { Environment } from '@neat-evolution/environment'

const cases = [
  { input: [0, 0], expected: 0 },
  { input: [0, 1], expected: 1 },
  { input: [1, 0], expected: 1 },
  { input: [1, 1], expected: 0 },
]

export function createEnvironment(): Environment<null> {
  return {
    description: { inputs: 2, outputs: 1 },
    isAsync: false,
    toFactoryOptions: () => null,
    evaluate: (executor) => {
      let error = 0
      for (const { input, expected } of cases) {
        error += ((executor.forward(input)[0] ?? 0) - expected) ** 2
      }
      return 1 - error / cases.length
    },
  }
}
```

Then the worker file, which is always this small:

```ts
// train.worker.ts
import { serveWorker } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { createEnvironment } from './environment.ts'

serveWorker({ algorithms: [NEATAlgorithm], createEnvironment })
```

And the run. Start it with `node main.ts`:

```ts
// main.ts
import { Worker } from 'node:worker_threads'

import { championExecutor, EvolutionSession } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { createEnvironment } from './environment.ts'

const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment: createEnvironment(),
  createWorker: () => new Worker(new URL('./train.worker.ts', import.meta.url)),
})
await session.evolve({ generations: 100 })

const best = session.checkpoint?.best
if (best != null) {
  const network = championExecutor(NEATAlgorithm, best)
  console.log(best.fitness, network.forward([1, 0]), network.forward([1, 1]))
}
```

In a browser only the line with the worker differs, and Vite and Astro need no settings for it. The
[evolution-session README](packages/evolution-session/README.md) has the browser setup, progress,
stopping, and saving a run to go on later. [examples/vite](examples/vite/) is a whole browser app.

### Customization Options

Every setting has a default. [Settings](docs/settings.md) says which few to try first, and lists all of
them.

A task can also play networks against each other, or load a dataset. See the READMEs of
[environment](packages/environment/README.md),
[evaluation-schedule](packages/evaluation-schedule/README.md) and
[dataset-environment](packages/dataset-environment/README.md).

#### Choosing Alternative Algorithms

If you prefer a different flavor of the NEAT algorithm, you can install one of
the alternatives:

```sh
npm install @neat-evolution/neat           # NEAT algorithm
npm install @neat-evolution/cppn           # Compositional Pattern Producing Network
npm install @neat-evolution/hyperneat      # HyperNEAT algorithm
npm install @neat-evolution/es-hyperneat   # Evolvable Substrate HyperNEAT
npm install @neat-evolution/des-hyperneat  # Deep Evolvable Substrate HyperNEAT
```

## Demo

The private [`demo`](./packages/demo/README.md) package trains all five algorithms on the Iris dataset
and on CartPole, and has the profiling tools.

## Packages Overview

`@neat-evolution` is a collection of modular packages designed to enable and
enhance the implementation of various NEAT-based algorithms. To facilitate a
better understanding of how these packages can be combined and utilized, we have
categorized them according to their primary function within the NEAT framework:

### Core NEAT Algorithms

- **`@neat-evolution/neat`**: Implements the canonical NeuroEvolution of
  Augmenting Topologies algorithm. It provides the core genetic operations,
  speciation, and evolutionary loop for evolving neural network topologies and
  weights.
- **`@neat-evolution/cppn`**: Implements Compositional Pattern Producing
  Networks (CPPNs), an extension of NEAT where activation functions and biases
  can be evolved. CPPNs are often used as indirect encodings for HyperNEAT.
- **`@neat-evolution/hyperneat`**: Implements the HyperNEAT algorithm, which
  uses CPPNs to evolve the connectivity patterns of a larger, fixed-topology
  neural network called a "substrate."
- **`@neat-evolution/es-hyperneat`**: Implements ES-HyperNEAT (Evolving
  Substrates HyperNEAT), an advanced variant of HyperNEAT that dynamically
  generates the substrate's connections through a divide-and-conquer search
  mechanism.
- **`@neat-evolution/des-hyperneat`**: Implements DES-HyperNEAT (Dynamic
  Evolving Substrates HyperNEAT), a highly specialized variant that allows for
  the evolution of both the CPPN and the substrate's topology and depth,
  enabling highly flexible network architectures.

### Foundational Components

- **`@neat-evolution/core`**: The foundational layer defining essential
  interfaces and types for genomes, nodes, links, configurations, and core
  genetic operations. It provides the building blocks for all NEAT-based
  algorithms.
- **`@neat-evolution/utils`**: A collection of general-purpose utility
  functions, including random number generation, array shuffling, and binary
  search, used across the monorepo.
- **`@neat-evolution/environment`**: Defines the abstract interface for
  environments, representing the problem domain in which NEAT algorithms operate
  and providing context for fitness evaluation.
- **`@neat-evolution/dataset-environment`**: A concrete implementation of the
  `Environment` interface, specifically designed for dataset-driven problems. It
  handles loading, splitting, and evaluating datasets for supervised learning
  tasks.
- **`@neat-evolution/evolution`**: Manages the overall evolutionary process,
  including population management, speciation, fitness adjustment, and
  reproduction (crossover and mutation) across generations.

### Execution and Evaluation

- **`@neat-evolution/executor`**: Provides the concrete implementation for
  executing neural network phenotypes (forward pass) and includes various
  activation functions. It defines interfaces for both synchronous and
  asynchronous execution.
- **`@neat-evolution/evaluator`**: Defines the core interface for evaluators,
  which are responsible for assessing the fitness of evolved neural networks by
  running them against a specified environment.
- **`@neat-evolution/evaluation-runtime`**: Defines the context an
  environment receives during an evaluation, and the plain step agent for
  episode-based tasks.
- **`@neat-evolution/evaluation-schedule`**: Provides pluggable schedules for
  independent, paged, and semantic-group evaluation without exposing worker
  transport.
- **`@neat-evolution/evolution-session`**: Runs an evolution in an app: the
  population, one pool of workers, progress, stopping, and checkpoints. Start here.

### Worker-Based Parallel Processing

- **`@neat-evolution/worker-runtime`**: Owns the Node/browser worker transport,
  bounded pool, typed messages, bidirectional RPC, cancellation, and lifecycle
  management.
- **`@neat-evolution/worker-evaluator`**: A multi-threaded implementation of the
  `Evaluator` interface, leveraging worker threads to parallelize genome fitness
  evaluation for improved performance.
- **`@neat-evolution/worker-reproducer`**: A multi-threaded implementation of
  the `Reproducer` interface, utilizing worker threads to parallelize genetic
  operations (crossover and mutation) for efficient organism reproduction.

For further details on each package, including specific functionalities, API
references, and usage examples, please consult the documentation provided within
each package in the repository.
