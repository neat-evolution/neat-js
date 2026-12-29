# Recipes

Practical patterns for getting the most out of `neat-js` across tabular datasets, control/RL benchmarks,
and long-running games. Every recipe builds on `EvolutionSession` and the built-in presets from
`@neat-evolution/evolution-session`.

## 1. Pick a preset for your workload

The default settings (`populationSize: 120`, `speciesTarget: 6`, `dropoffAge: 30`, `addLink: 0.10`,
`removeLink: 0.03`, `addNode: 0.03`, `removeNode: 0.01`) are a balanced general-purpose starting point.
When you know your workload shape, spread a named preset from `PRESETS` directly into `EvolutionSession`:

```ts
import {
  EvolutionSession,
  PRESETS,
} from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

// Tabular / supervised datasets (Iris, XOR, classification, regression)
const tabular = new EvolutionSession({
  ...PRESETS.tabular,
  algorithm: NEATAlgorithm,
  environment,
  createWorker,
})

// Episodic RL / OpenAI Gym-style control (CartPole, LunarLander, continuous control)
const control = new EvolutionSession({
  ...PRESETS.control,
  algorithm: NEATAlgorithm,
  environment,
  createWorker,
})

// Open-ended games & co-evolution (1,000–100,000+ generations)
const longHorizon = new EvolutionSession({
  ...PRESETS.longHorizon,
  algorithm: CPPNAlgorithm,
  environment,
  createWorker,
})
```

| Preset | Population / Species | Link / Node Add vs Remove | Best for |
| --- | --- | --- | --- |
| Default | `120` / `6` (`dropoffAge: 30`) | `0.10 / 0.03`, `0.03 / 0.01` | General-purpose starting point |
| `PRESETS.tabular` | `100` / `4` (`dropoffAge: 25`) | `0.15 / 0.02`, `0.03 / 0.006` | Small supervised datasets (Iris, XOR, tabular ML) |
| `PRESETS.control` | `120` / `6` (`dropoffAge: 30`) | `0.15 / 0.02`, `0.03 / 0.005` | Gym/RL control tasks with moderate eval budgets |
| `PRESETS.longHorizon` | `160` / `8` (`dropoffAge: 40`) | `0.10 / 0.08`, `0.02 / 0.015` | Multi-thousand-gen games, co-evolution, background browser training |
| `PRESETS.fastConvergence` | `100` / `1` (`dropoffAge: 20`) | `0.20 / 0`, `0.03 / 0` | Short (< 300 gen) greedy hill-climbing; will bloat on long runs |

---

## 2. Choose the right algorithm

- **Start with `NEAT`** when inputs are low-dimensional or unstructured (CartPole, tabular features, simple control).
- **Use `CPPN`** when the control policy benefits from smooth or periodic nonlinearities (`Sin`, `Gaussian`, `Abs`, `Tanh`)
  — for example, steering, aiming, or rhythmic motion. Always set `genomeOptions.standaloneOutputActivation`
  (e.g., `Activation.Sigmoid` for independent buttons or `Activation.Tanh` for continuous steering) so outputs stay bounded.
- **Use `HyperNEAT`, `ES-HyperNEAT`, or `DES-HyperNEAT`** when inputs and outputs have **spatial geometry**
  (grids, rings of sensors, boards, image patches) — **and always supply a substrate** (see Recipe 3).

---

## 3. Wire a spatial substrate for HyperNEAT / ES-HyperNEAT / DES-HyperNEAT

Indirect encodings need coordinates to discover symmetry and locality. Without `inputConfig` and `outputConfig`,
they fall back to a flat 1D line and perform no better than plain NEAT.

Use the layout helpers (`grid`, `ring`, `point`) from `@neat-evolution/environment` or declare `substrate`
on your `EnvironmentDescription`:

```ts
import { DESHyperNEATAlgorithm } from '@neat-evolution/des-hyperneat'
import { grid, ring } from '@neat-evolution/environment'
import { EvolutionSession, PRESETS } from '@neat-evolution/evolution-session'

// Example A: 2D board game (two 3×3 input planes: own marks + opponent marks → 3×3 move plane)
const board = grid(3, 3)
const session = new EvolutionSession({
  ...PRESETS.control,
  algorithm: DESHyperNEATAlgorithm,
  environment,
  genomeOptions: {
    inputConfig: [board, board],
    outputConfig: [board],
  },
})

// Example B: Robot / game ship with 8 radial sensors around a ring
const sensors = ring(8, 0.75)
```

