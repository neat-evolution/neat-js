# `@neat-evolution/worker-evaluator`

Scores a population in workers. `WorkerEvaluator` gives the same results and the same transactions
as `LocalEvaluator` from [`evaluator`](../evaluator/README.md). Most apps should use
[`evolution-session`](../evolution-session/README.md), which sets this up.

## Example

The worker file imports the code it needs and hands it to `registerEvaluator`. The settings come
from the main thread, because the population decides them.

```ts
// start.ts
import { createMessage } from '@neat-evolution/worker-runtime'
import type { EvaluatorParts } from '@neat-evolution/worker-evaluator'

type Settings = Pick<EvaluatorParts, 'config' | 'genomeOptions' | 'initConfig'>
export const start = createMessage<Settings, null>('START')
```

```ts
// score.worker.ts
import { NEATAlgorithm } from '@neat-evolution/neat'
import { registerEvaluator } from '@neat-evolution/worker-evaluator'
import { Handler } from '@neat-evolution/worker-runtime'
import { environment } from './environment.ts'
import { start } from './start.ts'

const handler = new Handler()
handler.register(start, (settings) => {
  registerEvaluator(handler, { algorithm: NEATAlgorithm, environment, ...settings })
  return null
})
handler.ready()
```

```ts
// main.ts
import { Worker } from 'node:worker_threads' // leave this line out in a browser
import { createReproducer, defaultPopulationOptions } from '@neat-evolution/evolution'
import { NEATAlgorithm } from '@neat-evolution/neat'
import { createRNG } from '@neat-evolution/utils'
import { WorkerEvaluator } from '@neat-evolution/worker-evaluator'
import { Dispatcher, WorkerPool } from '@neat-evolution/worker-runtime'
import { environment } from './environment.ts'
import { start } from './start.ts'

const dispatcher = new Dispatcher(
  new WorkerPool({
    createWorker: () => new Worker(new URL('./score.worker.ts', import.meta.url)),
    threadCount: 2,
  })
)
const population = NEATAlgorithm.createPopulation(
  createReproducer,
  new WorkerEvaluator(environment, { dispatcher }),
  undefined, // the default settings of NEAT
  { ...defaultPopulationOptions, populationSize: 20 },
  { ...NEATAlgorithm.defaultOptions }
)
await dispatcher.broadcast(
  start({
    config: population.configProvider.toJSON(),
    genomeOptions: population.genomeOptions,
    initConfig: population.initConfig,
  })
)
const rng = createRNG('my-seed')
await population.mutate(rng.derive('mutate'))
await population.evaluate(rng.derive('evaluate'))
console.log(population.best()?.fitness)
await dispatcher.terminate()
```

Whoever makes the dispatcher closes it. [`worker-reproducer`](../worker-reproducer/README.md) can
use the same one, so that scoring and breeding share their workers.

## How it scores

Workers answer three requests: one genome, a page of independent genomes, and a group that plays
together. The schedule from [`evaluation-schedule`](../evaluation-schedule/README.md) decides which
ones are sent. A page is scored with one `evaluateBatch` call when the environment has it.

Scores and telemetry come back by position, and nothing is kept until the whole population has a
finite score. An error in a worker, the schedule or the check drops all of it. `getTelemetry(genome)`
has the records of the last transaction that succeeded.

`getLastPerformanceSummary()` tells how long pages took, how busy the workers were and how much
memory they used. Memory is zero in browsers.

Metrics that an environment records go to the `telemetry` sink of the main thread. Give it to
`WorkerEvaluator`, and give `telemetry.toJSON()` to `registerEvaluator` as `metrics`.
