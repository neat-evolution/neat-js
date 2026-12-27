# @neat-evolution/evolution-session

Runs an evolution from its first population to a champion, in workers, in Node and in browsers. The
session owns the population, the workers, the seed, progress, stopping and what to save.

An app brings three things: an algorithm, an [environment](../environment/README.md) that scores a
network, and one small worker file.

## Install

```sh
npm install @neat-evolution/evolution-session @neat-evolution/environment @neat-evolution/neat
```

Configure the GitHub Packages registry and token first; see [Install](../../README.md#install). Any
of the [five algorithms](../../README.md#which-algorithm-to-pick) can take the place of `neat`.

## The worker file

Write one worker file per environment. This is all of it:

```ts
// train.worker.ts
import { serveWorker } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { createEnvironment } from './environment.ts'

serveWorker({ algorithms: [NEATAlgorithm], createEnvironment })
```

`createEnvironment` receives what `environment.toFactoryOptions()` returned on the main thread.
`algorithms` lists every algorithm that a session may use with this file.

## A run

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
      resourceLimits: { maxYoungGenerationSizeMb: 12 }, // see "Less memory in Node"
    }),
  onGeneration: ({ number, best }) => console.log(number, best.fitness),
})

const reason = await session.evolve({ generations: 100, patience: 20 })
console.log(reason) // 'finished', 'patience', 'time' or 'stopped'

const best = session.checkpoint?.best
if (best != null) {
  console.log(championExecutor(NEATAlgorithm, best).forward([1, 0]))
}
```

**Without `createWorker`** the session runs in the calling thread. It gives the same networks, and
it lets a page draw between two pages of genomes, but a slow environment still holds the page up.

| Option             | Default                                        | What it does                                      |
| ------------------ | ---------------------------------------------- | ------------------------------------------------- |
| `algorithm`        |                                                | the algorithm object, such as `NEATAlgorithm`     |
| `environment`      |                                                | the task                                          |
| `createWorker`     | none                                           | starts one worker                                 |
| `threads`          | one less than the cores                        | how many workers score and breed                  |
| `workers`          | none                                           | shared workers, instead of the two above          |
| `schedule`         | each genome alone                              | which genomes are scored together                 |
| `config`           | the algorithm's                                | mutation settings                                 |
| `genomeOptions`    | the algorithm's, and yours are merged over it  | genome and network settings                       |
| `population`       | `defaultPopulationOptions`, merged the same way | population settings                               |
| `seed`             | a random one                                   | the same seed and settings give the same networks |
| `telemetry`        | none                                           | a sink for metrics of the environment             |
| `checkpoint`       | none                                           | what was saved earlier                            |
| `onGeneration`     | none                                           | called after each generation                      |

Name only what you change in `config`, `genomeOptions` and `population`: the rest keeps its default.
[Settings](../../docs/settings.md) says which few to try first, and lists all of them.

`onGeneration` receives the generation's `number` (the first population is 1), its `champion`, the
`best` network of the whole run, the number of `species` and `elapsedMs`. The next generation waits
for it, so it may save something first.

## Stop and go on

`evolve()` runs until a limit: `generations` more, `secondsLimit`, or `patience`, which is how many
generations the best network may go without being beaten. Without a limit it runs until `stop()`.

`await session.stop()` takes effect at once. The unfinished generation is dropped, and another
`evolve()` goes on from the last finished one. Workers live only while `evolve()` runs, so there is
nothing else to close.

When the environment or a worker fails, `evolve()` rejects with the first error and closes the
workers. The checkpoint still has the last finished generation.

There is no time limit on the work, because a laptop may sleep. An environment that never returns
looks like a run without progress, and `stop()` ends it.

## Save and continue

`session.checkpoint` is the last finished generation as plain data. It goes through JSON, or into
IndexedDB as it is. Give a new session whatever is in storage:

```ts
// save.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

import { EvolutionSession } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { environment } from './environment.ts'

const file = new URL('./run.json', import.meta.url)

const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment,
  checkpoint: existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : undefined,
})
if (session.ignoredCheckpoint != null) {
  console.warn(`Starting again. ${session.ignoredCheckpoint.message}`)
}

