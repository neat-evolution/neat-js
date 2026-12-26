import { Activation } from '@neat-evolution/core'
import { createRNG } from '@neat-evolution/utils'
import { describe, test } from 'vite-plus/test'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultDESHyperNEATGenomeOptions,
  topologyInitConfig,
} from '../src/index.ts'

const initConfig = { inputs: 18, outputs: 9 }
const options = {
  ...defaultDESHyperNEATGenomeOptions,
  outputActivation: Activation.Tanh,
  initConfig,
}
const rng = createRNG('phenotype-bench')
const genome = createGenome(
  createConfig(),
  createState(),
  options,
  topologyInitConfig(initConfig, options)
)
await genome.connect(rng)
for (let round = 0; round < 30; round++) await genome.mutate(rng)

describe('DES-HyperNEAT phenotype benchmark', () => {
  test('builds a network with 18 inputs and 9 outputs', async ({ bench }) => {
    await bench('builds a network with 18 inputs and 9 outputs', () => {
      createPhenotype(genome)
    }).run()
  })
})
