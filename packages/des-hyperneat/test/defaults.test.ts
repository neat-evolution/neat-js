import { Activation, defaultNEATConfigOptions } from '@neat-evolution/core'
import { defaultPopulationOptions } from '@neat-evolution/evolution'
import { createExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { expect, test } from 'vite-plus/test'

import {
  createPhenotype,
  DESHyperNEATAlgorithm,
  type DESHyperNEATConfigFactoryOptions,
  type DESHyperNEATGenomeOptions,
} from '../src/index.ts'

const notNeeded = () => {
  throw new Error('These tests only start a population')
}

const createPopulation = (
  config?: DESHyperNEATConfigFactoryOptions,
  genomeOptions: Partial<DESHyperNEATGenomeOptions> = {}
) =>
  DESHyperNEATAlgorithm.createPopulation(
    () => ({ copyElites: notNeeded, reproduce: notNeeded }),
    {
      environment: {
        description: { inputs: 2, outputs: 1 },
        isAsync: false,
        evaluate: notNeeded,
        toFactoryOptions: () => null,
      },
      evaluate: notNeeded,
    },
    config,
    { ...defaultPopulationOptions, populationSize: 4 },
    {
      ...DESHyperNEATAlgorithm.defaultOptions,
      outputActivation: Activation.Sigmoid,
      ...genomeOptions,
    }
  )

test('a population without settings uses the defaults', async () => {
  const population = createPopulation()

  expect(population.configProvider.toJSON()).toEqual({
    neat: { ...defaultNEATConfigOptions, initialMutations: 100 },
    cppn: defaultNEATConfigOptions,
  })
  await population.start(createRNG('defaults:start'))
  for (const { genome } of population.organismValues()) {
    const [output] = createExecutor(createPhenotype(genome)).forward([1, 1])
    expect(output).toBeGreaterThanOrEqual(0)
    expect(output).toBeLessThanOrEqual(1)
  }
})

test('the small networks of a new genome have random links', async () => {
  const population = createPopulation({ neat: { initialMutations: 0 } })
  await population.start(createRNG('start'))

  const weights: number[] = []
  for (const { genome } of population.organismValues()) {
    for (const parts of [genome.inputs, genome.outputs, genome.links]) {
      for (const { cppn } of parts.values()) {
        expect(cppn.links.size).toBe(8)
        for (const { weight } of cppn.links.values()) weights.push(weight)
      }
    }
  }
  expect(weights).toHaveLength(4 * 3 * 8)
  expect(new Set(weights).size).toBe(weights.length)
})

test.each([
  ['useBias', { useBias: true }, { mutateBiasProbability: 1 }, {}],
  ['the CPPN settings', {}, {}, { mutateBiasProbability: 1 }],
])('biases change with %s', async (_, options, neat, cppn) => {
  const still = { mutateBiasProbability: 0 }
  const population = createPopulation(
    {
      neat: { ...still, initialMutations: 3, ...neat },
      cppn: { ...still, ...cppn },
    },
    options
  )
  await population.start(createRNG('bias'))

  const outputs = Array.from(population.organismValues()).flatMap(
    ({ genome }) => Array.from(genome.outputs.values())
  )
  const isMoved = ({ bias }: { bias: number }) => bias !== 0
  expect(outputs.some(isMoved)).toBe('useBias' in options)
  expect(
    outputs.some((node) => Array.from(node.cppn.outputs.values()).some(isMoved))
  ).toBe('mutateBiasProbability' in cppn)
})

test('without useBias a node keeps its bias', async () => {
  const population = createPopulation({
    neat: { mutateBiasProbability: 1, initialMutations: 3 },
  })
  await population.start(createRNG('bias'))

  for (const { genome } of population.organismValues()) {
    for (const { bias } of genome.outputs.values()) expect(bias).toBe(0)
  }
})
