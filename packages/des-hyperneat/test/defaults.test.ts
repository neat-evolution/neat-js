import { Activation, defaultNEATConfigOptions } from '@neat-evolution/core'
import { defaultPopulationOptions } from '@neat-evolution/evolution'
import { createExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { expect, test } from 'vite-plus/test'

import {
  createPhenotype,
  DESHyperNEATAlgorithm,
  type DESHyperNEATConfigFactoryOptions,
} from '../src/index.ts'

const notNeeded = () => {
  throw new Error('These tests only start a population')
}

const createPopulation = (config?: DESHyperNEATConfigFactoryOptions) =>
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
    }
  )

test('a population without settings uses the defaults', async () => {
  const population = createPopulation()

  expect(population.configProvider.toJSON()).toEqual({
    neat: { ...defaultNEATConfigOptions, initialMutations: 10 },
    cppn: defaultNEATConfigOptions,
  })
  await population.start(createRNG('defaults:start'))
  for (const { genome } of population.organismValues()) {
    const [output] = createExecutor(createPhenotype(genome)).forward([1, 1])
    expect(output).toBeGreaterThanOrEqual(0)
    expect(output).toBeLessThanOrEqual(1)
  }
})

test('a new genome starts with a hidden node, and all small networks have links', async () => {
  const population = createPopulation({ neat: { initialMutations: 0 } })
  await population.start(createRNG('start'))

  const weights: number[] = []
  const hiddenNodes = new Set<number>()
  for (const { genome } of population.organismValues()) {
    expect(genome.hiddenNodes.size).toBe(1)
    // From the input to the output, straight and through the hidden node.
    expect(genome.links.size).toBe(3)
    for (const key of genome.hiddenNodes.keys()) hiddenNodes.add(key)
    for (const parts of [
      genome.inputs,
      genome.hiddenNodes,
      genome.outputs,
      genome.links,
    ]) {
      for (const { cppn } of parts.values()) {
        expect(cppn.links.size).toBe(5 * 2)
        for (const { weight } of cppn.links.values()) weights.push(weight)
      }
    }
  }
  expect(hiddenNodes.size).toBe(1)
  expect(weights).toHaveLength(4 * 6 * 5 * 2)
  expect(new Set(weights).size).toBe(weights.length)
})

test.each([
  ['the settings of the nodes', { mutateBiasProbability: 1 }, {}],
  ['the settings of the CPPNs', {}, { mutateBiasProbability: 1 }],
])('biases change with %s', async (_, neat, cppn) => {
  const still = { mutateBiasProbability: 0 }
  const population = createPopulation({
    neat: { ...still, initialMutations: 3, ...neat },
    cppn: { ...still, ...cppn },
  })
  await population.start(createRNG('bias'))

  const outputs = Array.from(population.organismValues()).flatMap(
    ({ genome }) => Array.from(genome.outputs.values())
  )
  const isMoved = ({ bias }: { bias: number }) => bias !== 0
  expect(outputs.some(isMoved)).toBe('mutateBiasProbability' in neat)
  expect(
    outputs.some((node) => Array.from(node.cppn.outputs.values()).some(isMoved))
  ).toBe('mutateBiasProbability' in cppn)
})
