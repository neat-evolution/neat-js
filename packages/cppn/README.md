# @neat-evolution/cppn

The `@neat-evolution/cppn` package implements the Compositional Pattern
Producing Networks (CPPNs) algorithm, which is an extension of the
NeuroEvolution of Augmenting Topologies (NEAT) algorithm. CPPNs are a type of
neural network whose activation functions vary and can be evolved, allowing them
to produce complex, regular, and repeating patterns. This package builds upon
the core NEAT implementation from `@neat-evolution/neat` by specializing its
genome and node structures to incorporate these features.

## Purpose

The primary purpose of the `@neat-evolution/cppn` package is to:

- **Implement CPPNs:** Provide a robust implementation of the CPPN algorithm,
  enabling the evolution of neural networks with diverse activation functions
  and biases.
- **Extend NEAT:** Specialize the `NEATGenome` and `NEATNode` from
  `@neat-evolution/neat` to include CPPN-specific properties and behaviors.
- **Generate Complex Patterns:** Facilitate the use of CPPNs for tasks requiring
  the generation of intricate and structured outputs, such as image generation
  or robotic control policies.
- **Support HyperNEAT:** Serve as a foundational component for HyperNEAT
  implementations, where CPPNs are used to evolve the connectivity patterns of
  larger neural networks.

## How it Fits into the Ecosystem

The `cppn` package is a direct extension of the `neat` package, leveraging its
core evolutionary mechanisms while introducing CPPN-specific enhancements. It
integrates with other packages in the `neat-js` monorepo as follows:

- **`@neat-evolution/core`**: Provides the fundamental `Algorithm`,
  `CoreGenome`, `CoreConfig`, `CoreState`, `Node`, and `Link` abstractions.
- **`@neat-evolution/neat`**: The `cppn` package re-exports `createConfig`,
  `createLink`, and `createState` from `@neat-evolution/neat`, indicating a
  strong reliance on its base implementation. `CPPNGenome` extends `CoreGenome`
  (which is effectively `NEATGenome` in this context).
- **`@neat-evolution/evolution`**: The `cppn` function orchestrates the
  evolutionary process by creating a population and calling the `evolve`
  function from this package.
- **`@neat-evolution/evaluator`**: Requires an `Evaluator` instance to assess
  the fitness of evolved CPPN genomes.
- **`@neat-evolution/utils`**: Utilizes utility functions for random number
  generation during mutations.
