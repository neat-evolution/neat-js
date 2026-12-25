// Runs a short evolution in worker threads with the built packages.
// Usage: node scripts/run-built-evolution.mjs <import | require>
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const load =
  process.argv[2] === 'require' ? require : (specifier) => import(specifier)

const taskModule = '@neat-evolution/evolution-session/xor-task'
const { EvolutionSession } = await load('@neat-evolution/evolution-session')
const { createEnvironment } = await load(taskModule)

const session = new EvolutionSession({
  algorithm: { name: 'NEAT' },
  task: {
    kind: 'module',
    descriptor: createEnvironment(),
    moduleSpecifier: taskModule,
  },
  population: { options: { populationSize: 10 } },
  evolution: { iterations: 1 },
  evaluation: { backend: { kind: 'workers', threadCount: 1, taskCount: 4 } },
})
await session.evolve()
await session.terminate()
