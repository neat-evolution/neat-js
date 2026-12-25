import {
  Activation,
  defaultNEATConfigOptions,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  type CPPNGenome,
  type CPPNGenomeOptions,
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultCPPNGenomeOptions,
} from '../src/index.ts'

const input = toNodeKey(NodeType.Input, 0)
const hidden = toNodeKey(NodeType.Hidden, 0)
const output = toNodeKey(NodeType.Output, 0)

const createLifecycleGenome = (
  hiddenBias: number,
  outputBias: number
): CPPNGenome<CPPNGenomeOptions> =>
  createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    { ...defaultCPPNGenomeOptions },
    { inputs: 1, outputs: 1 },
    {
      hiddenNodes: [[0, hiddenBias, Activation.Tanh]],
      outputs: [[0, outputBias, Activation.Sine]],
      links: [
        [input, hidden, 0.5, toLinkKey(input, hidden)],
        [hidden, output, -0.25, toLinkKey(hidden, output)],
      ],
    }
  )

describe('CPPN genome lifecycle', () => {
  test.each([
    ['random functions', undefined],
    ['the ones it was given', Activation.Softmax],
  ])('the outputs of a new genome use %s', async (_, fixed) => {
    const genome = createGenome(
      createConfig(),
      createState(),
      {
        ...defaultCPPNGenomeOptions,
        ...(fixed && { standaloneOutputActivation: [[30, fixed]] }),
      },
      { inputs: 2, outputs: 30 }
    )
    await genome.connect(createRNG('connect'))

    const used = new Set(
      Array.from(genome.outputs.values(), ({ activation }) => activation)
    )
    expect(genome.links.size).toBe(60)
    if (fixed == null) expect(used.size).toBeGreaterThan(10)
    else expect(used).toEqual(new Set([fixed]))
  })

  test('preserves node activations and biases through factory serialization and clone', () => {
    const genome = createLifecycleGenome(0.25, -0.75)
    const factoryOptions = genome.toFactoryOptions()
    const roundTripped = createGenome(
      genome.config,
      createState(),
      genome.genomeOptions,
      genome.initConfig,
      factoryOptions
    )
    const cloned = genome.clone()

    expect(roundTripped.toFactoryOptions()).toEqual(factoryOptions)
    expect(cloned.toFactoryOptions()).toEqual(factoryOptions)
    expect(createPhenotype(roundTripped).actions).toEqual(
      createPhenotype(genome).actions
    )
    expect(createPhenotype(cloned).actions).toEqual(
      createPhenotype(genome).actions
    )
  })

  test('crosses matching output activations and biases for equal-shaped parents', () => {
    const parentA = createLifecycleGenome(0.2, -0.8)
    const parentB = createLifecycleGenome(0.6, 0.4)

    const child = parentA.crossover(parentB, 2, 1, createRNG('lifecycle'))

    expect(child.getBias(hidden)).toBeCloseTo(0.4, 14)
    expect(child.getBias(output)).toBeCloseTo(-0.2, 14)
    expect(child.getActivation(hidden)).toBe(Activation.Tanh)
    expect(child.getActivation(output)).toBe(Activation.Sine)
  })
})
