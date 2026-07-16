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
import { describe, expect, test } from 'vitest'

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
      enableBackprop: true,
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

const compareCoordinateLinks = (a: CoordinateLink, b: CoordinateLink): number =>
  a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || a[4] - b[4]

const compareCoordinateNodes = (a: CoordinateNode, b: CoordinateNode): number =>
  a[0] - b[0] || a[1] - b[1] || a[2] - b[2]

const sortedCoordinateLinks = (...links: CoordinateLink[]): CoordinateLink[] =>
  links.sort(compareCoordinateLinks)

const sortedCoordinateNodes = (...nodes: CoordinateNode[]): CoordinateNode[] =>
  nodes.sort(compareCoordinateNodes)

const getCoordinateLinks = (
  phenotype: ReturnType<typeof createPhenotype>
): CoordinateLink[] => {
  const linkCoords = phenotype.coordinateMap?.linkCoords
  if (linkCoords == null)
    throw new Error('Expected ES-HyperNEAT link coordinates')

  return linkCoords
    .map((coord): CoordinateLink => {
      const action = phenotype.actions[coord.actionIndex]
      if (action == null || !isPhenotypeLinkAction(action)) {
        throw new Error('Expected a link action for every link coordinate')
      }
      return [coord.x0, coord.y0, coord.x1, coord.y1, action[3]]
    })
    .sort(compareCoordinateLinks)
}

const getCoordinateNodes = (
  phenotype: ReturnType<typeof createPhenotype>
): CoordinateNode[] => {
  const nodeCoords = phenotype.coordinateMap?.nodeCoords
  if (nodeCoords == null)
    throw new Error('Expected ES-HyperNEAT node coordinates')

  return nodeCoords
    .map((coord): CoordinateNode => {
      const action = phenotype.actions[coord.actionIndex]
      if (action == null || !isPhenotypeActivationAction(action)) {
        throw new Error(
          'Expected an activation action for every node coordinate'
        )
      }
      return [coord.x, coord.y, action[2], action[3]]
    })
    .sort(compareCoordinateNodes)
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
// 431d3bf. Hidden node indexes originate in a Rust HashSet, so the stable
// coordinate topology is compared instead of incidental numeric ordering.
// External input biases are normalized to zero per the P01-009 correction.
const rustReferenceCases: RustReferenceCase[] = [
  {
    name: '1 input and 1 output with two retained discovery layers',
    inputs: 1,
    outputs: 1,
    length: 6,
    links: sortedCoordinateLinks(
      [0, -1, 0.875, 0.625, -5.725],
      [0, -1, 0.875, 0.875, -6.225],
      [-0.875, -0.875, 0, 1, -6.225],
      [-0.875, -0.625, 0, 1, -5.725],
      [0.875, 0.625, -0.875, -0.875, 8.4],
      [0.875, 0.625, -0.875, -0.625, 7.9],
      [0.875, 0.875, -0.875, -0.875, 8.9],
      [0.875, 0.875, -0.875, -0.625, 8.4]
    ),
    nodes: sortedCoordinateNodes(
      [-0.875, -0.875, -0.06875, Activation.None],
      [-0.875, -0.625, -0.13125, Activation.None],
      [0, 1, -0.45, Activation.None],
      [0.875, 0.625, -0.26875, Activation.None],
      [0.875, 0.875, -0.33125, Activation.None]
    ),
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
    links: sortedCoordinateLinks(
      [1, -1, -0.875, -0.875, 5.525],
      [1, -1, -0.875, -0.625, 5.025],
      [-0.875, -0.875, 0, 1, -6.225],
      [-0.875, -0.625, 0, 1, -5.725]
    ),
    nodes: sortedCoordinateNodes(
      [-0.875, -0.875, -0.06875, Activation.None],
      [-0.875, -0.625, -0.13125, Activation.None],
      [0, 1, -0.45, Activation.None]
    ),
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

    const links = getCoordinateLinks(phenotype)
    expect(links).toHaveLength(reference.links.length)
    for (let i = 0; i < links.length; i++) {
      const actual = links[i] as CoordinateLink
      const expected = reference.links[i] as CoordinateLink
      for (let valueIndex = 0; valueIndex < actual.length; valueIndex++) {
        expect(actual[valueIndex]).toBeCloseTo(
          expected[valueIndex] as number,
          14
        )
      }
    }

    const nodes = getCoordinateNodes(phenotype)
    expect(nodes).toHaveLength(reference.nodes.length)
    for (let i = 0; i < nodes.length; i++) {
      const actual = nodes[i] as CoordinateNode
      const expected = reference.nodes[i] as CoordinateNode
      expect(actual[0]).toBeCloseTo(expected[0], 14)
      expect(actual[1]).toBeCloseTo(expected[1], 14)
      expect(actual[2]).toBeCloseTo(expected[2], 14)
      expect(actual[3]).toBe(expected[3])
    }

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
        expect(actual[i]).toBeCloseTo(expected[i] as number, 12)
      }
    }
  })
})