process.once('SIGINT', () => void session.stop())
await session.evolve({ generations: 10 })
writeFileSync(file, JSON.stringify(session.checkpoint))
console.log(session.checkpoint?.generation)
```

A run that was saved and continued gives the same networks as one that never stopped. The checkpoint
brings its own seed, population settings and genome settings. Those options are then not used.

A checkpoint that cannot be continued never throws. The session starts fresh, and
`session.ignoredCheckpoint` says why in `reason`, with a sentence for a log in `message`:

| `reason`      | The stored value                                                                    |
| ------------- | ----------------------------------------------------------------------------------- |
| `version`     | has another version than this release reads, or its genomes do. No conversion.      |
| `damaged`     | is not a checkpoint, or a part is missing or changed. A string was never parsed.    |
| `algorithm`   | was made by another algorithm. This is most likely a mistake, so it is also logged. |
| `environment` | was made for another number of inputs or outputs.                                   |

`undefined` and `null` mean that nothing was stored, and give no reason. Until the first generation
is done, `session.checkpoint` is `undefined`, so do not write that over a save you want to keep.

## Less memory in Node

Each thread of Node 24 may fill up to 128 MB with new objects before it cleans up. A training makes many
objects that live for a moment, so its threads soon take that much, although a few MB are enough.
There are two ways to keep this space at 8 MB:

- **`resourceLimits: { maxYoungGenerationSizeMb: 12 }`** for each worker, as in the example above.
- **`NODE_OPTIONS=--max-semi-space-size=4 node main.ts`** for all threads of a process. This saves more,
  because the main thread has such a space too. The workers then need no limit of their own.

Peak memory of the whole process on Node 24.11.1. Three trainings with NEAT, of a game with 30 inputs,
share the workers:

| Workers | Neither | `resourceLimits` | `NODE_OPTIONS` |
| ------- | ------- | ---------------- | -------------- |
| 3       | 868 MB  | 461 MB           | 356 MB         |
| 6       | 1387 MB | 720 MB           | 463 MB         |

The networks were the same to the last bit, and the processor had 3 to 5% more instructions to run.
DES-HyperNEAT on a quick task had 16% more, for three quarters of the memory, so leave the option out
there when only time counts. Browsers have no such option.

## In a browser

The same code runs in a page. Only the worker line differs. It needs no import, and it says that the
file is a module:

```ts
const createWorker = () =>
  new Worker(new URL('./train.worker.ts', import.meta.url), { type: 'module' })
```

- **Write that line in the app, in one piece.** Bundlers look for exactly
  `new Worker(new URL('…', import.meta.url))` and then build the worker file.
- **Import no page code in the worker file**, and none in the files it imports.
- **Import in the task what the worker needs.** The page imports the task too, so the development
  server of Vite sees those packages at its start. A package that only the worker file imports is
  found later, and then the page loads a second time.

Vite and Astro need no settings for this: nothing in `optimizeDeps`, `worker` or `manualChunks`.
[examples/vite](../../examples/vite/) is a whole app, and
[examples/astro](../../examples/astro/) has two trainers on one page.

Known limits:

- Vite builds each worker as a bundle of its own, so a visitor downloads code that the page and a
  worker share twice ([vitejs/vite#16719](https://github.com/vitejs/vite/issues/16719)). In the Vite
  example the page has 82 kB of code (24 kB with gzip) and the worker 54 kB (16 kB).
- Before Vite 8, `new URL('./file', import.meta.url)` inside an installed package breaks when Vite
  bundles that package for its development server
  ([vitejs/vite#8427](https://github.com/vitejs/vite/issues/8427)). That is why this library ships
  no worker files. Your own packages have the same problem if they start a worker.

Every pull request tests Vite 8.4.4 and Astro 7.5.2 with Solid in Chromium, in development and as a
production build. The same examples ran by hand on Vite 6.4.1 and 7.3.8 and on Astro 5.16.3, on
2026-12-25. Other browsers and bundlers were not tried.

## Several populations behind a game

Several sessions can share one set of workers. Put them in a worker of their own, the population
worker, and the page has only the game to do. The file `train.worker.ts` stays as it is, with all the
algorithms, and `createEnvironment` makes the task of each session from its factory options.

```ts
// population.worker.ts
const workers = new SharedWorkers({
  createWorker: () =>
    new Worker(new URL('./train.worker.ts', import.meta.url), { type: 'module' }),
})

