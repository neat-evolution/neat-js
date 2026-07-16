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
  defaultNEATGenomeOptions,
} from '../src/index.js'

const input0 = toNodeKey(NodeType.Input, 0)
const input1 = toNodeKey(NodeType.Input, 1)
const input2 = toNodeKey(NodeType.Input, 2)
const hidden0 = toNodeKey(NodeType.Hidden, 0)
const output0 = toNodeKey(NodeType.Output, 0)
const output1 = toNodeKey(NodeType.Output, 1)

const createReferenceGenome = () => {
  const links = [
    [input2, hidden0, 1.2],
    [hidden0, output0, 1],
    [input0, output0, 0.5],
    [input1, output1, -0.75],
    [hidden0, output1, 0.3],
  ] as const

  return createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    {
      ...defaultNEATGenomeOptions,
      hiddenActivation: Activation.Sigmoid,
      outputActivation: Activation.Sigmoid,
    },
    { inputs: 3, outputs: 2 },
    {
      hiddenNodes: [0],
      links: links.map(([from, to, weight]) => [
        from,
        to,
        weight,
        toLinkKey(from, to),
      ]),
    }
  )
}

// Generated from the original Rust production NEAT Developer at 431d3bf.
// Its input actions intentionally use the hidden Sigmoid activation before
// propagation; this test preserves that observable legacy behavior.
describe('Rust NEAT parity', () => {
  test('develops and executes a mixed direct and hidden topology', () => {
    const phenotype = createPhenotype(createReferenceGenome())

    expect(phenotype.length).toBe(6)
    expect(phenotype.inputs).toEqual([0, 1, 2])
    expect(phenotype.outputs).toEqual([4, 5])
    expect(phenotype.trainableBiases).toBe(false)

    const links = phenotype.actions
      .filter(isPhenotypeLinkAction)
      .map((action): [from: number, to: number, weight: number] => [
        action[1],
        action[2],
        action[3],
      ])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
    const expectedLinks: typeof links = [
      [0, 4, 0.5],
      [1, 5, -0.75],
      [2, 3, 1.2],
      [3, 4, 1],
      [3, 5, 0.3],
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
    expect(activations).toEqual(
      Array.from(
        { length: phenotype.length },
        (_, node): [number, number, Activation] => [node, 0, Activation.Sigmoid]
      )
    )

    const probes: Array<[input: number[], output: number[]]> = [
      [
        [0.25, -0.5, 0.75],
        [0.7259688398926998, 0.4812082565212662],
      ],
      [
        [-1, 0.5, -0.25],
        [0.681978155289724, 0.4308650986990206],
      ],
      [
        [0, 0, 0],
        [0.7100560549580431, 0.45479797414619927],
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
