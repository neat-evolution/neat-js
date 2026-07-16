import {
  Activation,
  defaultNEATConfigOptions,
  isPhenotypeActivationAction,
  isPhenotypeLinkAction,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import type { CPPNGenomeFactoryOptions } from '@neat-evolution/cppn'
import { createExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultDESHyperNEATGenomeOptions,
  topologyInitConfig,
} from '../src/index.js'

const createReferenceCPPN = (): CPPNGenomeFactoryOptions => {
  const weightOutput = toNodeKey(NodeType.Output, 0)
  const biasOutput = toNodeKey(NodeType.Output, 1)
  const links = [
    [toNodeKey(NodeType.Input, 0), weightOutput, 3],
    [toNodeKey(NodeType.Input, 1), weightOutput, 2],
    [toNodeKey(NodeType.Input, 2), weightOutput, -3],
    [toNodeKey(NodeType.Input, 3), weightOutput, -2],
    [toNodeKey(NodeType.Input, 2), biasOutput, 0.1],
    [toNodeKey(NodeType.Input, 3), biasOutput, -0.25],
  ] as const

  return {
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
}

const createReferenceGenome = () => {
  const initConfig = { inputs: 2, outputs: 1 }
  const options = {
    ...defaultDESHyperNEATGenomeOptions,
    initConfig,
    initialResolution: 3,
    maxResolution: 4,
    iterationLevel: 1,
    maxDiscoveries: 16,
    maxOutgoing: 2,
    maxInputSubstrateDepth: 1,
    maxOutputSubstrateDepth: 0,
    maxHiddenSubstrateDepth: 1,
    hiddenActivation: Activation.None,
    outputActivation: Activation.None,
    enableBackprop: true,
    useBias: false,
  }
  const input = toNodeKey(NodeType.Input, 0)
  const output = toNodeKey(NodeType.Output, 0)
  const cppn = createReferenceCPPN()

  return createGenome(
    createConfig({
      neat: defaultNEATConfigOptions,
      cppn: defaultNEATConfigOptions,
    }),
    createState(),
    options,
    topologyInitConfig(initConfig, options),
    {
      inputs: [[0, cppn, 1]],
      hiddenNodes: [],
      outputs: [[0, cppn, 0]],
      links: [[input, output, 0.5, toLinkKey(input, output), cppn, 1]],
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

const compareCoordinateLinks = (a: CoordinateLink, b: CoordinateLink): number =>
  a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || a[4] - b[4]

// Generated from the original Rust production DES-HyperNEAT Developer at
// 431d3bf. The 2→1 environment is deliberately different from the historical
// 4→3 fixture corpus. Coordinate topology is stable even when Rust HashSet
// iteration changes incidental hidden-node indexes.
describe('Rust DES-HyperNEAT parity', () => {
  test('develops and executes a non-historical environment shape', () => {
    const phenotype = createPhenotype(createReferenceGenome())

    expect(phenotype.length).toBe(7)
    expect(phenotype.inputs).toEqual([0, 1])
    expect(phenotype.outputs).toEqual([6])
    expect(phenotype.trainableBiases).toBe(false)
    expect(phenotype.coordinateMap?.nodeCoords).toEqual([])

    const linkCoords = phenotype.coordinateMap?.linkCoords
    if (linkCoords == null) {
      throw new Error('Expected DES-HyperNEAT link coordinates')
    }
    const links = linkCoords
      .map((coord): CoordinateLink => {
        const action = phenotype.actions[coord.actionIndex]
        if (action == null || !isPhenotypeLinkAction(action)) {
          throw new Error('Expected a link action for every link coordinate')
        }
        return [coord.x0, coord.y0, coord.x1, coord.y1, action[3]]
      })
      .sort(compareCoordinateLinks)
    const expectedLinks = (
      [
        [-1, 0, 0.875, 0.875, -7.225],
        [-0.875, -0.875, 0, 0, -2.1125],
        [0.875, 0.875, 0, 0, 2.2625],
        [1, 0, -0.875, -0.875, 7.525],
      ] satisfies CoordinateLink[]
    ).sort(compareCoordinateLinks)
    expect(links).toHaveLength(expectedLinks.length)
    for (let i = 0; i < links.length; i++) {
      const actual = links[i] as CoordinateLink
      const expected = expectedLinks[i] as CoordinateLink
      for (let valueIndex = 0; valueIndex < actual.length; valueIndex++) {
        expect(actual[valueIndex]).toBeCloseTo(
          expected[valueIndex] as number,
          14
        )
      }
    }

    const activations = phenotype.actions.filter(isPhenotypeActivationAction)
    expect(activations).toHaveLength(5)
    expect(
      activations.every(
        (action) => action[2] === 0 && action[3] === Activation.None
      )
    ).toBe(true)

    const probes: Array<[input: number[], output: number[]]> = [
      [[0.25, 0.5], [-12.034921875]],
      [[-0.5, -0.25], [12.147421875000001]],
    ]
    const executor = createExecutor(phenotype)
    for (const [input, expected] of probes) {
      const actual = executor.forward(input)
      expect(actual).toHaveLength(expected.length)
      for (let i = 0; i < actual.length; i++) {
        expect(actual[i]).toBeCloseTo(expected[i] as number, 12)
      }
    }
  })
})
