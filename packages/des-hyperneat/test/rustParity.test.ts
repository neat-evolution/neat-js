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
import { describe, expect, test } from 'vite-plus/test'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultDESHyperNEATGenomeOptions,
  topologyInitConfig,
} from '../src/index.ts'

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
    initialSearchDepth: 3,
    maxSearchDepth: 4,
    iterationLevel: 1,
    maxDiscoveries: 16,
    maxOutgoing: 2,
    maxInputSubstrateDepth: 1,
    maxOutputSubstrateDepth: 0,
    maxHiddenSubstrateDepth: 1,
    hiddenActivation: Activation.None,
    outputActivation: Activation.None,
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

// Generated from the original Rust production DES-HyperNEAT Developer at
// 431d3bf. The 2→1 environment is deliberately different from the historical
// 4→3 fixture corpus. Each input reaches the output through its own hidden node;
// paths are compared because Rust HashSet iteration changes hidden-node indexes.
describe('Rust DES-HyperNEAT parity', () => {
  test('develops and executes a non-historical environment shape', () => {
    const phenotype = createPhenotype(createReferenceGenome())

    expect(phenotype.length).toBe(7)
    expect(phenotype.inputs).toEqual([0, 1])
    expect(phenotype.outputs).toEqual([6])

    const links = phenotype.actions.filter(isPhenotypeLinkAction)
    expect(links).toHaveLength(4)
    const expectedPaths = [
      [-7.225, 2.2625],
      [7.525, -2.1125],
    ] as const
    for (const [input, [toHidden, toOutput]] of expectedPaths.entries()) {
      const first = links.find((link) => link[1] === input)
      const second = links.find((link) => link[1] === first?.[2])
      expect(first?.[3]).toBeCloseTo(toHidden, 14)
      expect(second?.[3]).toBeCloseTo(toOutput, 14)
      expect(second?.[2]).toBe(6)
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
