// Runs a short evolution in a worker thread with the built packages. This file is also the worker.
// Usage: node scripts/run-built-evolution.mjs <import | require>
import { createRequire } from 'node:module'
import { isMainThread, Worker } from 'node:worker_threads'

const require = createRequire(import.meta.url)
const condition = process.argv[2]
const load =
  condition === 'require' ? require : (specifier) => import(specifier)

const { EvolutionSession, serveWorker } = await load(
  '@neat-evolution/evolution-session'
)
const { NEATAlgorithm } = await load('@neat-evolution/neat')

const createEnvironment = () => ({
  description: { inputs: 2, outputs: 1 },
  isAsync: false,
  toFactoryOptions: () => null,
  evaluate: (executor) => executor.forward([1, 0])[0],
})

if (isMainThread) {
  const session = new EvolutionSession({
    algorithm: NEATAlgorithm,
    environment: createEnvironment(),
    createWorker: () =>
      new Worker(new URL(import.meta.url), { argv: [condition] }),
    threads: 1,
    population: { populationSize: 10 },
  })
  await session.evolve({ generations: 2 })
} else {
  serveWorker({ algorithms: [NEATAlgorithm], createEnvironment })
}
