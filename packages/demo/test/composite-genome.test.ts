import {
  defaultNEATConfigOptions,
  isCompositePhenotype,
} from '@neat-evolution/core'
import {
  CPPNAlgorithm,
  defaultBackpropCPPNGenomeOptions,
} from '@neat-evolution/cppn'
import {
  type CompositeConfigData,
  type CompositeGenomeOptions,
  createCompositeAlgorithm,
} from '@neat-evolution/evolution'
import { createCompositeExecutor } from '@neat-evolution/executor'
import {
  defaultBackpropNEATGenomeOptions,
  NEATAlgorithm,
} from '@neat-evolution/neat'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

const config: CompositeConfigData = {
  neat: defaultNEATConfigOptions,
  version: 1,
  components: [
    {
      key: 'actor',
      algorithmId: NEATAlgorithm.id,
      configData: { neat: defaultNEATConfigOptions },
    },
    {
      key: 'critic',
      algorithmId: CPPNAlgorithm.id,
      configData: { neat: defaultNEATConfigOptions },
    },
  ],
}

const options: CompositeGenomeOptions = {
  version: 1,
  components: [
    {
      key: 'actor',
      algorithmId: NEATAlgorithm.id,
      genomeOptions: defaultBackpropNEATGenomeOptions,
    },
    {
      key: 'critic',
      algorithmId: CPPNAlgorithm.id,
      genomeOptions: defaultBackpropCPPNGenomeOptions,
    },
  ],
}

const algorithm = createCompositeAlgorithm({
  id: 'project-42-actor-critic',
  name: 'Project 42 actor and critic',
  moduleSpecifier: '@neat-evolution/demo/project-42-actor-critic',
  components: [
    { key: 'actor', algorithm: NEATAlgorithm },
    { key: 'critic', algorithm: CPPNAlgorithm },
  ],
  defaultConfig: config,
  defaultOptions: options,
})

describe('heterogeneous composite integration', () => {
  test('hydrates, develops, and executes every component in stable order', () => {
    const configProvider = algorithm.createConfig(config)
    const stateProvider = algorithm.createState()
    const genome = algorithm.createGenome(
      configProvider,
      stateProvider,
      options,
      { inputs: 2, outputs: 1 }
    )
    const hydrated = algorithm.createGenome(
      configProvider,
      stateProvider,
      options,
      { inputs: 2, outputs: 1 },
      genome.toFactoryOptions()
    )

    expect(hydrated.components.map(({ key }) => key)).toEqual([
      'actor',
      'critic',
    ])
    expect(hydrated.toFactoryOptions()).toEqual(genome.toFactoryOptions())

    const phenotype = algorithm.createPhenotype(hydrated)
    if (!isCompositePhenotype(phenotype)) {
      throw new Error('Expected a composite phenotype')
    }
    const executor = createCompositeExecutor(phenotype)
    expect(executor.executors).toHaveLength(2)
    expect(executor.forward([0.25, -0.5])).toHaveLength(1)
    expect(executor.component('critic').forward([0.25, -0.5])).toHaveLength(1)
  })

  test('performs real matching crossover and mutation for both algorithms', async () => {
    const configProvider = algorithm.createConfig(config)
    const stateProvider = algorithm.createState()
    const mother = algorithm.createGenome(
      configProvider,
      stateProvider,
      options,
      { inputs: 2, outputs: 1 }
    )
    const father = algorithm.createGenome(
      configProvider,
      stateProvider,
      options,
      { inputs: 2, outputs: 1 }
    )

    const child = mother.crossover(father, 2, 1, createRNG('project-42-cross'))
    await child.mutate(createRNG('project-42-mutate'))

    expect(
      child.components.map(({ algorithm: component }) => component.id)
    ).toEqual([NEATAlgorithm.id, CPPNAlgorithm.id])
    expect(child.revision).toBe(1)
  })
})