- **`@neat-evolution/demo`**: The `demo` package uses `@neat-evolution/cppn` to
  demonstrate the CPPN algorithm in action.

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
yarn add @neat-evolution/cppn
```

### npm

Create a `.npmrc` file in your project root:

```
@neat-evolution:registry=https://npm.pkg.github.com
```

Then install:

```sh
npm install @neat-evolution/cppn
```

This package also requires several peer dependencies to function correctly.
Ensure you have installed the necessary `@neat-evolution` packages as described
in the main repository `README.md`.

## Key Components

The `cppn` package exposes several important classes, interfaces, and functions:

- **`CPPNAlgorithm`**: An object conforming to the `Algorithm` interface,
  encapsulating the factory functions for creating CPPN-specific configurations,
  genomes, phenotypes, and states. It also exposes `writeBackWeights` for
  Lamarckian training, which applies trained weight/bias deltas back to the
  CPPN genome.

- **`CPPNGenome<GO>`**: Extends `CoreGenome` to represent a CPPN. It overrides
  `mutate()` to add activation-function mutation for hidden and output nodes.
  Bias mutation is handled by `CoreGenome.mutateNodeBias()`, which is called
  automatically at the end of the base `mutate()` method. `CPPNGenome` provides
  a `mutateNodeActivation()` method that randomly reassigns a node's activation
  from the configured activation pool.

- **`CPPNNode`**: Extends `CoreNode` to add an `activation` function per node.
  The `bias` field is inherited from `CoreNode`, where every node has
  `bias: number` (default 0). Both `activation` and `bias` participate in
  crossover and genetic distance calculations.

- **`cppn(...)` function**: The main entry point for running the CPPN algorithm.
  Similar to the `neat` function, it takes a `ReproducerFactory`, an
  `Evaluator`, `EvolutionOptions`, `NEATConfigOptions`, `PopulationOptions`, and
  `CPPNGenomeOptions` to set up and execute the evolutionary process.

- **`CPPNGenomeOptions` and `defaultCPPNGenomeOptions`**: Define configurable
  parameters specific to CPPN genomes, such as probabilities for mutating node
  biases and activation functions, and the available activation functions for
  hidden and output nodes.

- **Factory Functions (`createGenome`, `createNode`, `createPhenotype`,
  `createPopulation`)**: These functions are responsible for instantiating the
  various components of the CPPN algorithm with their specific CPPN
  implementations.

## Genome Options

`CPPNGenomeOptions` extends `GenomeOptions` and `CPPNNodeOptions`. The defaults
are tuned for both pure neuroevolution and backprop/Lamarckian training -- no
separate backprop-specific options are needed.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `mutateHiddenBiasProbability` | `number` | `0.8` | Probability of mutating a hidden node's bias during mutation |
| `mutateHiddenBiasSize` | `number` | `0.03` | Maximum perturbation size for hidden node bias mutation |
| `mutateHiddenActivationProbability` | `number` | `0.1` | Probability of reassigning a hidden node's activation function |
| `mutateOutputBiasProbability` | `number` | `0.8` | Probability of mutating an output node's bias during mutation |
| `mutateOutputBiasSize` | `number` | `0.03` | Maximum perturbation size for output node bias mutation |
| `mutateOutputActivationProbability` | `number` | `0.1` | Probability of reassigning an output node's activation function |
| `padMissingOutputs` | `boolean` | `false` | Whether to pad missing output nodes during genome creation |
| `hiddenActivations` | `Activation[]` | 21 differentiable functions | Pool of activation functions available for hidden nodes |
| `outputActivations` | `Activation[]` | Same 21 scalar functions as hidden nodes | Pool of activation functions available for independent output channels |

Bias mutation probabilities default to `0.8`, meaning CPPN biases are actively
evolved. The bias mutation itself is performed by `CoreGenome.mutateNodeBias()`,
which runs at the end of every `mutate()` call. The CPPN override of `mutate()`
only adds activation-function mutation on top of the base behavior.

### Activation Pools

Hidden activations include 21 differentiable functions safe for backpropagation:
None, Linear, ReLU, LeakyReLU, ELU, Sigmoid, Swish, HardSigmoid, Tanh,
HardTanh, Gaussian, OffsetGaussian, GELU, Sine, Cos, Square, Softsign, Exp,
ClippedExp, Softplus, and Mish. Step and Abs are excluded because they are not
differentiable. Softmax is excluded from hidden activations because it requires
multi-output Jacobian handling that only applies to output groups.

Output activations use the same 21 scalar functions. Softmax is intentionally
excluded because CPPN generator channels are independent and CPPN phenotypes do
not define vector output groups.

## Backprop and Lamarckian Training

CPPN biases are always writable during Lamarckian training. When
`writeBackWeights` is called on `CPPNAlgorithm`, trained weight and bias deltas
from a `TrainableExecutor` are applied directly back to the CPPN genome's links
and nodes. Because CPPN defaults already set bias mutation probability to `0.8`
and include only differentiable activations, no special configuration is needed
to use CPPNs in a backprop pipeline.

The `trainableBiases` flag (from `Phenotype`) defaults to `true`, so biases are
included in gradient updates during training. Combined with the evolutionary
bias mutation, this gives CPPNs two complementary paths for bias optimization:
gradient-based refinement and evolutionary exploration.

## Usage

To run the CPPN algorithm, you typically call the `cppn` function, providing it
with the necessary factories and options. This function will then manage the
evolutionary process and return the best-performing genome found.

```typescript
import { defaultNEATConfigOptions } from "@neat-evolution/core";
import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
} from "@neat-evolution/dataset-environment";
import { createEvaluator } from "@neat-evolution/evaluator";
import {
  createReproducer,
  defaultEvolutionOptions,
  defaultPopulationOptions,
} from "@neat-evolution/evolution";

import {
  cppn,
  CPPNAlgorithm,
  defaultCPPNGenomeOptions,
} from "@neat-evolution/cppn";

async function runCppyExample() {
  // 1. Setup the environment (e.g., a dataset environment)
  const datasetOptions = {
    ...defaultDatasetOptions,
    dataset: "./path/to/your/dataset.txt",
  };
  const dataset = await loadDataset(datasetOptions);
  const environment = new DatasetEnvironment(dataset);

  // 2. Create an evaluator
  const evaluator = createEvaluator(CPPNAlgorithm, environment, null);

  // 3. Define evolution options
  const evolutionOptions = { ...defaultEvolutionOptions, iterations: 100 };

  // 4. Define NEAT-specific configuration (used by CPPN as well)
  const neatConfigOptions = { ...defaultNEATConfigOptions };

  // 5. Define population options
  const populationOptions = { ...defaultPopulationOptions };

  // 6. Define CPPN genome options
  const cppnGenomeOptions = { ...defaultCPPNGenomeOptions };

  // 7. Run the CPPN algorithm
  const bestGenome = await cppn(
    createReproducer,
    evaluator,
    evolutionOptions,
    neatConfigOptions,
    populationOptions,
    cppnGenomeOptions,
  );

  console.log("Best CPPN genome found:", bestGenome);
}

runCppyExample();
```

## License

This package is licensed under the MIT License. See the [LICENSE](../../LICENSE)
file for details.
