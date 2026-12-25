import {
  EvolutionSession,
  servePopulations,
  SharedWorkers,
} from '@neat-evolution/evolution-session'

import { genomeOptions, type PilotName, pilots } from './pilots.ts'
import { createEnvironment } from './task.ts'

const workers = new SharedWorkers({
  createWorker: () =>
    new Worker(new URL('./train.worker.ts', import.meta.url), {
      type: 'module',
    }),
})

const createSession = (name: PilotName) =>
  new EvolutionSession({
    algorithm: pilots[name].algorithm,
    environment: createEnvironment(pilots[name].task),
    genomeOptions,
    workers,
  })

servePopulations({
  hunter: createSession('hunter'),
  guard: createSession('guard'),
  scout: createSession('scout'),
})
