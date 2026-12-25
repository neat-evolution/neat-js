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
  defaultESHyperNEATGenomeOptions,
} from '../src/index.js'

const weightOutput = toNodeKey(NodeType.Output, 0)
const biasOutput = toNodeKey(NodeType.Output, 1)

const createReferenceGenome = (inputs: number, outputs: number) => {
  const links = [
    [toNodeKey(NodeType.Input, 0), weightOutput, 3],
    [toNodeKey(NodeType.Input, 1), weightOutput, 2],
    [toNodeKey(NodeType.Input, 2), weightOutput, -3],
    [toNodeKey(NodeType.Input, 3), weightOutput, -2],
    [toNodeKey(NodeType.Input, 2), biasOutput, 0.1],
    [toNodeKey(NodeType.Input, 3), biasOutput, -0.25],
  ] as const

  return createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    {
      ...defaultESHyperNEATGenomeOptions,
      initConfig: { inputs, outputs },
      initialResolution: 3,
      maxResolution: 4,
      iterationLevel: 1,
      maxDiscoveries: 16,
      maxOutgoing: 2,
      hiddenActivation: Activation.None,
      outputActivation: Activation.None,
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

type CoordinateLink = [
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  weight: number,
]
type CoordinateNode = [
  x: number,
  y: number,
  bias: number,
  activation: Activation,
]
/** A link named by the biases of its endpoints, which are unique per point. */
type BiasedLink = [fromBias: number, toBias: number, weight: number]

const compareNumbers = (a: readonly number[], b: readonly number[]): number => {
  for (let i = 0; i < a.length; i++) {
    const difference = (a[i] as number) - (b[i] as number)
    // Developed values may differ in the last bits.
    if (Math.abs(difference) > 1e-9) return difference
  }
  return 0
}

const getReferenceLinks = (reference: RustReferenceCase): BiasedLink[] => {
  const biasAt = (x: number, y: number): number =>
    reference.nodes.find((node) => node[0] === x && node[1] === y)?.[2] ?? 0
  return reference.links
    .map(
      ([x0, y0, x1, y1, weight]): BiasedLink => [
        biasAt(x0, y0),
        biasAt(x1, y1),
        weight,
      ]
    )
    .sort(compareNumbers)
}

const getDevelopedLinks = (
  phenotype: ReturnType<typeof createPhenotype>
): BiasedLink[] => {
  const biases = new Map(
    phenotype.actions
      .filter(isPhenotypeActivationAction)
      .map((action) => [action[1], action[2]])
  )
  return phenotype.actions
    .filter(isPhenotypeLinkAction)
    .map(
      ([, from, to, weight]): BiasedLink => [
        biases.get(from) ?? 0,
        biases.get(to) ?? 0,
        weight,
      ]
    )
    .sort(compareNumbers)
}

interface RustReferenceCase {
  name: string
  inputs: number
  outputs: number
  length: number
  links: CoordinateLink[]
  nodes: CoordinateNode[]
  probes: Array<[input: number[], output: number[]]>
}

// Generated from the original Rust production ES-HyperNEAT Developer at
// 431d3bf. Hidden node indexes originate in a Rust HashSet, so nodes are
// matched by their developed bias instead of incidental numeric ordering.
// External input biases are normalized to zero per the P01-009 correction.
const rustReferenceCases: RustReferenceCase[] = [
  {
    name: '1 input and 1 output with two retained discovery layers',
    inputs: 1,
    outputs: 1,
    length: 6,
    links: [
      [0, -1, 0.875, 0.625, -5.725],
      [0, -1, 0.875, 0.875, -6.225],
      [-0.875, -0.875, 0, 1, -6.225],
      [-0.875, -0.625, 0, 1, -5.725],
      [0.875, 0.625, -0.875, -0.875, 8.4],
      [0.875, 0.625, -0.875, -0.625, 7.9],
      [0.875, 0.875, -0.875, -0.875, 8.9],
      [0.875, 0.875, -0.875, -0.625, 8.4],
    ],
    nodes: [
      [-0.875, -0.875, -0.06875, Activation.None],
      [-0.875, -0.625, -0.13125, Activation.None],
      [0, 1, -0.45, Activation.None],
      [0.875, 0.625, -0.26875, Activation.None],
      [0.875, 0.875, -0.33125, Activation.None],
    ],
    probes: [
      [[0.25], [361.85121875]],
      [[-0.5], [-540.04515625]],
    ],
  },
  {
    name: '2 inputs and 1 output after disconnected-input pruning',
    inputs: 2,
    outputs: 1,
    length: 5,
    links: [
      [1, -1, -0.875, -0.875, 5.525],
      [1, -1, -0.875, -0.625, 5.025],
      [-0.875, -0.875, 0, 1, -6.225],
      [-0.875, -0.625, 0, 1, -5.725],
    ],
    nodes: [
      [-0.875, -0.875, -0.06875, Activation.None],
      [-0.875, -0.625, -0.13125, Activation.None],
      [0, 1, -0.45, Activation.None],
    ],
    probes: [
      [[0.25, 0.5], [-30.85125]],
      [[-0.5, -0.25], [16.519687500000003]],
    ],
  },
]

describe('Rust ES-HyperNEAT parity', () => {
  test.each(rustReferenceCases)('$name', (reference) => {
    const phenotype = createPhenotype(
      createReferenceGenome(reference.inputs, reference.outputs)
    )

    expect(phenotype.length).toBe(reference.length)
    expect(phenotype.inputs).toEqual(
      Array.from({ length: reference.inputs }, (_, index) => index)
    )
    expect(phenotype.outputs).toEqual(
      Array.from(
        { length: reference.outputs },
        (_, index) => reference.length - reference.outputs + index
      )
    )

    const links = getDevelopedLinks(phenotype)
    const expectedLinks = getReferenceLinks(reference)
    expect(links).toHaveLength(expectedLinks.length)
    for (let i = 0; i < links.length; i++) {
      const actual = links[i] as BiasedLink
      const expected = expectedLinks[i] as BiasedLink
      for (let valueIndex = 0; valueIndex < actual.length; valueIndex++) {
        expect(actual[valueIndex]).toBeCloseTo(
          expected[valueIndex] as number,
          14
        )
      }
    }

    const inputNodes = new Set(phenotype.inputs)
    const inputActivations = phenotype.actions
      .filter(isPhenotypeActivationAction)
      .filter((action) => inputNodes.has(action[1]))
    expect(inputActivations.every((action) => action[2] === 0)).toBe(true)

    const nodes = phenotype.actions
      .filter(isPhenotypeActivationAction)
      .filter((action) => !inputNodes.has(action[1]))
      .sort((a, b) => a[2] - b[2])
    const expectedNodes = [...reference.nodes].sort((a, b) => a[2] - b[2])
    expect(nodes).toHaveLength(expectedNodes.length)
    for (let i = 0; i < nodes.length; i++) {
      expect(nodes[i]?.[2]).toBeCloseTo(expectedNodes[i]?.[2] as number, 14)
      expect(nodes[i]?.[3]).toBe(expectedNodes[i]?.[3])
    }

    const executor = createExecutor(phenotype)
    for (const [input, expected] of reference.probes) {
      const actual = executor.forward(input)
      expect(actual).toHaveLength(expected.length)
      for (let i = 0; i < actual.length; i++) {
        expect(actual[i]).toBeCloseTo(expected[i] as number, 12)
      }
    }
  })
})
