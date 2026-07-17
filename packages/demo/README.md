# @neat-evolution/demo

This package provides a comprehensive demonstration of the various NEAT
(NeuroEvolution of Augmenting Topologies) algorithms implemented within the
`neat-js` monorepo. It showcases how different NEAT variations (NEAT, CPPN,
HyperNEAT, ES-HyperNEAT, DES-HyperNEAT) can be applied to a dataset environment,
specifically using the Iris dataset. The demo illustrates both vanilla
(single-threaded) and worker-based (multi-threaded) evaluation strategies.

## Project 05a Integration Oracles

Iris is the supervised backprop integration example. It supports both
Baldwinian lifetime training without writeback and Lamarckian training with
writeback across all five built-in algorithm families.

```sh
yarn workspace @neat-evolution/demo iris-backprop \
  --algorithm all --inheritance lamarckian \
  --epochs 5 --lr 0.01 --iterations 50
```

CartPole-v1 is the portable control standard candle. The default smoke preset
runs the five-family matrix across vanilla evolution, teacher-assisted
backpropagation B/L, and PPO B/L. It reports both lifetime selection fitness and
the rebuilt inherited policy's no-learning return.

```sh
yarn workspace @neat-evolution/demo cartpole \
  --algorithm all --mode all --preset smoke --strict

yarn workspace @neat-evolution/demo cartpole \
  --algorithm NEAT --mode ppo-lamarckian --preset benchmark --strict
```

The `backprop-*` CartPole modes are explicitly supervised behavior-cloning
controls using an environment-provided teacher action. PPO is the reward-driven
learner. Direct CPPN PPO is reported as unsupported because raw CPPN output
channels do not satisfy PPO's grouped Softmax policy plus value-head contract.
See [Project 05a](../../docs/projects/05a/README.md) for the capability matrix,
baseline record, tournament decision, and known blockers.

## Experimental Step Demos

The maintained RL demo surface now includes two step environments:

- `bandit`: the lightweight regression path
- `control`: a delayed-reward control task used to prove temporal credit
  assignment

- Vanilla NEAT acts as the control path via `evaluate(executor, context)`.
- Step AC/QL/DQL/A2C/PPO agents are injected through the task's `createAgent`
  runtime option.
- The CLI compares vanilla, Lamarckian, and Darwinian variants on one runtime
  seam.

### Command

```sh
yarn workspace @neat-evolution/demo step \\
  [--algorithm actor-critic|n-step-actor-critic|q-learning|dql|a2c|ppo] \\
  [--environment bandit|control] \\
  [--iterations N] [--seconds N] [--lr N] [--threads N] \\
  [--seed phase11-step-demo|--no-seed] [--entropy 0.01]
```

Key options:

- `--algorithm <name>`: selects the maintained step learner.
- `--environment <bandit|control>`: selects the proving environment.
- `--seed <label>`: seeds NEAT's global RNG. Use `--no-seed` for stochastic runs.
- `--entropy <value>`: sets the entropy coefficient for actor-critic-family learners.

The script logs the variant configuration, the generation-by-generation fitness
table, and a comparison summary that states what was held constant and what
changed for each pair.

The `control` environment is the important proof task for advanced learners:
it has delayed sparse reward, explicit truncation/termination behavior, and
meaningful bootstrap pressure. The `bandit` environment remains the quick
regression path.

> The sections below describe the dataset demos (NEAT / CPPN / HyperNEAT on
> Iris). They remain available for completeness but are separate from the
> maintained step RL demo surface.

## Purpose

The primary purpose of the `@neat-evolution/demo` package is to:

- **Illustrate Usage:** Provide concrete examples of how to integrate and
  utilize the core NEAT-related packages.
- **Compare Algorithms:** Allow for easy switching and comparison between
  different NEAT algorithms.
- **Demonstrate Evaluation Strategies:** Showcase both synchronous and
  asynchronous (worker-based) evaluation methods.
