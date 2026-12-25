// Runs a short evolution in a worker thread. This file is also the worker.
// check-package-exports.mjs copies it into an app that has the packed packages.
import { isMainThread, Worker } from 'node:worker_threads'

import type { Environment } from '@neat-evolution/environment'
import {
  EvolutionSession,
  serveWorker,
} from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

const createEnvironment = (): Environment<null> => ({
  description: { inputs: 2, outputs: 1 },
  isAsync: false,
  toFactoryOptions: () => null,
  evaluate: (executor) => executor.forward([1, 0])[0] ?? 0,
})

if (isMainThread) {
  const session = new EvolutionSession({
    algorithm: NEATAlgorithm,
    environment: createEnvironment(),
    createWorker: () => new Worker(new URL(import.meta.url)),
    threads: 1,
    population: { populationSize: 10 },
  })
  await session.evolve({ generations: 2 })
} else {
  serveWorker({ algorithms: [NEATAlgorithm], createEnvironment })
}
