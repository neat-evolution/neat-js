# @neat-evolution/cppn

Evolves networks where each node chooses its own activation function, for patterns or standalone
tasks.

Install this package when you want to evolve repeating or symmetric pattern generators, or small
standalone networks with mixed activations per node. Most users get it indirectly through HyperNEAT,
ES-HyperNEAT, or DES-HyperNEAT. Compare all five algorithms in the
[root README](../../README.md#which-algorithm-to-pick).

The method is from
[Compositional pattern producing networks: A novel abstraction of development](https://doi.org/10.1007/s10710-007-9028-8)
by Kenneth O. Stanley (2007).

## Install

```sh
npm install @neat-evolution/cppn @neat-evolution/core @neat-evolution/evolution-session @neat-evolution/environment
```

Configure the GitHub Packages registry and token first; see [Install](../../README.md#install).

## What it evolves

A Compositional Pattern Producing Network (CPPN) evolves topology, link weights, node biases, and a
per-node `activation` function chosen from a pool of scalar functions (such as sine, Gaussian, tanh,
and ReLU). Mixed activations let a small network represent repeating, symmetric, and smooth
patterns.

## Quick start

Pass `CPPNAlgorithm` to `EvolutionSession` with an environment like the 2-input XOR
`createEnvironment()` in the [root README](../../README.md#quick-start):

```ts
// main.ts
import { Activation } from '@neat-evolution/core'
import { CPPNAlgorithm } from '@neat-evolution/cppn'
import { championExecutor, EvolutionSession } from '@neat-evolution/evolution-session'

import { createEnvironment } from './environment.ts'

const session = new EvolutionSession({
  algorithm: CPPNAlgorithm,
  environment: createEnvironment(),
  genomeOptions: { standaloneOutputActivation: Activation.Sigmoid },
})
await session.evolve({ generations: 20 })

const best = session.checkpoint?.best
if (best != null) {
  console.log(best.fitness, championExecutor(CPPNAlgorithm, best).forward([1, 0]))
}
```

This runs inline in one thread. To use worker threads, add the worker file shown in the
[evolution-session README](../evolution-session/README.md).

## Options

CPPN adds these `genomeOptions` settings:

- `hiddenActivations` and `outputActivations`: the functions that nodes can choose from. By default these
  are eight: `Tanh`, `Sigmoid`, `ReLU`, `Gaussian`, `Sine`, `Cos`, `Abs`, and `Square`.
- `mutateHiddenActivationProbability` and `mutateOutputActivationProbability`: chance of reassigning
  a hidden or output node's activation.
- `standaloneOutputActivation`: fixes output activations (for classifiers or standalone tasks)
  instead of evolving them.

It also adds hidden nodes three times as often as NEAT: `config.neat.addNodeProbability` is `0.1`. Only
hidden nodes make a CPPN more than NEAT.

Bias mutation is controlled by `config.neat` (not `genomeOptions`). See
[Settings](../../docs/settings.md) for all defaults, ranges, and what to tune first.

## How this version differs

- **Scalar output pool:** softmax is excluded from the default output pool because CPPN output
  channels are independent signals rather than coupled class probabilities. Use
  `standaloneOutputActivation` when evolving a standalone classifier that needs fixed output
  activations.
- **Built on `core`, not `NEATGenome`:** `CPPNGenome` extends `CoreGenome` and `CPPNNode` extends
  `CoreNode`. Only config, state, and link helpers come from `@neat-evolution/neat`. Input nodes
  always use activation `None`.

## License

MIT. See [LICENSE](../../LICENSE).
