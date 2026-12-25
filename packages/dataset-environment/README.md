# @neat-evolution/dataset-environment

The `@neat-evolution/dataset-environment` package provides a concrete
implementation of the `Environment` interface from
`@neat-evolution/environment`, specifically designed for problems that involve
datasets. It handles the loading, parsing, splitting, and evaluation of
datasets, making it easy to apply NEAT algorithms to supervised learning tasks
like classification and regression.

## Purpose

The primary purpose of the `@neat-evolution/dataset-environment` package is to:

- **Simplify Dataset Integration:** Provide a streamlined way to load and
  prepare datasets for use with NEAT algorithms.
- **Manage Data Splitting:** Automatically split datasets into training,
  validation, and test sets based on configurable fractions.
- **Facilitate Fitness Evaluation:** Offer a robust mechanism for calculating
  the fitness of evolved neural networks against the loaded dataset, including
  support for classification and regression metrics.
- **Support Worker-based Evaluation:** Provide utilities for transferring
  dataset information efficiently to worker threads using `SharedArrayBuffer`.

## How it Fits into the Ecosystem

This package is a specialized environment provider within the `neat-js`
ecosystem. It builds upon the `environment` and `core` packages and is utilized
by the `demo` package to showcase NEAT algorithms on a real-world dataset.

- **`@neat-evolution/environment`**: `DatasetEnvironment` implements its
  `Environment` interface.
- **`@neat-evolution/core`**: Uses `InitConfig` for defining dataset dimensions.
- **`@neat-evolution/utils`**: Leverages `createRNG` and `shuffle` for dataset
  preparation (e.g., shuffling data).
- **`@neat-evolution/demo`**: Utilizes `DatasetEnvironment` to run various NEAT
  algorithms on the Iris dataset.
- **`@neat-evolution/worker-evaluator`**: Can use the `createEnvironment`
  factory to reconstruct the environment in worker threads from a
  `SharedArrayBuffer`.

## Key Components

The `dataset-environment` package exposes several important components:

- **`Dataset` interface**: Defines the structure of a loaded dataset, including
  input and target arrays for training, validation, and testing, along with
  metadata like dimensions and whether it's a classification task.

- **`DatasetOptions` interface and `defaultDatasetOptions`**: `DatasetOptions`
  defines configurable parameters for loading a dataset (e.g., file path, seed
  for shuffling, split fractions, bias input). `defaultDatasetOptions` provides
  a standard set of these parameters.

- **`loadDataset(config: DatasetOptions): Promise<Dataset>`**: An asynchronous
  function responsible for reading a dataset from a specified file path, parsing
  its content, and splitting it into training, validation, and test sets. It
  also handles shuffling and adding a bias input if configured.

- **`DatasetEnvironment` class**: The core environment implementation. It takes
  a `Dataset` object, and its `evaluate` method calculates the fitness of a
  neural network from its performance on the dataset. It supports both mean squared error (MSE) for regression and
  cross-entropy for classification.

- **`createEnvironment(environmentData: SharedArrayBuffer | null): DatasetEnvironment`**:
  A factory function used to reconstruct a `DatasetEnvironment` instance from a
  `SharedArrayBuffer`. This is particularly useful for passing environment data
  to worker threads without serialization overhead.

- **Accuracy Functions (`oneHotAccuracy`, `roundedAccuracy`,
  `binaryAccuracy`)**: Utility functions for calculating different types of
  accuracy metrics, primarily used for classification tasks.

- **`datasetToSharedBuffer` and `datasetFromSharedBuffer`**: Functions for
  serializing a `Dataset` object into a `SharedArrayBuffer` and deserializing it
  back, enabling efficient data transfer between the main thread and worker
  threads.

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
yarn add @neat-evolution/dataset-environment
```

### npm

Create a `.npmrc` file in your project root:

```
@neat-evolution:registry=https://npm.pkg.github.com
```

Then install:

```sh
npm install @neat-evolution/dataset-environment
```

## Usage

A dataset is a text file. The first line says whether this is classification, the second whether the
targets are one-hot, and the third is empty. Then come the inputs, an empty line, and the targets:

```text
false
false

0,0
0,1
1,0
1,1

0
1
1
0
```

Load it in Node and give the environment to an
[evolution session](../evolution-session/README.md):

```ts
// main.ts
import { Worker } from 'node:worker_threads'

import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
} from '@neat-evolution/dataset-environment'
import { EvolutionSession } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

const dataset = await loadDataset({
  ...defaultDatasetOptions,
  dataset: new URL('./xor.txt', import.meta.url).pathname,
  validationFraction: 0,
  testFraction: 0,
})
const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment: new DatasetEnvironment(dataset),
  createWorker: () => new Worker(new URL('./train.worker.ts', import.meta.url)),
})
await session.evolve({ generations: 50 })
console.log(session.checkpoint?.best.fitness)
```

`createEnvironment` makes the environment again in the worker. The data goes there in shared memory,
without a copy for each worker:

```ts
// train.worker.ts
import { createEnvironment } from '@neat-evolution/dataset-environment'
import { serveWorker } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

serveWorker({ algorithms: [NEATAlgorithm], createEnvironment })
```

## License

This package is licensed under the MIT License. See the [LICENSE](../../LICENSE)
file for details.