For `HyperNEAT`, try `genomeOptions: { hiddenLayerSizes: [] }` first on tasks that don't require hidden layers —
it is often 2× faster and equally accurate.

---

## 4. Pair continuous optimizers (`SNES`, `AntitheticES`, `PGPE`, `CMAES`) with NEAT/CPPN

NEAT/CPPN excels at **discovering topologies**, while natural evolution strategies (`@neat-evolution/evolution-optimizer`)
excel at **fine-tuning continuous weights** once a good topology exists.

### Choosing an optimizer
- **`SNES` (Separable Natural Evolution Strategies) — default recommendation:** Adapts a separate step size `σᵢ` per
  weight in `O(n)` time. Scales cleanly to 100–2,000+ links and consistently outperforms fixed-step ES on game policies.
- **`AntitheticES`:** Simple mirrored-pair gradient estimator with a single global `σ`. Fast and predictable on small
  networks (< 100 links) or smooth control tasks.
- **`PGPE` (Policy Gradients with Parameter-based Exploration):** Symmetric-rank policy gradients with adaptive `σ`;
  a strong alternative to `SNES` on noisy episodic RL tasks.
- **`CMAES`:** Full covariance matrix (`O(n²)` memory / `O(n³)` update). Best only for small networks (< 60 weights)
  where strong cross-weight correlations matter.

### Recipe A: Two-stage polish (`NEAT/CPPN` → `pruneGenome` → `OptimizerSession`)

Best when you have a fixed training budget and want maximum final skill from a single champion:

```ts
import { pruneGenome } from '@neat-evolution/core'
import { CPPNAlgorithm } from '@neat-evolution/cppn'
import {
  createMirrorPairSchedule,
  EvolutionSession,
  OptimizerSession,
  PRESETS,
} from '@neat-evolution/evolution-session'

// 1. Discover topology with speciated NEAT/CPPN
const neat = new EvolutionSession({
  ...PRESETS.control,
  algorithm: CPPNAlgorithm,
  environment,
  workers,
})
await neat.evolve({ generations: 100 })

// 2. Trim dead/near-zero links once so the optimizer doesn't waste budget on noise
const champion = neat.checkpoint?.champion
if (champion == null) throw new Error('No champion')

// 3. Polish weights with worker-fanned SNES using Common Random Numbers (mirrored pairs)
const polisher = new OptimizerSession({
  algorithm: CPPNAlgorithm,
  champion,
  optimizer: 'SNES',
  populationSize: 20,
  environment,
  schedule: createMirrorPairSchedule({ games: 20 }),
  workers,
})
await polisher.optimize({ steps: 200 })
```

> **Tip:** Always use **Common Random Numbers** (`createMirrorPairSchedule`) so each `μ + σz` and `μ − σz` pair
> faces the exact same random seeds. This cuts variance dramatically in noisy games and RL environments.

### Recipe B: Long-horizon evolution (1,000–100,000+ generations)

If your app trains continuously (for example, background evolution in a browser game):

- **Do NOT freeze NEAT into fixed-topology SNES permanently** if you want topologies to keep growing over thousands
  of generations — use `PRESETS.longHorizon` (`populationSize: 160`, `speciesTarget: 8`, `dropoffAge: 40`, balanced
  `addLink: 0.10 / removeLink: 0.08`, `addNode: 0.02 / removeNode: 0.015`) so speciation and pruning keep NEAT healthy
  indefinitely.
- **Do NOT overwrite the top 20% of a live NEAT population with clones of one SNES-polished hero** on short cycles.
  Cloning a single polished hero collapses species diversity and resets SNES's adapted `σᵢ` before it can converge.
- If you combine live NEAT with a Hero `SNES` sidecar, keep the Hero **non-destructive** (polish a separate copy and
  promote a new NEAT topology into the Hero slot only when it beats the incumbent on a large paired exam by ≥ 10–15%).

---

## 5. Prevent forgetting in competitive / co-evolutionary games

