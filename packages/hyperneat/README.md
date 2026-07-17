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
  configurations, genomes (which are CPPN genomes), phenotypes, and states. It
  also exposes `applyGenomeUpdate`, which atomically applies a root-CPPN update
  to the expected genome revision.
- **`hyperneat(...)` function**: The main entry point for running the HyperNEAT
  algorithm. It takes a `ReproducerFactory`, an `Evaluator`, `EvolutionOptions`,
  `NEATConfigOptions`, `PopulationOptions`, and `HyperNEATGenomeOptions` to set
  up and execute the evolutionary process. Note that the "genome" being evolved
  here is actually a CPPN genome.
- **`HyperNEATGenomeOptions` and `defaultHyperNEATGenomeOptions`**: Define
  configurable parameters specific to HyperNEAT, such as the structure of the
  substrate, how the CPPN maps to it, and the optional `cppnLearningRate` for
  independent CPPN training rate tuning.
- **`Substrate`**: Represents the fixed-topology neural network whose
  connections and biases are determined by the CPPN. It defines the input,
  hidden, and output layers, and how the CPPN is queried to establish
  connections, weights, and biases.
- **`Point` and `PointKey`**: Types and utility functions for representing 2D
  coordinates on the substrate and converting them to unique string keys.
- **`SubstrateAction`**: Defines actions that can be performed on the substrate,
  such as activating a node or creating a link, along with their spatial
  coordinates.

## Genome Options

`HyperNEATGenomeOptions` extends both `GenomeOptions` and `CPPNGenomeOptions`,
inheriting all CPPN bias/activation mutation settings plus adding
substrate-specific configuration.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `weightThreshold` | `number` | `0.1` | Minimum absolute CPPN output weight to create a substrate link |
| `hiddenActivation` | `Activation` | `None` | Activation function for substrate hidden nodes |
| `outputActivation` | `OutputActivationSpec` | `Softmax` | Activation function (or spec) for substrate output nodes |
| `inputConfig` | `IOConfig` | `'line'` | Layout of substrate input nodes (`'line'` or `Point[]`) |
| `outputConfig` | `IOConfig` | `'line'` | Layout of substrate output nodes (`'line'` or `Point[]`) |
| `hiddenLayerSizes` | `number[]` | `[4, 4]` | Number of nodes per substrate hidden layer |
| `hiddenLayers` | `Point[][] \| null` | `null` | Explicit hidden layer coordinates (overrides `hiddenLayerSizes`) |
| `resolution` | `number` | `1048576` | Coordinate resolution for ES-HyperNEAT quadtree subdivision |
| `cppnLearningRate` | `number \| undefined` | `undefined` | Multiplier applied to the optimizer/executor learning rate at the CPPN boundary |
| `initConfig` | `InitConfig \| undefined` | `undefined` | Captured from environment description at population creation |

All `CPPNGenomeOptions` fields (bias mutation probabilities, activation pools,
etc.) are also available and use the same defaults. See the
`@neat-evolution/cppn` README for details.

## Lamarckian Training

With `enableBackprop: true`, HyperNEAT phenotypes declare indirect parameter
ownership and install a transactional root-CPPN adapter. Substrate gradients
are reduced to stable root-CPPN parameter IDs, and every successful update
regenerates the live substrate from the CPPN.

### How it works

1. **Substrate forward pass.** The substrate executor runs a forward pass using
   weights and biases produced by the CPPN. The substrate is a standard
   feedforward network built from `PhenotypeAction` entries.

2. **Substrate backward pass.** After computing loss, the substrate's
   `TrainableExecutor` runs backpropagation, producing gradients for each
   substrate weight and bias. These gradients are collected into a
   `Float64Array` indexed by the phenotype action index.

3. **Owned-gradient reduction.** The indirect adapter replays each coordinate
   query through the CPPN. For every link coordinate
   `(x0, y0, x1, y1)`, it runs a CPPN forward pass and then accumulates the
   weight gradient into the CPPN's first output. For every node coordinate
   `(x, y)`, it accumulates the bias gradient into the CPPN's second output.
   Gradients are accumulated (not applied individually) so the CPPN receives
   one coherent update across all coordinates.

4. **Gradient averaging.** The effective CPPN update is scaled by
   `1 / coordinateCount` (the total number of link + node coordinates). This
   ensures the CPPN training rate is independent of substrate size.
   `cppnLearningRate` is an additional multiplier, so it has the same meaning
   whether updates come directly from `backward()` or through an optimizer.

5. **Topology-constrained synchronization.** Backpropagation is continuous
   optimization inside the substrate topology expressed at the start of the
   lifetime. The adapter checks the complete expressed/unexpressed link mask.
   If a proposal crosses a weight-expression threshold, it transactionally
   halves the step until the mask is preserved; a direction with no nonzero
   feasible step becomes an identity update. Evolution, not backpropagation,
   owns discrete structural change.

6. **Exact inheritance.** Expressed weights and node biases are regenerated
   directly from the accepted CPPN after every update. Baldwinian evaluation
   discards that lifetime state. Lamarckian finalization creates one stable
   root-owner update and performs one full clone/rebuild comparison before the
   evaluation transaction commits it. The inherited phenotype is therefore
   exactly the phenotype that earned fitness.

### `cppnLearningRate`

By default, the adapter uses the optimizer/executor update unchanged before
coordinate-count averaging. Setting `cppnLearningRate` multiplies that update.
For example, `0.1` makes generator learning ten times smaller. A multiplier is
used instead of an absolute override because optimizer-owned gradients already
contain SGD/Adam learning-rate and moment transformations. This gives the field
one consistent meaning on both direct `backward()` and optimizer paths.

## Usage

To run the HyperNEAT algorithm, you typically call the `hyperneat` function,
providing it with the necessary factories and options. This function will then
manage the evolutionary process of CPPN genomes, which in turn design the
substrate networks.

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
  defaultHyperNEATGenomeOptions,
  hyperneat,
  HyperNEATAlgorithm,
} from "@neat-evolution/hyperneat";

async function runHyperNEATExample() {
  // 1. Setup the environment (e.g., a dataset environment)
  const datasetOptions = {
    ...defaultDatasetOptions,
    dataset: "./path/to/your/dataset.txt",
  };
  const dataset = await loadDataset(datasetOptions);
  const environment = new DatasetEnvironment(dataset);

  // 2. Create an evaluator
  const evaluator = createEvaluator(HyperNEATAlgorithm, environment, null);

  // 3. Define evolution options
  const evolutionOptions = { ...defaultEvolutionOptions, iterations: 100 };

  // 4. Define NEAT-specific configuration (used by HyperNEAT as well)
  const neatConfigOptions = { ...defaultNEATConfigOptions };

  // 5. Define population options
  const populationOptions = { ...defaultPopulationOptions };

  // 6. Define HyperNEAT genome options (these will configure the substrate)
  const hyperNEATGenomeOptions = { ...defaultHyperNEATGenomeOptions };

  // 7. Run the HyperNEAT algorithm
  const bestCPPNGenome = await hyperneat(
    createReproducer,
    evaluator,
    evolutionOptions,
    neatConfigOptions,
    populationOptions,
    hyperNEATGenomeOptions,
  );

  console.log("Best CPPN genome found for HyperNEAT:", bestCPPNGenome);
}

runHyperNEATExample();
```

## License

This package is licensed under the MIT License. See the [LICENSE](../../LICENSE)
file for details.
