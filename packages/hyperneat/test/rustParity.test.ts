import {
  Activation,
  defaultNEATConfigOptions,
  isPhenotypeActivationAction,
  isPhenotypeLinkAction,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vite-plus/test'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultHyperNEATGenomeOptions,
} from '../src/index.js'

const weightOutput = toNodeKey(NodeType.Output, 0)
const biasOutput = toNodeKey(NodeType.Output, 1)

const createReferenceGenome = (
  inputs: number,
  outputs: number,
  hiddenLayerSizes: number[]
) => {
  const links = [
    [toNodeKey(NodeType.Input, 0), weightOutput, 0.4],
    [toNodeKey(NodeType.Input, 1), weightOutput, -0.3],
    [toNodeKey(NodeType.Input, 2), weightOutput, 0.2],
    [toNodeKey(NodeType.Input, 3), weightOutput, 0.5],
    [toNodeKey(NodeType.Input, 2), biasOutput, 0.1],
    [toNodeKey(NodeType.Input, 3), biasOutput, -0.25],
  ] as const

  return createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    {
      ...defaultHyperNEATGenomeOptions,
      initConfig: { inputs, outputs },
      hiddenLayerSizes,
      hiddenLayers: null,
      hiddenActivation: Activation.None,
      outputActivation: Activation.None,
      weightThreshold: 0.1,
    },
    { inputs: 4, outputs: 2 },
    {
      hiddenNodes: [],
      outputs: [
        [0, 0.15, Activation.None],
        [1, -0.2, Activation.None],
      ],
      links: links.map(([from, to, weight]) => [
        from,
        to,
        weight,
        toLinkKey(from, to),
      ]),
    }
  )
}

const sortedLinks = (
  phenotype: ReturnType<typeof createPhenotype>
): Array<[from: number, to: number, weight: number]> =>
  phenotype.actions
    .filter(isPhenotypeLinkAction)
    .map((action): [from: number, to: number, weight: number] => [
      action[1],
      action[2],
      action[3],
    ])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])

const sortedNonInputActivations = (
  phenotype: ReturnType<typeof createPhenotype>
): Array<[node: number, bias: number, activation: Activation]> => {
  const inputNodes = new Set(phenotype.inputs)
  return phenotype.actions
    .filter(isPhenotypeActivationAction)
    .filter((action) => !inputNodes.has(action[1]))
    .map((action): [node: number, bias: number, activation: Activation] => [
      action[1],
      action[2],
      action[3],
    ])
    .sort((a, b) => a[0] - b[0])
}

interface RustReferenceCase {
  name: string
  inputs: number
  outputs: number
  hiddenLayerSizes: number[]
  length: number
  outputIndexes: number[]
  links: Array<[from: number, to: number, weight: number]>
  activations: Array<[node: number, bias: number, activation: Activation]>
  probes: Array<[input: number[], output: number[]]>
}

// Generated from the original Rust implementation at 431d3bf with its
// production HyperNEAT Developer. Before inference, the temporary Project 03
// harness applies neat-js's documented P01-009 correction by zeroing external
// input biases; all other developed actions are unchanged.
const rustReferenceCases: RustReferenceCase[] = [
  {
    name: '2 inputs and 3 outputs without a hidden layer',
    inputs: 2,
    outputs: 3,
    hiddenLayerSizes: [],
    length: 5,
    outputIndexes: [2, 3, 4],
    links: [
      [0, 2, 0.35],
      [0, 3, 0.55],
      [0, 4, 0.75],
      [1, 2, 1.15],
      [1, 3, 1.35],
      [1, 4, 1.55],
    ],
    activations: [
      [2, -0.55, Activation.None],
      [3, -0.45, Activation.None],
      [4, -0.35, Activation.None],
    ],
    probes: [
      [
        [0.25, 0.5],
        [0.11249999999999993, 0.3625, 0.6124999999999999],
      ],
      [
        [-0.5, -0.25],
        [-1.0125000000000002, -1.0625, -1.1124999999999998],
      ],
    ],
  },
  {
    name: '3 inputs and 2 outputs through a two-node hidden layer',
    inputs: 3,
    outputs: 2,
    hiddenLayerSizes: [2],
    length: 7,
    outputIndexes: [5, 6],
    links: [
      [0, 3, -0.1500000000000001],
      [0, 4, 0.25],
      [1, 3, 0.25],
      [1, 4, 0.65],
      [2, 3, 0.65],
      [2, 4, 1.05],
      [3, 6, 0.45],
      [4, 5, 0.85],
      [4, 6, 1.25],
    ],
    activations: [
      [3, -0.3, Activation.None],
      [4, -0.1, Activation.None],
      [5, -0.55, Activation.None],
      [6, -0.35, Activation.None],
    ],
    probes: [
      [
        [0.25, 0.5, 0.75],
        [0.3637499999999999, 1.1175000000000002],
      ],
      [
        [-0.5, -0.25, 0],
        [-0.879375, -0.9637499999999999],
      ],
    ],
  },
]

describe('Rust HyperNEAT parity', () => {
  test.each(rustReferenceCases)('$name', (reference) => {
    const phenotype = createPhenotype(
      createReferenceGenome(
        reference.inputs,
        reference.outputs,
        reference.hiddenLayerSizes
      )
    )

    expect(phenotype.length).toBe(reference.length)
    expect(phenotype.inputs).toEqual(
      Array.from({ length: reference.inputs }, (_, index) => index)
    )
    expect(phenotype.outputs).toEqual(reference.outputIndexes)

    const links = sortedLinks(phenotype)
    expect(links).toHaveLength(reference.links.length)
    for (let i = 0; i < links.length; i++) {
      const actual = links[i] as (typeof links)[number]
      const expected = reference.links[i] as (typeof reference.links)[number]
      expect(actual[0]).toBe(expected[0])
      expect(actual[1]).toBe(expected[1])
      expect(actual[2]).toBeCloseTo(expected[2], 14)
    }

    const activations = sortedNonInputActivations(phenotype)
    expect(activations).toHaveLength(reference.activations.length)
    for (let i = 0; i < activations.length; i++) {
      const actual = activations[i] as (typeof activations)[number]
      const expected = reference.activations[
        i
      ] as (typeof reference.activations)[number]
      expect(actual[0]).toBe(expected[0])
      expect(actual[1]).toBeCloseTo(expected[1], 14)
      expect(actual[2]).toBe(expected[2])
    }

    // The original Rust developer applies the CPPN bias output to external
    // inputs. P01-009 intentionally corrects that behavior and excludes those
    // nodes from both developed biases and training coordinates.
    const inputNodes = new Set(phenotype.inputs)
    const inputActivations = phenotype.actions
      .filter(isPhenotypeActivationAction)
      .filter((action) => inputNodes.has(action[1]))
    expect(inputActivations.every((action) => action[2] === 0)).toBe(true)

    const executor = createExecutor(phenotype)
    for (const [input, expected] of reference.probes) {
      const actual = executor.forward(input)
      expect(actual).toHaveLength(expected.length)
      for (let i = 0; i < actual.length; i++) {
        expect(actual[i]).toBeCloseTo(expected[i] as number, 14)
      }
    }
  })
})
