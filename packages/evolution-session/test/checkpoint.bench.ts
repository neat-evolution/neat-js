import { createRNG } from '@neat-evolution/utils'
import { afterAll, beforeAll, describe, test } from 'vite-plus/test'
import { EvolutionSession } from '../src/EvolutionSession.js'
import { createEnvironment } from '../src/xorTask.js'

const session = new EvolutionSession({
  algorithm: { name: 'NEAT' },
  task: {
    kind: 'module',
    descriptor: createEnvironment(),
    moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
  },
  population: { options: { populationSize: 32 } },
  evolution: { initialMutations: 1, quiet: true },
  evaluation: {
    backend: { kind: 'workers', threadCount: 1, taskCount: 32 },
  },
  rng: createRNG('checkpoint-benchmark'),
})

beforeAll(async () => {
  await session.initializePopulation()
})

afterAll(async () => {
  await session.terminate()
})

describe('evolution-session checkpoint fixed work (32 NEAT organisms)', () => {
  test('create generation-boundary checkpoint', async ({ bench }) => {
    await bench('create generation-boundary checkpoint', () => {
      session.createCheckpoint()
    }).run({ iterations: 100 })
  })
})
