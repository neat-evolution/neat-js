import {
  Activation,
  defaultNEATConfigOptions,
  type InitConfig,
  isPhenotypeActivationAction,
  type LinkKey,
  NodeType,
  PhenotypeActionType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createPhenotype as createCPPNPhenotype } from '@neat-evolution/cppn'
import { createExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vite-plus/test'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  type DESHyperNEATGenome,
  type DESHyperNEATGenomeFactoryOptions,
  type DESHyperNEATGenomeOptions,
  defaultDESHyperNEATGenomeOptions,
  topologyInitConfig,
} from '../src/index.ts'

import { type TestCase, testCases } from './fixtures/genotype_actions/index.ts'

const createTestGenome = (
  factoryOptions: DESHyperNEATGenomeFactoryOptions,
  initConfig: InitConfig,
  optionOverrides: Partial<DESHyperNEATGenomeOptions> = {}
): DESHyperNEATGenome => {
  const genomeOptions: DESHyperNEATGenomeOptions = {
    ...defaultDESHyperNEATGenomeOptions,
    hiddenActivation: Activation.None,
    ...optionOverrides,
    initConfig,
  }

  return createGenome(
    createConfig({
      neat: defaultNEATConfigOptions,
      cppn: defaultNEATConfigOptions,
    }),
    createState(),
    genomeOptions,
    topologyInitConfig(initConfig, genomeOptions),
    factoryOptions
  )
}

const getFirstFactoryOptions = (): DESHyperNEATGenomeFactoryOptions => {
  const testCase = testCases[0]
  if (testCase == null) throw new Error('Expected at least one DES fixture')
  return testCase.factoryOptions
}

const getConnectedFactoryOptions = (): DESHyperNEATGenomeFactoryOptions => {
  const testCase = testCases.find(({ phenotype }) =>
    phenotype.actions.some(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        phenotype.outputs.includes(action[1])
    )
  )
  if (testCase == null) throw new Error('Expected a connected DES fixture')
  return testCase.factoryOptions
}

const setConstantCPPNBiasOutput = (
  cppn: NonNullable<ReturnType<DESHyperNEATGenome['getNodeCPPN']>>,
  bias: number
): void => {
  const biasOutputKey = toNodeKey(NodeType.Output, 1)
  const biasOutput = cppn.getNodeByKey(biasOutputKey)
  if (biasOutput == null) throw new Error('Expected CPPN bias output')
  biasOutput.bias = bias
  biasOutput.activation = Activation.Linear
  for (const link of cppn.links.values()) {
    if (link.to === biasOutputKey) {
      link.weight = 0
      cppn.connections.setEdge(link.from, link.to, 0)
    }
  }
}

const createBiasedGenome = (): DESHyperNEATGenome => {
  const genome = createTestGenome(
    structuredClone(getConnectedFactoryOptions()),
    { inputs: 4, outputs: 3 },
    {
      useBias: true,
      hiddenActivation: Activation.Linear,
      outputActivation: Activation.Linear,
    }
  )
  for (const nodeMap of [genome.inputs, genome.hiddenNodes, genome.outputs]) {
    for (const node of nodeMap.values()) {
      node.bias = 0.3
      setConstantCPPNBiasOutput(node.cppn, 0.2)
    }
  }
  for (const link of genome.links.values()) {
    setConstantCPPNBiasOutput(link.cppn, 0.8)
  }
  return genome
}

