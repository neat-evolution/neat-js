# @neat-evolution/demo

This private workspace contains the maintained examples, integration oracles,
benchmarks, and profiling tools for the `neat-js` monorepo. It is not a public
library package. Canonical NEAT on CartPole-v1 is the primary end-to-end demo;
Iris and the algorithm/learner matrices provide narrower integration evidence.

## Project 05a Integration Oracles

Iris is the supervised backprop integration example. It supports both
Baldwinian lifetime training without writeback and Lamarckian training with
writeback across all five built-in algorithm families.

```sh
yarn workspace @neat-evolution/demo iris-backprop \
  --algorithm all --inheritance lamarckian \
  --epochs 5 --lr 0.01 --iterations 50
```

CartPole-v1 is the portable control standard candle. The smoke preset checks
basic wiring, the audit preset runs a bounded indirect-learning diagnostic, and
the benchmark preset measures efficacy for one selected case. Audit and
benchmark are intentionally harder than ordinary v1: they combine wide initial
states with dense stability fitness while reporting the unmodified v1 return
separately.

```sh
yarn workspace @neat-evolution/demo cartpole:acceptance

yarn workspace @neat-evolution/demo cartpole \
  --algorithm all --mode all --preset smoke --strict

yarn workspace @neat-evolution/demo cartpole:audit

yarn workspace @neat-evolution/demo cartpole:hyperneat-audit

yarn workspace @neat-evolution/demo cartpole \
  --algorithm NEAT --mode vanilla --preset benchmark --strict
```

Each benchmark generation evaluates every genome on the same 100 procedurally
generated starts; the shared minibatch changes on the next generation. The
normalized generation fitness is the evolutionary objective and the early-stop
signal; stability training stops at `0.925`. A fixed, disjoint 1,000-start test
set is evaluated once after training and never influences selection or
stopping. Final robust solving requires at least `0.900` stability fitness,
`0.985` wide-start survival, and `1.000` ordinary v1 survival.

Learner modes separate adaptation from selection scoring. Each phenotype first
learns on the generation's shared adaptation minibatch, then its final executor
is frozen and evaluated on a second, disjoint shared minibatch. That frozen
post-adaptation score is the fitness used by evolution. Baldwinian evaluation
then discards the learned parameters; Lamarckian evaluation writes back the
same parameters that were scored. This prevents the reward accumulated while a
policy is still changing from being mistaken for the quality of its final
phenotype. Vanilla mode needs only the selection minibatch.

Stability fitness retains a one-point maximum per surviving step and subtracts
normalized costs for pole angle (60%), cart position (20%), angular velocity
(10%), and cart velocity (10%). This gives PPO and evolution dense attribution
without relabeling the result as Gymnasium reward. There is no official
CartPole-v2; the ordinary v1 physics and score remain visible as the
compatibility result.

The six-seed acceptance gate requires at least five robust test solves, mean
test stability of at least `0.900`, and at least `0.200` over every matched
random-action control. It accepts `--json` for a machine-readable report. The
benchmark can be adjusted with `--episodes`, `--test-episodes`, `--fitness`,
`--starts`, `--steps`, `--threads`, `--tasks`, and the population/generation
options.

The audit preset is deliberately small: `cartpole:audit` selects HyperNEAT,
ES-HyperNEAT, and DES-HyperNEAT and runs eight organisms, 50 priming passes,
eight shared starts, two evolved generations, and 100 final starts. It is a
route, synchronization, and rough-cost diagnostic—not an efficacy claim. It is
the appropriate first command for indirect learners because it exposes unsafe
CPPN topology-boundary crossings without launching the full 100-by-100
benchmark matrix. It is strict and currently exits nonzero for the documented
DES-HyperNEAT synchronization failures.

`cartpole:hyperneat-audit` is the focused green lane. It runs all five
HyperNEAT modes for five fixed generations and reports learner update/sample
counts, frozen post-adaptation fitness, inherited-policy test fitness, and wall
time. A Baldwinian inherited test intentionally removes lifetime learning; it
is a retention diagnostic, while its generation fitness measures the final
adapted policy. The bounded workload distinguishes Baldwinian lifetime learning
from Lamarckian inheritance without pretending to be a full multi-seed efficacy
claim.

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
- Experimental AC/QL/DQN/A2C and beta PPO agents are injected through the task's `createAgent`
  runtime option.
- The CLI compares vanilla, Lamarckian, and Darwinian variants on one runtime
  seam.

### Command

```sh
yarn workspace @neat-evolution/demo step \\
  [--algorithm actor-critic|n-step-actor-critic|q-learning|dqn|a2c|ppo] \\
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

## Workspace setup

Install and build from the repository root. The demo workspace is private and
is intentionally excluded from the public-package distribution gate.

```sh
yarn install --immutable
yarn build --filter=@neat-evolution/demo...
```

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