In multi-agent self-play, populations can cycle (forgetting how to beat older strategies while chasing current peers):

1. **Use `ReplayTournament` from `@neat-evolution/tournament-schedule`:** It combines a Hall of Fame
   archive (with MaxSolve-style coverage-utility eviction), `shareCredit` (preserving rare wins),
   `pickReplays` (replaying matches the top quartile lost), and `getChampion()` (nominating the
   `pickChampion` all-rounder as `checkpoint.champion` instead of a brittle 1-match specialist):

```ts
import { EvolutionSession } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'
import {
  rankPlayers,
  ReplayTournament,
} from '@neat-evolution/tournament-schedule'

const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment,
  schedule: new ReplayTournament({
    seats: 2,
    matches: 400,
    maxChampions: 100,
    replayShare: 0.5,
    play: (players, matches) =>
      matches.map((match) => players.map((player) => playMatch(player, match))),
  }),
})
await session.evolve({ generations: 100 })

// Compare champions across generations or populations on a shared Elo scale:
const ratings = rankPlayers(crossGenResults)
```

2. **Use `PRESETS.longHorizon`:** 8 species + balanced link/node deletion keeps multiple distinct playstyles alive
   without bloating network size.
3. **Ramp evaluation games for mature populations:** Start with fewer games per generation for fast early progress,
   then double the games once fitness noise becomes the bottleneck.

---

## 6. Modularity with HyperNEAT `weightThreshold` and opt-in LEO

To encourage sparse, modular substrates (Verbancsics & Stanley, GECCO 2011), configure `weightThreshold`
(in `HyperNEAT`) or opt into `useLeo: true` (in `HyperNEAT`, `ES-HyperNEAT`, or `DES-HyperNEAT`):

```ts
import { HyperNEATAlgorithm } from '@neat-evolution/hyperneat'

const session = new EvolutionSession({
  ...PRESETS.control,
  algorithm: HyperNEATAlgorithm,
  environment,
  genomeOptions: {
    inputConfig: 'line',
    outputConfig: 'line',
    hiddenLayerSizes: [8],
    weightThreshold: 0.15,
    useLeo: true,
    leoThreshold: 0,
  },
})
```

When `useLeo: false` (the default), the CPPN init config and phenotype evaluation are completely unchanged.
When `useLeo: true`, a `Leo` output seeded with a geometric locality bias (`OffsetGaussian` on link length)
gates link expression so local modules form first while long-range connections evolve as needed.

---

## 7. Evolution policies (`PhasedSearch`, `Novelty`, `HallOfFame`)

`@neat-evolution/evolution` exports three lightweight, composable policies with zero overhead when unused:

```ts
import {
  createHallOfFamePolicy,
  createNoveltyPolicy,
  createPhasedSearchPolicy,
} from '@neat-evolution/evolution'
import { createRNG } from '@neat-evolution/utils'

// 1. Phased Search (Colin Green 2004 / SharpNEAT) — alternate complexify and simplify to fight bloat
const phased = createPhasedSearchPolicy({
  complexityThreshold: 10,
  plateauGenerations: 10,
})

// Pass policies directly to EvolutionSession (zero overhead when omitted or empty):
const session = new EvolutionSession({
  ...PRESETS.longHorizon,
  algorithm: NEATAlgorithm,
  environment,
  policies: [phased],
})
await session.evolve({ generations: 100 })

// 2. Novelty Search (Lehman & Stanley 2008 / 2011) — reward diverse behavior descriptors
const novelty = createNoveltyPolicy({
  k: 15,
  archiveThreshold: 0.5,
  maxArchiveSize: 500,
  noveltyWeight: 0.5,
})
const scores = novelty.evaluateGeneration(
  population.map((org) => ({ fitness: org.fitness, behavior: org.behavior }))
)

// 3. Hall of Fame (Rosin & Belew 1997 / Stanley & Miikkulainen 2004) — rolling champion archive
const hof = createHallOfFamePolicy({
  snapshotEvery: 10,
  maxSize: 20,
  minDistance: 0.5,
})
hof.snapshot({ generation, fitness: championFitness, item: championJSON, behavior })
const opponents = hof.sample(2, createRNG(seed))
const checkpoint = hof.toJSON()
```
