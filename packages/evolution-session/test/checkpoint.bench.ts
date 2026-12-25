import { NEATAlgorithm } from '@neat-evolution/neat'
import { describe, test } from 'vite-plus/test'

import { EvolutionSession } from '../src/index.ts'
import { createEnvironment } from './fixtures/xor.ts'

describe('checkpoint of 32 NEAT organisms', () => {
  test('evolve one generation and read its checkpoint', async ({ bench }) => {
    const session = new EvolutionSession({
      algorithm: NEATAlgorithm,
      environment: createEnvironment(),
      population: { populationSize: 32 },
      initialMutations: 1,
      seed: 'checkpoint-benchmark',
    })
    await session.evolve({ generations: 1 })
    const { checkpoint } = session
    await bench('evolve one generation and read its checkpoint', async () => {
      const next = new EvolutionSession({
        algorithm: NEATAlgorithm,
        environment: createEnvironment(),
        checkpoint,
      })
      await next.evolve({ generations: 1 })
      JSON.stringify(next.checkpoint)
    }).run({ iterations: 100 })
  })
})
