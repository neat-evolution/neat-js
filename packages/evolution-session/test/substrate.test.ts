import { describe, expect, it } from 'vite-plus/test'

import { DESHyperNEATAlgorithm } from '@neat-evolution/des-hyperneat'
import type {
  Environment,
  EnvironmentSubstrate,
} from '@neat-evolution/environment'
import { ESHyperNEATAlgorithm } from '@neat-evolution/es-hyperneat'
import { grid, HyperNEATAlgorithm, ring } from '@neat-evolution/hyperneat'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { EvolutionSession } from '../src/EvolutionSession.ts'

function createSpatialEnv(substrate: EnvironmentSubstrate): Environment {
  return {
    description: {
      inputs: 4,
      outputs: 2,
      substrate,
    },
    toFactoryOptions: () => ({}),
    isAsync: false,
    evaluate: (executor) => {
      const out = executor.forward([1, 0, 0, 1])
      return out[0] ?? 0
    },
  }
}

describe('EvolutionSession substrate forwarding', () => {
  it('forwards flat Point[] substrate into HyperNEAT and ES-HyperNEAT when not overridden', async () => {
    const inputs = grid(2, 2)
    const outputs = ring(2, 0.5)
    const env = createSpatialEnv({ inputs, outputs })

    const hyperSession = new EvolutionSession({
      algorithm: HyperNEATAlgorithm,
      environment: env,
      population: { populationSize: 4 },
      seed: 'sub-flat',
    })
    await hyperSession.evolve({ generations: 1 })
    const hyperSaved = hyperSession.checkpoint?.population.genomeOptions as
      | { inputConfig?: unknown; outputConfig?: unknown }
      | undefined
    expect(hyperSaved?.inputConfig).toEqual(inputs)
    expect(hyperSaved?.outputConfig).toEqual(outputs)

    const esSession = new EvolutionSession({
      algorithm: ESHyperNEATAlgorithm,
      environment: env,
      population: { populationSize: 4 },
      seed: 'sub-flat',
    })
    await esSession.evolve({ generations: 1 })
    const esSaved = esSession.checkpoint?.population.genomeOptions as
      | { inputConfig?: unknown; outputConfig?: unknown }
      | undefined
    expect(esSaved?.inputConfig).toEqual(inputs)
    expect(esSaved?.outputConfig).toEqual(outputs)
  })

  it('wraps flat Point[] into a single plane for DES-HyperNEAT and passes Point[][] through', async () => {
    const inputs = grid(2, 2)
    const outputs = [ring(2, 0.5)]
    const session = new EvolutionSession({
      algorithm: DESHyperNEATAlgorithm,
      environment: createSpatialEnv({ inputs, outputs }),
      population: { populationSize: 4 },
      seed: 'sub-des',
    })
    await session.evolve({ generations: 1 })
    const saved = session.checkpoint?.population.genomeOptions as
      | { inputConfig?: unknown; outputConfig?: unknown }
      | undefined
    expect(saved?.inputConfig).toEqual([inputs])
    expect(saved?.outputConfig).toEqual(outputs)
  })

  it('prefers inputGroups/outputGroups for DES-HyperNEAT when present', async () => {
    const flatInputs = grid(2, 2)
    const inputGroups = [grid(2, 1), grid(2, 1)]
    const outputGroups = [ring(2, 0.5)]
    const session = new EvolutionSession({
      algorithm: DESHyperNEATAlgorithm,
      environment: createSpatialEnv({
        inputs: flatInputs,
        inputGroups,
        outputGroups,
      }),
      population: { populationSize: 4 },
      seed: 'sub-des-groups',
    })
    await session.evolve({ generations: 1 })
    const saved = session.checkpoint?.population.genomeOptions as
      | { inputConfig?: unknown; outputConfig?: unknown }
      | undefined
    expect(saved?.inputConfig).toEqual(inputGroups)
    expect(saved?.outputConfig).toEqual(outputGroups)
  })

  it('respects explicit inputConfig/outputConfig overrides', async () => {
    const env = createSpatialEnv({
      inputs: grid(2, 2),
      outputs: ring(2, 0.5),
    })
    const customOutputs = ring(2, 0, { radius: 0.25 })
    const session = new EvolutionSession({
      algorithm: HyperNEATAlgorithm,
      environment: env,
      genomeOptions: {
        inputConfig: 'line',
        outputConfig: customOutputs,
      },
      population: { populationSize: 4 },
      seed: 'sub-override',
    })
    await session.evolve({ generations: 1 })
    const saved = session.checkpoint?.population.genomeOptions as
      | { inputConfig?: unknown; outputConfig?: unknown }
      | undefined
    expect(saved?.inputConfig).toBe('line')
    expect(saved?.outputConfig).toEqual(customOutputs)
  })

  it('ignores substrate metadata for plain NEAT', async () => {
    const env = createSpatialEnv({
      inputs: grid(2, 2),
      outputs: ring(2, 0.5),
    })
    const session = new EvolutionSession({
      algorithm: NEATAlgorithm,
      environment: env,
      population: { populationSize: 4 },
      seed: 'sub-neat',
    })
    await session.evolve({ generations: 1 })
    const saved = session.checkpoint?.population.genomeOptions as
      | Record<string, unknown>
      | undefined
    expect(saved?.inputConfig).toBeUndefined()
    expect(saved?.outputConfig).toBeUndefined()
  })
})