- **Serve as a Reference:** Act as a working example for developers looking to
  implement their own NEAT-based solutions using the `neat-js` ecosystem.

## How it Fits into the Ecosystem

The `demo` package acts as an orchestrator, bringing together several key
packages from the `neat-js` monorepo:

- **`@neat-evolution/core`**: Provides fundamental NEAT configuration options.
- **`@neat-evolution/cppn`**: Used for the CPPN algorithm demonstration.
- **`@neat-evolution/dataset-environment`**: Manages the dataset (e.g., Iris)
  used for training and evaluation.
- **`@neat-evolution/des-hyperneat`**: Demonstrates the DES-HyperNEAT algorithm.
- **`@neat-evolution/es-hyperneat`**: Demonstrates the ES-HyperNEAT algorithm.
- **`@neat-evolution/evaluator`**: Provides the base evaluator interface.
- **`@neat-evolution/evolution`**: Manages the evolutionary process, including
  population and reproduction.
- **`@neat-evolution/hyperneat`**: Demonstrates the HyperNEAT algorithm.
- **`@neat-evolution/neat`**: Demonstrates the foundational NEAT algorithm.
- **`@neat-evolution/executor`**: Used by the vanilla evaluator for executing
  tasks.
- **`@neat-evolution/worker-evaluator`**: Provides a multi-threaded evaluator
  for improved performance.
- **`@neat-evolution/worker-reproducer`**: Provides a multi-threaded reproducer.
- **`@neat-evolution/worker-runtime`**: Provides worker concurrency and hardware
  concurrency detection.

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
yarn add @neat-evolution/demo
```

### npm

Create a `.npmrc` file in your project root:

```
@neat-evolution:registry=https://npm.pkg.github.com
```

Then install:

```sh
npm install @neat-evolution/demo
```

This package also requires several peer dependencies to function correctly.
Ensure you have installed the necessary `@neat-evolution` packages as described
in the main repository `README.md`.

## Usage

The `demo` package is primarily designed for demonstration and testing purposes.
It's not intended for direct consumption as a library in typical applications,
but rather as a reference for how to build your own NEAT-powered solutions.

### Running the Demo

The demo can be run in two main modes:

1. **Vanilla (Single-threaded) Evaluation:** This mode uses a single thread for
   evaluation.

   ```sh
   node path/to/node_modules/@neat-evolution/demo/dist/esm/vanilla.js
   ```

2. **Worker (Multi-threaded) Evaluation:** This mode leverages worker threads
   for parallel evaluation, which can significantly speed up the evolutionary
   process for complex tasks.

   ```sh
   node path/to/node_modules/@neat-evolution/demo/dist/esm/worker.js
   ```

### Customizing the Demo

The `demo.ts` file allows you to switch between different NEAT algorithms by
modifying the `method` export. For example, to run the NEAT algorithm:

```typescript
export const method = Methods.NEAT; // Change from Methods.DES_HyperNEAT
```

You can also adjust `evolutionOptions` and `datasetOptions` within `demo.ts` to
experiment with different parameters for the evolutionary process and dataset
handling.

## Example Code Structure

The core logic resides in `demo.ts`, which orchestrates the chosen NEAT
algorithm with a specified environment and evaluation strategy.

- **`demo.ts`**: Contains the main `demo` function that sets up the environment,
  evolution options, and calls the appropriate NEAT algorithm based on the
  `method` variable. It imports and utilizes various components from other
  `@neat-evolution` packages.
- **`vanilla.ts`**: Sets up a single-threaded evaluator and reproducer, then
  calls the `demo` function.
- **`worker.ts`**: Configures a multi-threaded evaluator and reproducer using
  `worker-evaluator` and `worker-reproducer`, then calls the `demo` function. It
  also handles the termination of worker threads.

## License

This package is licensed under the MIT License. See the [LICENSE](../../LICENSE)
file for details.