describe('createPhenotype', () => {
  test.each([...testCases.entries()])(
    'should export the same factoryOptions for test case #%d',
    (_index, testCase: TestCase) => {
      const { genome, factoryOptions } = testCase
      const result = genome.toFactoryOptions()
      expect(result).toEqual(factoryOptions)
    }
  )

  test.each([...testCases.entries()])(
    'should have the correct connections for test case #%d',
    (_index, testCase: TestCase) => {
      const { genome, connections } = testCase
      const result = Array.from(genome.connections.connections())
      // same number of connections
      expect(result.length).toEqual(connections.length)

      // same links (may be in different order)
      const linkKeys = new Set<LinkKey>()
      for (const [from, to] of connections) {
        const key = toLinkKey(from, to)
        linkKeys.add(key)
      }
      for (const [from, to] of result) {
        const key = toLinkKey(from, to)
        expect(linkKeys.has(key)).toBeTruthy()
      }
    }
  )

  test.each([...testCases.entries()])(
    'should create a phenotype for test case #%d',
    (_index, testCase: TestCase) => {
      const { genome, phenotype } = testCase
      const result = createPhenotype(genome)
      expect(result.length).toEqual(phenotype.length)
      expect(result.inputs).toEqual(phenotype.inputs)
      expect(result.outputs).toEqual(phenotype.outputs)
      expect(result.actions.length).toEqual(phenotype.actions.length)
    }
  )

  test.each([...testCases.entries()])(
    'matches Rust forward outputs for test case #%d',
    (_index, testCase: TestCase) => {
      const actual = createExecutor(createPhenotype(testCase.genome))
      const reference = createExecutor(testCase.phenotype)
      const inputCount = testCase.phenotype.inputs.length
      const probes = [
        new Array<number>(inputCount).fill(0),
        Array.from(
          { length: inputCount },
          (_, i) => (i + 1) / (inputCount + 1)
        ),
        Array.from(
          { length: inputCount },
          (_, i) => (i % 2 === 0 ? -1 : 1) * (i + 1) * 0.2
        ),
      ]
      for (const probe of probes) {
        const result = actual.forward(probe)
        const expected = reference.forward(probe)
        for (let i = 0; i < expected.length; i++) {
          expect(result[i]).toBeCloseTo(expected[i] as number, 12)
        }
      }
    }
  )

  test('places outputs at the end of the phenotype for non-historical I/O counts', () => {
    const initConfig = { inputs: 1, outputs: 2 }
    const genome = createTestGenome(getFirstFactoryOptions(), initConfig)

    const phenotype = createPhenotype(genome)

    expect(phenotype.outputs).toEqual([
      phenotype.length - initConfig.outputs,
      phenotype.length - 1,
    ])
    expect(phenotype.outputs.every((index) => index < phenotype.length)).toBe(
      true
    )
  })

  test('reads the inputs as they are', () => {
    const genome = createTestGenome(
      getConnectedFactoryOptions(),
      { inputs: 4, outputs: 3 },
      { hiddenActivation: Activation.Sigmoid }
    )
    const { actions, inputs } = createPhenotype(genome)

    for (const action of actions.filter(isPhenotypeActivationAction)) {
      const isInput = inputs.includes(action[1])
      if (isInput) expect(action.slice(2)).toEqual([0, Activation.None])
      else expect(action[3]).not.toBe(Activation.None)
    }
  })

  test('preserves adjacent output activation group boundaries', () => {
    const outputActivation = [
      [2, Activation.Softmax],
      [2, Activation.Softmax],
      [3, Activation.Softmax],
      [1, Activation.Linear],
    ] as const
    const genome = createTestGenome(
      getFirstFactoryOptions(),
      { inputs: 1, outputs: 8 },
      { outputActivation }
    )

    expect(createPhenotype(genome).outputActivationGroups).toEqual(
      outputActivation
    )
  })

  test('adds each topology node bias to the bias from its own node CPPN', () => {
    const genome = createBiasedGenome()
    // Distinct topology biases identify which node a developed bias came from.
    const expectedBiases: number[] = []
    let offset = 0
    for (const nodeMap of [genome.inputs, genome.hiddenNodes, genome.outputs]) {
      for (const node of nodeMap.values()) {
        node.bias = 0.3 + offset
        offset += 0.01
        const [, cppnBias] = createExecutor(
          createCPPNPhenotype(node.cppn)
        ).forward([0, 0, 0, 0])
        expectedBiases.push(node.bias + (cppnBias as number))
      }
    }
    const phenotype = createPhenotype(genome)
    const inputNodes = new Set(phenotype.inputs)
    const matched = new Set<number>()
    for (const action of phenotype.actions) {
      if (
        action[0] !== PhenotypeActionType.Activation ||
        inputNodes.has(action[1])
      ) {
        continue
      }
      const owner = expectedBiases.findIndex(
        (bias) => Math.abs(bias - action[2]) < 1e-12
      )
      expect(owner, `bias ${action[2]}`).toBeGreaterThanOrEqual(0)
      matched.add(owner)
    }
    expect(matched.size).toBeGreaterThan(1)
  })

  test('keeps external inputs unbiased and develops external output biases', () => {
    const genome = createBiasedGenome()
    const phenotype = createPhenotype(genome)
    const inputActivation = phenotype.actions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.inputs[0]
    )
    const outputActivation = phenotype.actions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.outputs[0]
    )

    expect(inputActivation?.[2] ?? 0).toBe(0)
    expect(outputActivation?.[2]).toBeCloseTo(0.5, 12)
  })

  test('preserves topology-node biases through factory options', () => {
    const genome = createBiasedGenome()
    const outputKey = toNodeKey(NodeType.Output, 0)
    const output = genome.getNodeByKey(outputKey)
    if (output == null) throw new Error('Expected DES output node')
    output.bias = 0.75

    const factoryOptions = genome.toFactoryOptions()
    const outputData = factoryOptions.outputs.find(([id]) => id === 0)
    expect(outputData?.[3]).toBe(0.75)

    const rebuilt = createTestGenome(
      factoryOptions,
      { inputs: 4, outputs: 3 },
      {
        useBias: true,
      }
    )
    expect(rebuilt.getNodeByKey(outputKey)?.bias).toBe(0.75)
  })
})

test('two inputs of one node cannot have the same place', () => {
  const genome = createTestGenome(
    getFirstFactoryOptions(),
    { inputs: 2, outputs: 1 },
    {
      inputConfig: [
        [
          [0.5, 0],
          [0.5, 0],
        ],
      ],
    }
  )
  expect(() => createPhenotype(genome)).toThrow('same place')
})
