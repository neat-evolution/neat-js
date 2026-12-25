import { defaultNEATConfigOptions } from '@neat-evolution/core'
import {
  createConfig,
  createState,
  defaultNEATGenomeOptions,
  NEATGenome,
} from '@neat-evolution/neat'
import { createRNG } from '@neat-evolution/utils'
import { describe, test } from 'vite-plus/test'

const config = createConfig({ neat: defaultNEATConfigOptions })
const state = createState()
const options = defaultNEATGenomeOptions
const initConfig = { inputs: 100, outputs: 100 }

const benchRng = createRNG('bench')

const createPreparedGenome = async (steps: number): Promise<NEATGenome> => {
  const genome = new NEATGenome(config, state, options, initConfig)

  for (let i = 0; i < steps; i++) {
    await genome.mutationAddNode(benchRng)
    await genome.mutationAddLink(benchRng)
  }

  return genome
}

const cloneGenomePool = (genome: NEATGenome, size: number): NEATGenome[] => {
  const factoryOptions = genome.toFactoryOptions()
  return Array.from({ length: size }, () => {
    return new NEATGenome(config, state, options, initConfig, factoryOptions)
  })
}

describe('Genome Mutation Benchmark', async () => {
  const sparseGenome = await createPreparedGenome(250)
  const largeGenome = await createPreparedGenome(500)

  const sparsePool = cloneGenomePool(sparseGenome, 128)
  const largePool = cloneGenomePool(largeGenome, 128)

  let sparseIndex = 0
  let largeIndex = 0

  test('NEATGenome.mutationAddLink (sparse)', async ({ bench }) => {
    await bench('NEATGenome.mutationAddLink (sparse)', async () => {
      const genome = sparsePool[sparseIndex % sparsePool.length] as NEATGenome
      sparseIndex++
      await genome.mutationAddLink(benchRng)
    }).run({ iterations: 100 })
  })

  test('NEATGenome.mutationAddLink (large)', async ({ bench }) => {
    await bench('NEATGenome.mutationAddLink (large)', async () => {
      const genome = largePool[largeIndex % largePool.length] as NEATGenome
      largeIndex++
      await genome.mutationAddLink(benchRng)
    }).run({ iterations: 100 })
  })

  test('NEATGenome.mutate (large)', async ({ bench }) => {
    await bench('NEATGenome.mutate (large)', async () => {
      const genome = largePool[largeIndex % largePool.length] as NEATGenome
      largeIndex++
      await genome.mutate(createRNG('bench'))
    }).run({ iterations: 100 })
  })
})
