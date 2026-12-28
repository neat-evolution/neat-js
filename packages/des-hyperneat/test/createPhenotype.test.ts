import {
  Activation,
  type InitConfig,
  isPhenotypeActivationAction,
  NodeType,
  toNodeKey,
} from '@neat-evolution/core'
import { createExecutor } from '@neat-evolution/executor'
import type { Point } from '@neat-evolution/hyperneat'
import { createRNG, type RNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  type DESHyperNEATGenome,
  type DESHyperNEATGenomeFactoryOptions,
  type DESHyperNEATGenomeOptions,
  defaultDESHyperNEATGenomeOptions,
  topologyInitConfig,
} from '../src/index.ts'

import { createReference } from './reference/createReference.ts'

const inputConfig: Point[][] = [
  [
    [-1, -1],
    [0.28125, -1],
    [1, -1],
  ],
]
// The second one is in the middle of a cell, so a search can find it too.
const outputConfig: Point[][] = [
  [
    [-0.40625, 1],
    [0.125, 0.125],
  ],
]

const createTestGenome = (
  initConfig: InitConfig = { inputs: 3, outputs: 2 },
  optionOverrides: Partial<DESHyperNEATGenomeOptions> = {},
  factoryOptions?: DESHyperNEATGenomeFactoryOptions
): DESHyperNEATGenome => {
  const genomeOptions: DESHyperNEATGenomeOptions = {
    ...defaultDESHyperNEATGenomeOptions,
    hiddenActivation: Activation.Tanh,
    outputActivation: Activation.Linear,
    ...optionOverrides,
    initConfig,
  }

  return createGenome(
    createConfig(),
    createState(),
    genomeOptions,
    topologyInitConfig(initConfig, genomeOptions),
    factoryOptions
  )
}

/** Gives a genome links and nodes, and planes with more than one layer. */
const evolve = async (
  genome: DESHyperNEATGenome,
  rng: RNG,
  rounds = 30
): Promise<DESHyperNEATGenome> => {
  await genome.connect(rng)
  for (let round = 0; round < rounds; round++) await genome.mutate(rng)
  return genome
}

describe('createPhenotype', () => {
  test.each([
    ['the defaults', {}],
    ['a fine grid', { initialSearchDepth: 3, maxSearchDepth: 5 }],
    ['no band', { bandThreshold: 0 }],
  ])('builds the network of the paper with %s', async (_, options) => {
    const rng = createRNG('reference')
    let hidden = 0
    let isDeep = false
    for (let i = 0; i < 20; i++) {
      const genome = await evolve(
        createTestGenome(undefined, {
          ...options,
          inputConfig,
          outputConfig,
          maxInputSubstrateDepth: 2,
          maxOutputSubstrateDepth: 2,
        }),
        rng
      )
      isDeep ||= (genome.getDepth(toNodeKey(NodeType.Output, 0)) ?? 0) > 0
      const phenotype = createPhenotype(genome)
      const network = createExecutor(phenotype)
      const [inputs = []] = inputConfig
      const [outputs = []] = outputConfig
      const reference = createReference(genome, inputs, outputs)
      hidden += phenotype.length - 5

      for (let probe = 0; probe < 3; probe++) {
        const values = Array.from({ length: 3 }, () => rng.gen() * 2 - 1)
        const result = network.forward(values)
        for (const [at, value] of reference(values).entries()) {
          expect(result[at]).toBeCloseTo(value, 9)
        }
      }
    }
    expect(hidden).toBeGreaterThan(20)
    expect(isDeep).toBe(true)
  })

  test.each([
    [1, 2],
    [4, 3],
  ])(
    'places the %i inputs first and the %i outputs last',
    async (inputs, outputs) => {
      const genome = await evolve(
        createTestGenome({ inputs, outputs }),
        createRNG('places')
      )
      const phenotype = createPhenotype(genome)

      expect(phenotype.inputs).toEqual(
        Array.from({ length: inputs }, (_, i) => i)
      )
      expect(phenotype.outputs).toEqual(
        Array.from(
          { length: outputs },
          (_, i) => phenotype.length - outputs + i
        )
      )
    }
  )

  test('reads the inputs as they are', async () => {
    const rng = createRNG('inputs')
    let read: ReturnType<typeof createPhenotype>['actions'] = []
    for (let attempt = 0; attempt < 10 && read.length === 0; attempt++) {
      const genome = await evolve(createTestGenome(), rng)
      const { actions, inputs } = createPhenotype(genome)
      const steps = actions.filter(isPhenotypeActivationAction)
      read = steps.filter(([, node]) => inputs.includes(node))
    }
    expect(read.length).toBeGreaterThan(0)
    for (const [, , ...rest] of read) expect(rest).toEqual([0, Activation.None])
  })

  test('keeps the groups of the output activation', () => {
    const outputActivation = [
      [2, Activation.Softmax],
      [2, Activation.Softmax],
      [3, Activation.Softmax],
      [1, Activation.Linear],
    ] as const
    const genome = createTestGenome(
      { inputs: 1, outputs: 8 },
      { outputActivation }
    )

    expect(createPhenotype(genome).outputActivationGroups).toEqual(
      outputActivation
    )
  })

  test('a genome keeps its biases, links and small networks when it is stored', async () => {
    const genome = await evolve(createTestGenome(), createRNG('stored'))
    const stored = genome.toFactoryOptions()
    const rebuilt = createTestGenome(
      undefined,
      {},
      JSON.parse(JSON.stringify(stored)) as typeof stored
    )

    expect(rebuilt.toFactoryOptions()).toEqual(stored)
    expect(createPhenotype(rebuilt)).toEqual(createPhenotype(genome))
  })
})

test('two inputs of one node cannot have the same place', () => {
  const genome = createTestGenome(
    { inputs: 2, outputs: 1 },
    {
      inputConfig: [
        [
          [0.5, 0],
          [0.5, 0],
        ],
      ],
    }
  )
  expect(() => createPhenotype(genome)).toThrow('same place')
})
