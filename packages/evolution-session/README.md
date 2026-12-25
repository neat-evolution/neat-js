# @neat-evolution/evolution-session

High-level ownership of a persistent evolutionary run.

`EvolutionSession` owns the population, worker-backed evaluator and reproducer,
RNG, evolution lifecycle, serialization, and resource shutdown. Its
configuration separates the task, evaluation schedule, and backend:

```ts
import { EvolutionSession } from '@neat-evolution/evolution-session'

const session = new EvolutionSession({
  algorithm: { name: 'NEAT' },
  task: {
    kind: 'module',
    descriptor: task,
    moduleSpecifier: '@example/xor-task',
  },
  evaluation: {
    schedule: { kind: 'independent' },
    backend: {
      kind: 'workers',
      threadCount: 4,
    },
  },
})

try {
  const best = await session.evolve()
} finally {
  await session.terminate()
}
```

All discriminants, module specifiers, task shape, worker counts, and timeouts are
validated before worker construction. Set `executorModuleSpecifier` on the
backend to use another executor module, for example a browser-bundled URL.

## Checkpoint and resume

Checkpoints are available only after a complete population evaluation while the
session is idle:

```ts
const checkpoint = session.createCheckpoint()
await session.terminate()

const resumed = new EvolutionSession({
  ...sessionOptions,
  checkpoint,
  // Do not also provide rng; the checkpoint owns deterministic RNG state.
})
await resumed.evolve({ iterations: 10 })
```

The versioned checkpoint includes population/config/state, stable algorithm and
task identity, the next absolute evolution iteration, and the root RNG seed.
Restoration rejects an incompatible algorithm, task, version, or
explicit replacement RNG before constructing workers.
