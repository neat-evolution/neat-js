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
  defaultCPPNGenomeOptions,
} from '../src/index.ts'

const input0 = toNodeKey(NodeType.Input, 0)
const input1 = toNodeKey(NodeType.Input, 1)
const hidden0 = toNodeKey(NodeType.Hidden, 0)
const output0 = toNodeKey(NodeType.Output, 0)
const output1 = toNodeKey(NodeType.Output, 1)
const output2 = toNodeKey(NodeType.Output, 2)

const createReferenceGenome = () => {
  const links = [
    [input0, hidden0, 0.75],
    [hidden0, output0, 1],
    [input1, output1, -0.5],
    [input0, output2, 1.25],
    [hidden0, output2, -0.4],
  ] as const

  return createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    { ...defaultCPPNGenomeOptions },
    { inputs: 2, outputs: 3 },
    {
      hiddenNodes: [[0, 0.2, Activation.Tanh]],
      outputs: [
        [0, -0.1, Activation.Sine],
        [1, 0.3, Activation.Abs],
        [2, -0.2, Activation.None],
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

// Generated from the original Rust production CPPN Developer at 431d3bf.
// This 2→3 case establishes that the public CPPN API is not restricted to the
// 4-coordinate/2-channel shape used by HyperNEAT-family generators.
describe('Rust CPPN parity', () => {
  test('develops and executes a generalized mixed-activation CPPN', () => {
    const phenotype = createPhenotype(createReferenceGenome())

    expect(phenotype.length).toBe(6)
    expect(phenotype.inputs).toEqual([0, 1])
    expect(phenotype.outputs).toEqual([3, 4, 5])

    const links = phenotype.actions
      .filter(isPhenotypeLinkAction)
      .map((action): [from: number, to: number, weight: number] => [
        action[1],
        action[2],
        action[3],
      ])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
    const expectedLinks: typeof links = [
      [0, 2, 0.75],
      [0, 5, 1.25],
      [1, 4, -0.5],
      [2, 3, 1],
      [2, 5, -0.4],
    ]
    expect(links).toHaveLength(expectedLinks.length)
    for (let i = 0; i < links.length; i++) {
      const actual = links[i] as (typeof links)[number]
      const expected = expectedLinks[i] as (typeof expectedLinks)[number]
      expect(actual[0]).toBe(expected[0])
      expect(actual[1]).toBe(expected[1])
      expect(actual[2]).toBeCloseTo(expected[2], 14)
    }

    const activations = phenotype.actions
      .filter(isPhenotypeActivationAction)
      .map((action): [node: number, bias: number, activation: Activation] => [
        action[1],
        action[2],
        action[3],
      ])
      .sort((a, b) => a[0] - b[0])
    expect(activations).toEqual([
      [0, 0, Activation.None],
      [1, 0, Activation.None],
      [2, 0.2, Activation.Tanh],
      [3, -0.1, Activation.Sine],
      [4, 0.3, Activation.Abs],
      [5, -0.2, Activation.None],
    ])

    const probes: Array<[input: number[], output: number[]]> = [
      [
        [0.25, -0.5],
        [0.5127681525372021, 0.55, -0.03518120025874463],
      ],
      [
        [-1, 0.75],
        [-0.9324155865605068, 0.07500000000000001, -1.249791915523906],
      ],
      [
        [0, 0],
        [0.19352189533514186, 0.3, -0.2789501280899616],
      ],
    ]
    const executor = createExecutor(phenotype)
    for (const [input, expected] of probes) {
      const actual = executor.forward(input)
      expect(actual).toHaveLength(expected.length)
      for (let i = 0; i < actual.length; i++) {
        expect(actual[i]).toBeCloseTo(expected[i] as number, 14)
      }
    }
  })
})
