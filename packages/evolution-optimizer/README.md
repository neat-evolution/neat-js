# @neat-evolution/evolution-optimizer

Zero-dependency, deterministic continuous black-box optimizers for neuroevolution and policy
search. All four optimizers share one `ContinuousOptimizer` ask-tell interface, maximize fitness
(higher is better), never call `Math.random()`, and support JSON-safe checkpoint serialization.

## Install

```sh
npm install @neat-evolution/evolution-optimizer
```

Configure the GitHub Packages registry and token first; see [Install](../../README.md#install).

## Comparing the four optimizers

| Optimizer       | Method                                          | Exploration                         | Update rule                        | Best for                                                   |
| --------------- | ----------------------------------------------- | ----------------------------------- | ---------------------------------- | ---------------------------------------------------------- |
| `SNES`          | Separable Natural Evolution Strategies          | Per-dimension adaptive `sigma`      | Rank-based natural gradient        | **Default for noisy RL & games**; scales linearly in `dim` |
| `AntitheticES`  | OpenAI-ES with mirror pairs `mean ± sigma * ε`  | Scalar `sigma` (optional decay)     | Centered ranks + Adam ascent       | Large parallel rollouts where low gradient variance helps  |
| `PGPE`          | Policy Gradients with Parameter-based Exploration | Per-dimension adaptive `sigma`    | Centered ranks + ClipUp (momentum) | Continuous control with smooth policy landscapes           |
| `CMAES`         | Covariance Matrix Adaptation ES                 | Full covariance (`dim <= 250`) or separable (`dim > 250`) | Weighted recombination + CSA | Low-to-moderate `dim` with correlated parameters           |

### Choosing one

- Start with **`SNES`** for noisy evaluations (games, stochastic rollouts, short episodes). It adapts
  step size independently per parameter and stays fast for hundreds or thousands of weights.
- Use **`AntitheticES`** when you can evaluate an even batch size and want mirror-pair variance
  reduction with familiar Adam hyperparameters (`learningRate`, `beta1`, `beta2`, `weightDecay`).
- Use **`PGPE`** when you want mirror-pair sampling combined with per-dimension `sigma` adaptation
  and bounded step speed via ClipUp (`meanRate`, `maxSpeed`, `momentum`).
- Use **`CMAES`** when `dim <= 250` and parameters are strongly coupled (ill-conditioned valleys or
  rotated objectives). Above `fullCovarianceMaxDim` (default `250`), it automatically switches to
  separable `sep-CMA-ES` so memory and runtime stay `O(dim)`.

## Usage

All optimizers accept any RNG implementing `{ genGaussian(): number }`, which is satisfied directly
by `createRNG(seed)` from `@neat-evolution/utils`.

```ts
import { fromState, SNES } from '@neat-evolution/evolution-optimizer'
import { createRNG } from '@neat-evolution/utils'

const rng = createRNG('seed-1')
const optimizer = new SNES({ dim: 8, initialSigma: 0.5 })

for (let step = 0; step < 50; step++) {
  const candidates = optimizer.ask(16, rng.derive(`step:${step}`))
  const fitnesses = candidates.map((w) => -w.reduce((sum, x) => sum + x * x, 0))
  optimizer.tell(fitnesses)
}

console.log(optimizer.step, optimizer.bestFitness, optimizer.best)

// Checkpoint round-trip (JSON-safe)
const saved = JSON.parse(JSON.stringify(optimizer.toState()))
const restored = fromState(saved)
```

### Mirror-pair optimizers (`AntitheticES`, `PGPE`)

`AntitheticES.ask(count, rng)` and `PGPE.ask(count, rng)` require an even `count >= 2` and emit
symmetric pairs around `mean`: candidate `2k` is `mean + delta`, and candidate `2k + 1` is
`mean - delta`.

### `CMAES` automatic fallback

```ts
import { CMAES } from '@neat-evolution/evolution-optimizer'

const small = new CMAES({ dim: 32 }) // small.mode === 'full'
const large = new CMAES({ dim: 300 }) // large.mode === 'separable'
const forced = new CMAES({ dim: 32, separable: true }) // forced.mode === 'separable'
```

## Pairing with dead-link pruning and worker sessions

This package stays zero-dependency. To run any optimizer across a worker pool over a champion
genome (keeping mirror pairs `(2i, 2i+1)` together for Common Random Numbers and persisting
`toState()` across lessons), use `OptimizerSession` or `evaluateOptimizerStep` from
`@neat-evolution/evolution-session`.

To trim weak weights and orphaned hidden nodes before or after polishing, use `pruneLinkWeights`
or `pruneGenome` from `@neat-evolution/core`.

## License

MIT. See [LICENSE](../../LICENSE).
