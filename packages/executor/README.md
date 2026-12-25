# @neat-evolution/executor

The `@neat-evolution/executor` package is responsible for the concrete execution
of neural network phenotypes. It provides the interfaces and implementations
necessary to take a neural network's structure (as defined by a `Phenotype` from
`@neat-evolution/core`) and process inputs to produce outputs. This package is
crucial for evaluating the performance of evolved neural networks.

## Purpose

The primary purpose of the `@neat-evolution/executor` package is to:

- **Execute Neural Networks:** Provide a mechanism to run a neural network
  (phenotype) by performing a forward pass with given inputs.
- **Implement Activation Functions:** Offer a comprehensive set of activation
  functions that can be applied to neural network nodes.
- **Batch Processing:** Enable efficient processing of multiple inputs (batches)
  for performance optimization.

## How it Fits into the Ecosystem

The `executor` package is a fundamental utility that is consumed by evaluators
and other components that need to run neural networks.

- **`@neat-evolution/core`**: Executors operate on `Phenotype` objects.

- **`@neat-evolution/evaluator`**: Evaluators (e.g., from
  `@neat-evolution/evaluator` or `@neat-evolution/worker-evaluator`) use
  `StaticExecutor` instances to run the neural networks and determine their fitness.

- **`@neat-evolution/demo`**: The `demo` package uses `createExecutor` to set up
  the execution of neural networks for demonstration purposes.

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
yarn add @neat-evolution/executor
```

### npm

Create a `.npmrc` file in your project root:

```
@neat-evolution:registry=https://npm.pkg.github.com
```

Then install:

```sh
npm install @neat-evolution/executor
```

## Key Components

The `executor` package exposes the following key types and functions:

- **`StaticExecutor` interface**:

  The contract for a network executor: `forward(input)` returns the outputs for
  one input and `forwardBatch(inputs)` returns them for several. Implementations
  may also provide `forwardInto(input, output)`, which writes into caller-owned
  storage.

- **`createExecutor(phenotype: Phenotype): StaticExecutor` function**:

  Compiles a `Phenotype` into an executor that applies link weights, biases,
  activation functions, and grouped softmax outputs.

- **`toActivationFunction(activation: Activation): ActivationFunction`
  function**:

  A utility function that converts an `Activation` enum value (from
  `@neat-evolution/core`) into its corresponding JavaScript activation function
  (e.g., `Activation.Sigmoid` becomes `(x) => 1 / (1 + Math.exp(-x))`).

  CPPN Gaussian activations retain the original Rust definitions:
  `Gaussian(x) = exp(-(2.5x)^2)` and
  `OffsetGaussian(x) = 2 exp(-(2.5x)^2) - 1`. `Linear` is intentionally
  unbounded; use `HardTanh` for the legacy `[-1, 1]` clamp.

- **`softmax(values: number[], isAlreadyExponentiated?: boolean): number[]` function**:

  Implements the softmax activation function, typically used for the output
  layer of classification networks to produce a probability distribution.

## Usage

Executors are typically created from a `Phenotype` and then used to process
inputs. In the context of NEAT, the `Phenotype` is derived from the best
`Genome` found by the evolutionary process.

```typescript
import {
  Activation,
  type Phenotype,
  PhenotypeActionType,
} from "@neat-evolution/core";
import { createExecutor } from "@neat-evolution/executor";

// In a real scenario the phenotype comes from algorithm.createPhenotype(genome).
const phenotype: Phenotype = {
  inputs: [0, 1],
  outputs: [2],
  length: 3,
  actions: [
    // [Link, fromIndex, toIndex, weight]
    [PhenotypeActionType.Link, 0, 2, 0.5],
    // [Activation, nodeIndex, bias, activation]
    [PhenotypeActionType.Activation, 2, 0, Activation.Sigmoid],
  ],
};

const executor = createExecutor(phenotype);

const outputs = executor.forward([1.0, 0.5]);
const batchOutputs = executor.forwardBatch([
  [1.0, 0.5],
  [0.2, 0.8],
]);
```

## License

This package is licensed under the MIT License. See the [LICENSE](../../LICENSE)
file for details.
