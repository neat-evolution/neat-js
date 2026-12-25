# `@neat-evolution/worker-reproducer`

Breeds the next generation with the help of workers. `WorkerReproducer` gives the same offspring as
`createReproducer` from [`evolution`](../evolution/README.md), whatever the number of workers. Most
apps should use [`evolution-session`](../evolution-session/README.md), which sets this up.

Parents are chosen and crossed in the main thread, in a fixed order. Mutation runs in the workers,
and each child has its own seed.

## Example

```ts
// start.ts
import { createMessage } from '@neat-evolution/worker-runtime'
import type { ReproducerParts } from '@neat-evolution/worker-reproducer'

export const start = createMessage<Omit<ReproducerParts, 'algorithm'>, null>('START')
```

```ts
// breed.worker.ts
import { NEATAlgorithm } from '@neat-evolution/neat'
import { registerReproducer } from '@neat-evolution/worker-reproducer'
import { Handler } from '@neat-evolution/worker-runtime'
import { start } from './start.ts'

const handler = new Handler()
handler.register(start, (settings) => {
  registerReproducer(handler, { algorithm: NEATAlgorithm, ...settings })
  return null
})
handler.ready()
```

```ts
// main.ts
import { Worker } from 'node:worker_threads' // leave this line out in a browser
import { LocalEvaluator } from '@neat-evolution/evaluator'
import { defaultPopulationOptions } from '@neat-evolution/evolution'
import { NEATAlgorithm } from '@neat-evolution/neat'
import { createRNG } from '@neat-evolution/utils'
import { WorkerReproducer } from '@neat-evolution/worker-reproducer'
import { Dispatcher, WorkerPool } from '@neat-evolution/worker-runtime'
import { environment } from './environment.ts'
import { start } from './start.ts'

const dispatcher = new Dispatcher(
  new WorkerPool({
    createWorker: () => new Worker(new URL('./breed.worker.ts', import.meta.url)),
    threadCount: 2,
  })
)
const population = NEATAlgorithm.createPopulation(
  (created) => new WorkerReproducer(created, { dispatcher }),
  new LocalEvaluator(NEATAlgorithm, environment),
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
await population.evolve(rng.derive('evolve'))
console.log(population.size) // 20
await dispatcher.terminate()
```

Whoever makes the dispatcher closes it. [`worker-evaluator`](../worker-evaluator/README.md) can use
the same one, so that scoring and breeding share their workers.

## State

Most algorithms keep no state between genomes. DES-HyperNEAT gives each link a CPPN state of its own,
which stays in the main thread. Workers have a stand-in and report changes. `registerReproducer`
knows from the algorithm whether that is needed.
