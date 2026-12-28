# neat-js

Evolve small neural networks in TypeScript. You write a function that scores a network. `neat-js`
starts with a population of simple ones, keeps and changes those that score best, and hands you the
winner as plain data that you can save, load, and run in Node.js 24+ or a browser.

It fits problems where you can tell how well a network did but have no examples of the right answer,
such as games, control loops, and small decisions. Two networks can also play against each other
([how](packages/evaluation-schedule/README.md#write-your-own-schedule)). The networks are evolved
and never trained with gradients ([why](docs/decisions/0006-lifetime-learning.md)). The methods are
NEAT (NeuroEvolution of Augmenting Topologies) and four that build on it.

## Install

In a new folder, make a `package.json` for ES modules first. The packages need Node.js 24 or newer:

```sh
npm init -y && npm pkg set type=module
```

Packages are published on
[GitHub Packages](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)
under the `@neat-evolution` scope. GitHub Packages requires authentication even for public packages:
create a classic personal access token with the `read:packages` scope.

### npm

Create `.npmrc` in your project root:

```ini
@neat-evolution:registry=https://npm.pkg.github.com
```

Add your token to `~/.npmrc` (never commit it):

```ini
//npm.pkg.github.com/:_authToken=YOUR_TOKEN
```

Then install the packages you need:

```sh
npm install @neat-evolution/environment @neat-evolution/evolution-session @neat-evolution/neat
```

### Yarn (v2+)

Add this to `.yarnrc.yml`, and put the token in the environment variable `GITHUB_PACKAGES_TOKEN`:

```yaml
npmScopes:
  neat-evolution:
    npmAlwaysAuth: true
    npmRegistryServer: "https://npm.pkg.github.com"
    npmAuthToken: "${GITHUB_PACKAGES_TOKEN}"
```

Then install:

```sh
yarn add @neat-evolution/environment @neat-evolution/evolution-session @neat-evolution/neat
```

## Quick start

Start with `@neat-evolution/evolution-session`, which runs a full evolution (population, workers,
stopping, and checkpoints). Define a task, add a minimal worker file, and start a session.

The task here is XOR: answer 1 when exactly one of the two inputs is 1. A network scores 1 when all
four answers are right, and less the further off they are:

```ts
// environment.ts
import type { Environment } from '@neat-evolution/environment'

const cases = [
  { input: [0, 0], expected: 0 },
  { input: [0, 1], expected: 1 },
  { input: [1, 0], expected: 1 },
  { input: [1, 1], expected: 0 },
]

export function createEnvironment(): Environment<null> {
  return {
    description: { inputs: 2, outputs: 1 },
    isAsync: false,
    toFactoryOptions: () => null, // what a worker needs to make this task again: nothing
    evaluate: (executor) => {
      let error = 0
      for (const { input, expected } of cases) {
        error += ((executor.forward(input)[0] ?? 0) - expected) ** 2
      }
      return 1 - error / cases.length
    },
  }
}
```

The worker file is what each worker runs. It names the algorithms and how to make the task:

```ts
// train.worker.ts
import { serveWorker } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { createEnvironment } from './environment.ts'

serveWorker({ algorithms: [NEATAlgorithm], createEnvironment })
```

Run the evolution with `node main.ts`:

```ts
// main.ts
import { Worker } from 'node:worker_threads'

import { championExecutor, EvolutionSession } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { createEnvironment } from './environment.ts'

const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment: createEnvironment(),
  createWorker: () =>
    new Worker(new URL('./train.worker.ts', import.meta.url), {
      resourceLimits: { maxYoungGenerationSizeMb: 12 }, // keeps a worker small
    }),
  seed: 'xor', // the same seed gives the same networks
})
await session.evolve({ generations: 100 })

const best = session.checkpoint?.best
if (best != null) {
  const network = championExecutor(NEATAlgorithm, best)
  console.log(best.fitness, network.forward([1, 0]), network.forward([1, 1]))
}
```

It prints the score, and the answers to `[1, 0]` and `[1, 1]`, which are almost 1 and 0:

```text
1 Float64Array(1) [ 0.9999999964935611 ] Float64Array(1) [ 1.1231917851062688e-8 ]
```

In a browser, use `new Worker(new URL('./train.worker.ts', import.meta.url), { type: 'module' })`;
Vite and Astro bundle it without extra config. Omit `createWorker` to run inline in one thread. See
the [evolution-session README](packages/evolution-session/README.md) for browser setup, progress
callbacks, stopping, and checkpoints, or copy from [examples/vite](examples/vite/) and
[examples/astro](examples/astro/).

Every setting has a balanced multi-species default. See [Settings](docs/settings.md) for the full
reference and [Recipes](docs/recipes.md) for workload presets (`PRESETS.tabular`, `PRESETS.control`,
`PRESETS.longHorizon`, `PRESETS.fastConvergence`), spatial substrates, and pairing continuous
optimizers (`SNES`, `AntitheticES`, `PGPE`, `CMAES`) with NEAT.

## Which algorithm to pick

**Start with NEAT.** Its runs take the least time, together with CPPN's. In this repository's own
runs of 10,000 scored networks, it learned a small game with 42 inputs and a puzzle better than
HyperNEAT.

**Try HyperNEAT when your inputs have a place** and the same rule holds everywhere, as in a picture or a
ring of sensors. It needs to know the places. With 192 sensors it then got 73% right and NEAT 21%
([decision 0010](docs/decisions/0010-tested-defaults.md#hyperneat)). Switching is one line, because a
session takes any of the five.

| Algorithm | What it evolves | Pick it when | Time |
| --- | --- | --- | --- |
| [NEAT](packages/neat/README.md) | The network itself | You are starting, or want a network that is small enough to read | 1 |
| [CPPN](packages/cppn/README.md) | A network whose nodes also choose their activation function, which is good at drawing patterns | You want patterns that repeat or mirror | 1 |
| [HyperNEAT](packages/hyperneat/README.md) | A CPPN that draws the weights of a larger network, whose layout you choose | Inputs and outputs have a place, and you know the hidden layers you want | 5 |
| [ES-HyperNEAT](packages/es-hyperneat/README.md) | The same, and a search decides where hidden nodes go | Inputs and outputs have a place, and the hidden layers should be found | 9 |
| [DES-HyperNEAT](packages/des-hyperneat/README.md) | The graph of layers too, with a CPPN for each layer and link | The same, and the number of layers and how they connect should evolve | 16 |

**Time** is processor time compared with NEAT, for 20 generations of 100 networks on XOR. NEAT took
0.07 seconds and DES-HyperNEAT 1.2 (median of 9 runs). With 42 to 192 inputs the differences are much
smaller: there the three HyperNEATs took 1.2 to 2.4 times as long as NEAT.

## Packages

Apps typically install `@neat-evolution/evolution-session`, `@neat-evolution/environment`, and one
algorithm package from the table above. Optional task helpers:

- [`@neat-evolution/dataset-environment`](packages/dataset-environment/README.md) is for ready-made
  tasks from a table of examples (Node only).
- [`@neat-evolution/evaluation-schedule`](packages/evaluation-schedule/README.md) groups networks
  so that they can play against each other.
- [`@neat-evolution/evolution-optimizer`](packages/evolution-optimizer/README.md) adds zero-dependency
  continuous optimizers (`SNES`, `AntitheticES`, `PGPE`, `CMAES`) for weight polishing via `OptimizerSession`.

The [package map](docs/package-map.md) has all packages and what each imports. For
browser apps to copy from, see [`examples/`](examples/README.md). For repo benchmarks and
profiling, see [`packages/demo`](packages/demo/README.md). Contributor setup and commands live in
[development.md](development.md) and [AGENTS.md](AGENTS.md).

## License

MIT. See [LICENSE](LICENSE).
