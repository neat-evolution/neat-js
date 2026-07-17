# @neat-evolution/rl-core

Step-based reinforcement learning framework for the neat-js ecosystem.

## Purpose

- Provide step-based RL agent contracts and implementations
- Implement trajectory collection, replay buffers, and TD utilities
- Provide a supported PPO path plus experimental Q-learning, Actor-Critic,
  A2C, and DQN implementations
- Integrate with `@neat-evolution/executor`'s `TrainableExecutor` for gradient-based learning

## How it Fits

- **`@neat-evolution/executor`** — uses `TrainableExecutor` for gradient computation and weight updates. `createSnapshot()` for frozen evaluation copies.
- **`@neat-evolution/core`** — phenotypes and activations
- Apps and environments implement step-based interaction; `rl-core` provides the learners.

## Key Components

### Step Agents

Factory functions that create step agents from an `Executor` (or `TrainableExecutor` for learning agents):

- `createVanillaStepAgent` — baseline forward-only agent, no learning
- `createActorCriticStepAgent` — experimental one-step TD actor-critic
- `createA2CStepAgent` — experimental n-step advantage actor-critic
- `createPPOStepAgent` — clipped surrogate objective with trajectory batches
- `createBehaviorCloningStepAgent` — online supervised control from explicit
  integer teacher actions
- `createQLearningStepAgent` — experimental tabular TD Q-learning
- `createDeepQLearningStepAgent` — experimental neural network Q-function with replay buffer

Supported implementations live under `src/features/step-agent/`. The core
protocol is separate from each promoted learner feature. Reusable numerical
primitives stay as sibling features, while experimental learners remain in
provisional directories until they satisfy the supported lifecycle and
correctness contract.

PPO is divided into a lifecycle coordinator, trainer, configuration boundary,
serialized-state validation, public types, and worker plugin. No single module
combines environment state, objective evaluation, optimizer control, metrics,
and restore validation.

### Trajectory and Replay

- `TrajectoryBatchCollector` — collects transitions into trajectory batches for policy gradient methods
- `StepRolloutBuffer` — manages rollout segments for on-policy learners
- `ReplayBuffer` — experience replay for off-policy learners (DQN)

### TD Utilities

- `computeDiscountedReturns` — standard discounted return computation
- `computeNStepReturns` — n-step bootstrapped returns
- `computeAdvantages` — advantage estimation for actor-critic methods

### Policy Gradient

- `actionLogProbabilities` — log-probability computation for discrete action spaces
- `computeActorCriticGradients` — gradient computation for actor-critic architectures
- `computePPOPolicyGradient` — clipped joint-ratio PPO policy derivatives

### PPO contract

PPO supports one-hot categorical actions and factored multi-discrete actions.
Policy outputs must be Softmax probabilities followed by one Linear value
output. For multi-discrete policies, preserve every categorical boundary in
the phenotype's explicit output activation groups.

- For a single categorical policy, use
  `policy: { kind: 'categorical', categories }`.
- For a factored policy, use
  `policy: { kind: 'multi-categorical', factors }`. For example, factors
  `[2, 2, 3]` produce seven policy outputs plus the value output.
- `discountFactor` and `gaeLambda` must be in `[0, 1]`.
- `optimizer` is an explicit SGD or Adam configuration with a constant or
  linear learning-rate schedule. `clipRange`, `entropyCoefficient`, and
  `valueLossCoefficient` must be finite and non-negative.
- `minibatchSize`, `epochs`, fixed `rolloutLength`, `batchTransitions`, and
  `minRolloutLength` must be positive integers. A fixed `minRolloutLength`
  cannot exceed `rolloutLength`.

PPO keeps rollout action probabilities immutable across epochs, evaluates the
current policy for each update, uses one joint likelihood ratio for a factored
action, and applies one averaged gradient update per actual minibatch size.
Terminated transitions do not bootstrap. Time-limit truncations bootstrap from
their final next state but stop GAE recursion at the episode boundary.

Environments must call `StepAgent.finalize()` after their last episode. Worker
plugins also schedule finalization as an evaluation safety net, before
Lamarckian writeback. Repeated finalization is safe; finalizing with an open
step throws.

PPO and behavior cloning keep optimizer state across minibatches within one
organism evaluation and emit typed learner-update metrics. PPO additionally
supports exact learner-state continuation at safe step boundaries. Optimizer
moments are not inherited with Lamarckian parameters.

PPO supports target-KL early stopping, optional clipped value loss, constant or
linear clip schedules, observation normalization, reward normalization, and
exact learner-state continuation. Continuous/Gaussian policies remain out of
scope.

## Learner Matrix

| Learner | Maturity | Type | Key Feature |
|---------|----------|------|-------------|
| Vanilla | Supported | Baseline | No learning, forward-only |
| Behavior Cloning | Supported | Supervised baseline | One-step backprop toward an environment-provided teacher action |
| Q-Learning | Experimental | Value-based | Tabular TD updates |
| Deep Q-Learning (DQN) | Experimental | Value-based | Neural network Q-function with replay buffer |
| Actor-Critic | Experimental | Policy gradient | One-step TD actor-critic |
| A2C | Experimental | Policy gradient | N-step advantage actor-critic |
| PPO | Supported | Policy gradient | Clipped surrogate objective with trajectory batches |

## Plugin Entry Points

Each learner is available as a subpath export that provides a
`StepAgentFactory`-compatible `createStepAgent` function. These are designed to
be referenced by module specifier for worker-hydratable step-agent plugins.

- `@neat-evolution/rl-core/experimental/actor-critic` — one-step actor-critic
  factory
- `@neat-evolution/rl-core/experimental/q-learning` — tabular Q-learning
  factory
- `@neat-evolution/rl-core/experimental/dqn` — deep Q-learning factory
- `@neat-evolution/rl-core/experimental/a2c` — A2C factory
- `@neat-evolution/rl-core/ppo` — PPO factory
- `@neat-evolution/rl-core/behavior-cloning` — supervised online backprop
  factory; this is not a reward-learning algorithm

## Key Boundaries

- `rl-core` owns RL math, trajectory/replay state, and step-agent algorithms.
- `executor` owns trainable execution and frozen snapshots via `TrainableExecutor.createSnapshot()`.
- Applications own environment-specific observations, rewards, action
  decoding, and evaluation lifecycles.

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
yarn add @neat-evolution/rl-core
```

### npm

Create a `.npmrc` file in your project root:

```
@neat-evolution:registry=https://npm.pkg.github.com
```

Then install:

```sh
npm install @neat-evolution/rl-core
```

## License

This package is licensed under the MIT License. See the [LICENSE](../../LICENSE) file for details.
