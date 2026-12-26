import {
  Activation,
  isPhenotypeActivationAction,
  isPhenotypeLinkAction,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vite-plus/test'

import {
  createConfig,
  createCPPNInitConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultHyperNEATGenomeOptions,
  type HyperNEATGenomeOptions,
} from '../src/index.ts'

const input = (id: number) => toNodeKey(NodeType.Input, id)
const output = (id: number) => toNodeKey(NodeType.Output, id)

/** A genome whose CPPN has these biases and links, and no functions. */
const createGenomeWith = (
  options: Partial<HyperNEATGenomeOptions>,
  biases: number[],
  links: Array<[from: number, to: number, weight: number]>
) =>
  createGenome(
    createConfig({}),
    createState(),
    {
      ...defaultHyperNEATGenomeOptions,
      initConfig: { inputs: 2, outputs: 1 },
      outputActivation: Activation.None,
      ...options,
    },
    { inputs: 2, outputs: 1 },
    {
      hiddenNodes: [],
      outputs: biases.map((bias, id) => [id, bias, Activation.None]),
      links: links.map(([from, to, weight]) => [
        input(from),
        output(to),
        weight,
        toLinkKey(input(from), output(to)),
      ]),
    }
  )

const linksOf = (genome: ReturnType<typeof createGenomeWith>) =>
  createPhenotype(genome)
    .actions.filter(isPhenotypeLinkAction)
    .map(([, from, to, weight]) => [from, to, weight])

describe('the CPPN of HyperNEAT', () => {
  test.each([
    { hiddenLayerSizes: [], outputs: 2 },
    { hiddenLayerSizes: [8], outputs: 4 },
    { hiddenLayerSizes: [8, 8], outputs: 5 },
  ])(
    'has $outputs outputs with hidden layers $hiddenLayerSizes',
    ({ hiddenLayerSizes, outputs }) => {
      expect(
        createCPPNInitConfig({ hiddenLayerSizes, hiddenLayers: null })
      ).toEqual({ inputs: 5, outputs })
    }
  )

  test('counts the layers that are lists of points', () => {
    expect(
      createCPPNInitConfig({ hiddenLayerSizes: [8, 8], hiddenLayers: [] })
    ).toEqual({ inputs: 5, outputs: 2 })
  })

  test('paints each pair of layers with an output of its own', () => {
    // Inputs 0 and 1, hidden node 2, output 3.
    const genome = createGenomeWith(
      { hiddenLayerSizes: [1] },
      [0.25, 0.5, -0.75, 0],
      // An output without a link does not use its bias.
      [0, 1, 2].map((weightOutput) => [0, weightOutput, 0])
    )

    expect(linksOf(genome)).toEqual([
      [0, 2, 0.25],
      [1, 2, 0.25],
      [0, 3, -0.75],
      [1, 3, -0.75],
      [2, 3, 0.5],
    ])
  })

  test('reads how long a link is', () => {
    const genome = createGenomeWith(
      {
        hiddenLayerSizes: [],
        inputConfig: [
          [0, 0],
          [-1, 0],
        ],
        outputConfig: [[0.75, 1]],
      },
      [0, 0],
      [[4, 0, 1]]
    )

    const [near, far] = linksOf(genome)
    expect(near?.[2]).toBeCloseTo(1.25)
    expect(far?.[2]).toBeCloseTo(Math.hypot(1.75, 1))
  })

  test('paints the bias of a node with the last output, as a link from the middle', () => {
    const genome = createGenomeWith(
      { hiddenLayerSizes: [], outputConfig: [[0.75, 1]] },
      [0, 0.5],
      [[4, 1, 1]]
    )

    const biases = createPhenotype(genome)
      .actions.filter(isPhenotypeActivationAction)
      .map(([, node, bias]) => [node, bias])
    expect(biases).toEqual([
      [0, 0],
      [1, 0],
      [2, 1.75],
    ])
  })
})