servePopulations({
  hunter: new EvolutionSession({ algorithm: HyperNEATAlgorithm, environment: hunting, workers }),
  miner: new EvolutionSession({ algorithm: NEATAlgorithm, environment: mining, workers }),
})
```

```ts
// the page
const populations = new PopulationWorker<'hunter' | 'miner'>({
  createWorker: () =>
    new Worker(new URL('./population.worker.ts', import.meta.url), { type: 'module' }),
  onGeneration: (name, { champion }) => fleet.set(name, champion), // for the next ship
})
const hunters = populations.evolve('hunter') // limits and errors as for a session
const miners = populations.evolve('miner')
await populations.stop('miner') // the hunters go on, and get its share of the workers
await populations.close() // ends everything
```

Take `champion`, the best network of the newest generation, when the score is partly luck, as in most
games, and `best`, the best of the whole run, when the same network always gets the same score.

The sessions get about the same share of the workers' time, so a slow algorithm hardly holds up a quick
one. A page that is busy gets only the newest generation. To go on after a reload, save
`session.checkpoint` in the population worker, for example in IndexedDB. When a worker dies, all
sessions end with its error. [examples/game](../../examples/game/) is a whole app, and
[decision 0011](../../docs/decisions/0011-shared-workers.md) has the measurements.

## The champion

A champion is one network as plain data: its algorithm, generation, fitness and genome. Store it,
send it, and turn it into a network with `championExecutor(algorithm, champion)`. Both `champion`
and `best` are in each checkpoint.

A stored champion plays the same with every release that can read it. `champion.genome.version` says
which kind of genome it is, so keep that field when you check or copy a champion. The version goes up
when a release would turn an older genome into another network. `championExecutor` then throws, and the
way on is to evolve a new champion. There is no conversion
([decision 0012](../../docs/decisions/0012-versions-of-saved-genomes.md)).

## Tournaments

Pass a [schedule](../evaluation-schedule/README.md) that scores groups of genomes. When it keeps
state between generations, such as ratings, give it `save()` and `restore()`. Its state is then part
of the checkpoint, and a dropped generation leaves no trace in it.

## Polishing a champion with continuous optimizers

`OptimizerSession` and `evaluateOptimizerStep` fan candidate genomes from any
[`@neat-evolution/evolution-optimizer`](../evolution-optimizer/README.md) optimizer (`SNES`,
`AntitheticES`, `PGPE`, `CMAES`) across the same `serveWorker` worker files as `EvolutionSession`.

By default, mirror pairs `(2i, 2i+1)` are grouped together with `createMirrorPairSchedule()` so
both candidates share the same seed (Common Random Numbers) while pairs run concurrently across
workers. Pass `mirrorMode: 'group'` to evaluate each pair in one `evaluateGroup` call, or pass a
custom `schedule`.

```ts
import { fromState, SNES } from '@neat-evolution/evolution-optimizer'
import {
  extractChampionWeights,
  OptimizerSession,
} from '@neat-evolution/evolution-session'

const { weights } = extractChampionWeights(NEATAlgorithm, champion)
const optimizer = new SNES({ dim: weights.length, initialMean: weights })

const session = new OptimizerSession({
  algorithm: NEATAlgorithm,
  environment,
  champion,
  optimizer,
  workers,
  seed: 'polish-1',
})

const result = await session.run({ steps: 10, batchSize: 16 })
await session.close()

// Persist result.champion and result.optimizerState (preserves SNES per-weight sigma).
const resumed = fromState(JSON.parse(JSON.stringify(result.optimizerState)))
```

## Let a person choose the algorithm

```ts
import { algorithms, type AlgorithmName } from '@neat-evolution/evolution-session/algorithms'

const names = Object.keys(algorithms) as AlgorithmName[]
```

This entry imports all five algorithms, so use it only when the app needs them. Its worker file then
has `serveWorker({ algorithms: Object.values(algorithms), createEnvironment })`.

## License

MIT. See [LICENSE](../../LICENSE).
