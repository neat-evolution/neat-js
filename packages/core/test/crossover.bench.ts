import { defaultNEATConfigOptions } from '@neat-evolution/core'
import {
  createConfig,
  createState,
  defaultNEATGenomeOptions,
  NEATGenome,
} from '@neat-evolution/neat'
import { createRNG } from '@neat-evolution/utils'
import { describe, test } from 'vite-plus/test'

describe('Genome Crossover Benchmark', async () => {
  const config = createConfig({ neat: defaultNEATConfigOptions })
  const state = createState()
  const options = defaultNEATGenomeOptions
  const initConfig = { inputs: 100, outputs: 100 }

  const parent1 = new NEATGenome(config, state, options, initConfig)
  const parent2 = new NEATGenome(config, state, options, initConfig)

  const rng = createRNG('bench')
  console.log('Building parent genomes...')
  for (let i = 0; i < 200; i++) {
    await parent1.mutationAddNode(rng)
    await parent1.mutationAddLink(rng)
    await parent2.mutationAddNode(rng)
    await parent2.mutationAddLink(rng)
  }

  test('NEATGenome.crossover', async ({ bench }) => {
    await bench('NEATGenome.crossover', () => {
      parent1.crossover(parent2, 0.8, 0.5, rng)
    }).run({ iterations: 100 })
  })
})
