import { Worker } from 'node:worker_threads'

import { Activation } from '@neat-evolution/core'

import { algorithms } from '../../src/algorithms.ts'
import {
  EvolutionSession,
  servePopulations,
  SharedWorkers,
} from '../../src/index.ts'
import { createEnvironment, type LogicOptions } from './logic.ts'

const workers = new SharedWorkers({
  createWorker: () => new Worker(new URL('./logic.worker.ts', import.meta.url)),
  threads: 2,
})

const createSession = (
  algorithm: keyof typeof algorithms,
  task: LogicOptions
) =>
  new EvolutionSession({
    algorithm: algorithms[algorithm],
    environment: createEnvironment(task),
    genomeOptions: { outputActivation: Activation.Sigmoid },
    population: { populationSize: 20 },
    seed: `${algorithm} ${task.goal}`,
    workers,
  })

servePopulations({
  hyperneat: createSession('HyperNEAT', { goal: 'majority' }),
  neat: createSession('NEAT', { goal: 'odd' }),
  cppn: createSession('CPPN', { goal: 'one' }),
  broken: createSession('NEAT', { goal: 'one', throwAt: 25 }),
})
