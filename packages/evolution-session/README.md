# @neat-evolution/evolution-session

High-level ownership of a persistent evolutionary run.

`EvolutionSession` owns the population, worker-backed evaluator and reproducer,
RNG, evolution lifecycle, serialization, and resource shutdown. Its
configuration separates the task, optional learner, evaluation schedule, and
backend:

```ts
import {
  createModuleLearnerConfig,
  EvolutionSession,
} from '@neat-evolution/evolution-session'

const session = new EvolutionSession({
  algorithm: { name: 'NEAT' },
  task: {
    kind: 'module',
    descriptor: task,
    moduleSpecifier: '@example/xor-task',
  },
  learner: createModuleLearnerConfig({
    moduleSpecifier: '@neat-evolution/evaluation-runtime/backprop',
    inheritance: 'lamarckian',
    options: {
      optimizer: { kind: 'adam', learningRate: 0.001 },
      epochs: 5,
    },
  }),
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
validated before worker construction. `createModuleLearnerConfig()` validates a
worker-hydratable learner before session creation. When a learner is present,
the session selects `@neat-evolution/executor/backprop` unless the backend
explicitly supplies another trainable executor (for example, a browser-bundled
module URL). Learner inheritance is transported as the explicit `baldwinian` or
`lamarckian` runtime discriminant and cannot conflict with learner options.

For the standard independent schedule, an omitted page size resolves to one
organism whenever a learner is installed. This keeps expensive learned
executors organism-granular and work-conserving across worker lanes. Vanilla
sessions retain automatic transport page sizing. An explicit `pageSize` remains
available, but learned workers still evaluate its members one at a time.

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
task identity, learner identity, the next absolute evolution iteration, and the
root RNG seed. Restoration rejects an incompatible algorithm, task, learner,
version, or explicit replacement RNG before constructing workers.

Optimizer moments are intentionally evaluation-local. A generation-boundary
checkpoint therefore persists Lamarckian parameters in the population but no
completed organism lifetime has optimizer state left to serialize.
