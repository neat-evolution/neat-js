import { defaultNEATConfigOptions } from '@neat-evolution/core'
import { createConfig, createState } from '@neat-evolution/neat'
import { createRNG } from '@neat-evolution/utils'
import { describe, test } from 'vite-plus/test'
import { CPPNGenome } from '../src/CPPNGenome.js'
import { defaultCPPNGenomeOptions } from '../src/CPPNGenomeOptions.js'
import { createGenome } from '../src/createGenome.js'
import { createPhenotype } from '../src/createPhenotype.js'

describe('CPPN createPhenotype Benchmark', async () => {
  const config = createConfig({ neat: defaultNEATConfigOptions })
  const state = createState()
  const options = defaultCPPNGenomeOptions
  const initConfig = { inputs: 16, outputs: 8 }

  const genome = new CPPNGenome(
    config,
    state,
    options,
    initConfig,
    createGenome
  )

  const rng = createRNG('bench')
  for (let i = 0; i < 300; i++) {
    await genome.mutationAddNode(rng)
    await genome.mutationAddLink(rng)
  }

  test('CPPN.createPhenotype', async ({ bench }) => {
    await bench('CPPN.createPhenotype', () => {
      createPhenotype(genome)
    }).run({ iterations: 200 })
  })
})
