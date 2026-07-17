# @neat-evolution/evolution-session

High-level ownership of a persistent evolutionary run.

`EvolutionSession` owns the population, worker-backed evaluator and reproducer,
RNG, evolution lifecycle, serialization, and resource shutdown. Its
configuration separates the task, optional learner, evaluation schedule, and
backend:

```ts
import { EvolutionSession } from '@neat-evolution/evolution-session'

const session = new EvolutionSession({
  algorithm: { name: 'NEAT' },
  task: {
    kind: 'module',
    descriptor: task,
    moduleSpecifier: '@example/xor-task',
  },
  learner: {
    kind: 'module',
    moduleSpecifier: '@neat-evolution/evaluation-runtime/backprop',
    inheritance: 'lamarckian',
    options: { learningRate: 0.01, epochs: 5 },
  },
  evaluation: {
    schedule: { kind: 'independent' },
    backend: {
      kind: 'workers',
      executorModuleSpecifier: '@neat-evolution/executor/backprop',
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
validated before worker construction. Learner inheritance is explicit;
`isLamarckian` is derived internally and cannot conflict with session policy.
