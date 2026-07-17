import {
  Activation,
  defaultNEATConfigOptions,
  type InitConfig,
  type LinkKey,
  NodeType,
  PhenotypeActionType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createPhenotype as createCPPNPhenotype } from '@neat-evolution/cppn'
import {
  createExecutor,
  createTrainableExecutor,
} from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  DESHyperNEATAlgorithm,
  type DESHyperNEATGenome,
  type DESHyperNEATGenomeFactoryOptions,
  type DESHyperNEATGenomeOptions,
  defaultDESHyperNEATGenomeOptions,
  topologyInitConfig,
} from '../src/index.js'

import { type TestCase, testCases } from './fixtures/genotype_actions/index.js'

const createTestGenome = (
  factoryOptions: DESHyperNEATGenomeFactoryOptions,
  initConfig: InitConfig,
  optionOverrides: Partial<DESHyperNEATGenomeOptions> = {}
): DESHyperNEATGenome => {
  const genomeOptions: DESHyperNEATGenomeOptions = {
    ...defaultDESHyperNEATGenomeOptions,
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

const withDifferentiableCPPNs = (
  factoryOptions: DESHyperNEATGenomeFactoryOptions
): DESHyperNEATGenomeFactoryOptions => {
  const clone = structuredClone(factoryOptions)
  const cppns = [
    ...clone.inputs.map((node) => node[1]),
    ...clone.hiddenNodes.map((node) => node[1]),
    ...clone.outputs.map((node) => node[1]),
    ...clone.links.map((link) => link[4]),
  ]
  for (const cppn of cppns) {
    for (const node of [...cppn.hiddenNodes, ...cppn.outputs]) {
      node[2] = Activation.Linear
    }
  }
  return clone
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

const createBiasOwnershipGenome = (): DESHyperNEATGenome => {
  const genome = createTestGenome(
    structuredClone(getConnectedFactoryOptions()),
    { inputs: 4, outputs: 3 },
    {
      enableBackprop: true,
      useBias: true,
      hiddenActivation: Activation.Linear,
      outputActivation: Activation.Linear,
      cppnLearningRate: 0.2,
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
  test('rejects trainable construction without indirect ownership metadata', () => {
    const factoryOptions = getFirstFactoryOptions()
    const genome = createTestGenome(
      factoryOptions,
      { inputs: 4, outputs: 3 },
      {
        enableBackprop: false,
      }
    )
    const before = genome.toFactoryOptions()

    expect(() => createTrainableExecutor(createPhenotype(genome))).toThrow(
      /inference-only.*ownership/i
    )
    expect(genome.toFactoryOptions()).toEqual(before)
  })

  test.each([
    ...testCases.entries(),
  ])('should export the same factoryOptions for test case #%d', (_index, testCase: TestCase) => {
    const { genome, factoryOptions } = testCase
    const result = genome.toFactoryOptions()
    expect(result).toEqual(factoryOptions)
  })

  test.each([
    ...testCases.entries(),
  ])('should have the correct connections for test case #%d', (_index, testCase: TestCase) => {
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
  })

  test.each([
    ...testCases.entries(),
  ])('should create a phenotype for test case #%d', (_index, testCase: TestCase) => {
    const { genome, phenotype } = testCase
    const result = createPhenotype(genome)
    expect(result.length).toEqual(phenotype.length)
    expect(result.inputs).toEqual(phenotype.inputs)
    expect(result.outputs).toEqual(phenotype.outputs)
    expect(result.actions.length).toEqual(phenotype.actions.length)
  })

  test.each([
    ...testCases.entries(),
  ])('matches Rust forward outputs for test case #%d', (_index, testCase: TestCase) => {
    const actual = createExecutor(createPhenotype(testCase.genome))
    const reference = createExecutor(testCase.phenotype)
    const inputCount = testCase.phenotype.inputs.length
    const probes = [
      new Array<number>(inputCount).fill(0),
      Array.from({ length: inputCount }, (_, i) => (i + 1) / (inputCount + 1)),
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
  })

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

  test('assigns every non-input substrate bias to its topology node CPPN', () => {
    const genome = createBiasOwnershipGenome()
    const phenotype = createPhenotype(genome)
    const inputNodes = new Set(phenotype.inputs)
    const nodeCoordsByAction = new Map(
      phenotype.coordinateMap?.nodeCoords.map((coord) => [
        coord.actionIndex,
        coord,
      ])
    )
    const activations = phenotype.actions
      .map((action, actionIndex) => ({ action, actionIndex }))
      .filter(
        ({ action }) =>
          action[0] === PhenotypeActionType.Activation &&
          !inputNodes.has(action[1])
      )

    expect(activations.length).toBeGreaterThan(0)
    const mismatches: Array<{
      bias: number
      expectedBias: number
      sourceType: string | undefined
      targetNodeKey: number | undefined
    }> = []
    for (const { action, actionIndex } of activations) {
      const coord = nodeCoordsByAction.get(actionIndex)
      const owner =
        coord?.targetNodeKey === undefined
          ? undefined
          : genome.getNodeByKey(coord.targetNodeKey)
      const expectedBias =
        owner == null || coord == null
          ? Number.NaN
          : (createExecutor(createCPPNPhenotype(owner.cppn)).forward([
              0,
              0,
              coord.x,
              coord.y,
            ])[1] as number) + owner.bias
      if (
        Math.abs(action[2] - expectedBias) > 1e-12 ||
        coord?.sourceType !== 'node' ||
        coord.targetNodeKey === undefined
      ) {
        mismatches.push({
          bias: action[2],
          expectedBias,
          sourceType: coord?.sourceType,
          targetNodeKey: coord?.targetNodeKey,
        })
      }
    }
    expect(mismatches).toEqual([])
  })

  test('keeps external inputs unbiased and develops external output biases', () => {
    const genome = createBiasOwnershipGenome()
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
    const genome = createBiasOwnershipGenome()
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
        enableBackprop: true,
        useBias: true,
      }
    )
    expect(rebuilt.getNodeByKey(outputKey)?.bias).toBe(0.75)
  })

  test('matches finite differences and rebuilds an external output bias update', () => {
    const genome = createBiasOwnershipGenome()
    const outputTopologyKey = toNodeKey(NodeType.Output, 0)
    const cppnBiasOutputKey = toNodeKey(NodeType.Output, 1)
    const outputNode = genome.getNodeByKey(outputTopologyKey)
    const nodeCPPN = genome.getNodeCPPN(outputTopologyKey)
    const cppnBiasOutput = nodeCPPN?.getNodeByKey(cppnBiasOutputKey)
    if (outputNode == null || nodeCPPN == null || cppnBiasOutput == null) {
      throw new Error('Expected the DES output bias owners')
    }
    const readDevelopedBias = (): number => {
      const developed = createPhenotype(genome)
      const activation = developed.actions.find(
        (action) =>
          action[0] === PhenotypeActionType.Activation &&
          action[1] === developed.outputs[0]
      )
      if (activation == null) throw new Error('Expected output activation')
      return activation[2]
    }
    const centralDifference = (
      get: () => number,
      set: (value: number) => void
    ): number => {
      const epsilon = 1e-6
      const original = get()
      set(original + epsilon)
      const plus = readDevelopedBias()
      set(original - epsilon)
      const minus = readDevelopedBias()
      set(original)
      return (plus - minus) / (2 * epsilon)
    }

    const topologyDerivative = centralDifference(
      () => outputNode.bias,
      (value) => {
        outputNode.bias = value
      }
    )
    const cppnDerivative = centralDifference(
      () => cppnBiasOutput.bias,
      (value) => {
        cppnBiasOutput.bias = value
      }
    )
    expect(topologyDerivative).toBeCloseTo(1, 8)
    expect(cppnDerivative).toBeCloseTo(1, 8)

    const phenotype = createPhenotype(genome)
    const coordinateMap = phenotype.coordinateMap
    const outputActionIndex = phenotype.actions.findIndex(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.outputs[0]
    )
    const outputCoord = coordinateMap?.nodeCoords.find(
      (coord) => coord.actionIndex === outputActionIndex
    )
    if (
      phenotype.synchronizeBackward == null ||
      phenotype.transformWriteback == null ||
      coordinateMap == null ||
      outputCoord?.sourceKey == null
    ) {
      throw new Error('Expected external-output bias provenance')
    }
    const originalCPPNBias = cppnBiasOutput.bias
    const gradient = 1.25
    const gradients = new Float64Array(phenotype.actions.length)
    gradients[outputActionIndex] = gradient
    const synchronized = phenotype.synchronizeBackward(gradients, 1)

    const payload = phenotype.transformWriteback(synchronized)
    if (payload == null) throw new Error('Expected DES writeback payload')
    const coordinateCount =
      coordinateMap.linkCoords.length + coordinateMap.nodeCoords.length
    const expectedDelta = (-0.2 * gradient) / coordinateCount
    const topologyDelta = payload.nodeBiasDeltas?.find(
      ([nodeKey]) => nodeKey === outputTopologyKey
    )?.[1]
    const nodeCPPNActions = payload.auxiliary?.find(
      ([sourceKey]) => sourceKey === outputCoord.sourceKey
    )?.[1]
    const trainedCPPNBias = nodeCPPNActions?.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === createCPPNPhenotype(nodeCPPN).outputs[1]
    )?.[2]

    expect(topologyDelta).toBeCloseTo(expectedDelta, 12)
    expect(trainedCPPNBias).toBeCloseTo(originalCPPNBias + expectedDelta, 12)
    DESHyperNEATAlgorithm.writeBackWeights(genome, payload)
    expect(readDevelopedBias()).toBeCloseTo(
      synchronized[outputActionIndex]?.[2] as number,
      12
    )
  })

  test('rebuilds the final node-bias target after multiple backward calls', () => {
    const genome = createBiasOwnershipGenome()
    const phenotype = createPhenotype(genome)
    const coordinateMap = phenotype.coordinateMap
    const outputActionIndex = phenotype.actions.findIndex(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.outputs[0]
    )
    const nodeCoord = coordinateMap?.nodeCoords.find(
      (coord) => coord.actionIndex === outputActionIndex
    )

    if (
      phenotype.synchronizeBackward == null ||
      phenotype.transformWriteback == null ||
      coordinateMap == null ||
      nodeCoord?.targetNodeKey == null
    ) {
      throw new Error('Expected DES-HyperNEAT backprop metadata')
    }

    const gradients = new Float64Array(phenotype.actions.length)
    gradients[nodeCoord.actionIndex] = 1
    phenotype.synchronizeBackward(gradients, 1)
    const synchronized = phenotype.synchronizeBackward(gradients, 1)

    const payload = phenotype.transformWriteback(synchronized)
    if (payload == null) {
      throw new Error('Expected DES-HyperNEAT writeback payload')
    }
    const coordinateCount =
      coordinateMap.linkCoords.length + coordinateMap.nodeCoords.length
    const nodeBiasDelta = payload.nodeBiasDeltas?.find(
      ([nodeKey]) => nodeKey === nodeCoord.targetNodeKey
    )?.[1]
    expect(nodeBiasDelta).toBeCloseTo((-2 * 0.2) / coordinateCount, 12)

    DESHyperNEATAlgorithm.writeBackWeights(genome, payload)
    const rebuilt = createPhenotype(genome).actions[nodeCoord.actionIndex]
    expect(rebuilt?.[0]).toBe(PhenotypeActionType.Activation)
    expect(rebuilt?.[2]).toBeCloseTo(
      synchronized[nodeCoord.actionIndex]?.[2] as number,
      12
    )
  })

  test('applies the product rule to top-level topology link weights', () => {
    const cppnLearningRate = 0.2
    const candidate = testCases
      .map(({ factoryOptions }) => {
        const genome = createTestGenome(
          withDifferentiableCPPNs(factoryOptions),
          { inputs: 4, outputs: 3 },
          {
            enableBackprop: true,
            useBias: true,
            cppnLearningRate,
          }
        )
        return { genome, phenotype: createPhenotype(genome) }
      })
      .find(({ phenotype }) =>
        phenotype.coordinateMap?.linkCoords.some(
          (coord) =>
            coord.sourceType === 'link' &&
            coord.subCPPNOutput !== undefined &&
            coord.topologyFromNodeKey !== undefined &&
            coord.topologyToNodeKey !== undefined
        )
      )

    expect(candidate).toBeDefined()
    if (candidate == null) {
      throw new Error('Expected a fixture with a DES topology link coordinate')
    }
    const { genome, phenotype } = candidate
    const coordinateMap = phenotype.coordinateMap
    const linkCoord = coordinateMap?.linkCoords.find(
      (coord) =>
        coord.sourceType === 'link' &&
        coord.subCPPNOutput !== undefined &&
        coord.topologyFromNodeKey !== undefined &&
        coord.topologyToNodeKey !== undefined
    )
    if (
      phenotype.synchronizeBackward == null ||
      phenotype.transformWriteback == null ||
      coordinateMap == null ||
      linkCoord?.subCPPNOutput == null ||
      linkCoord.linkWeight == null ||
      linkCoord.sourceKey == null ||
      linkCoord.topologyFromNodeKey == null ||
      linkCoord.topologyToNodeKey == null
    ) {
      throw new Error('Expected DES-HyperNEAT topology-link provenance')
    }

    const subCPPN = genome.getLinkCPPN(
      linkCoord.topologyFromNodeKey,
      linkCoord.topologyToNodeKey
    )
    if (subCPPN == null) throw new Error('Expected the owning link CPPN')
    const cppnWeightOutput = subCPPN.getNodeByKey(toNodeKey(NodeType.Output, 0))
    if (cppnWeightOutput == null) {
      throw new Error('Expected the link CPPN weight-output action')
    }

    const linkKey = toLinkKey(
      linkCoord.topologyFromNodeKey,
      linkCoord.topologyToNodeKey
    )
    const topologyLink = genome.links.get(linkKey)
    expect(topologyLink).toBeDefined()
    if (topologyLink == null) throw new Error('Expected topology link')

    const readDevelopedWeight = (): number => {
      const action = createPhenotype(genome).actions[linkCoord.actionIndex]
      if (action?.[0] !== PhenotypeActionType.Link) {
        throw new Error('Expected developed substrate link')
      }
      return action[3]
    }
    const centralDifference = (
      get: () => number,
      set: (value: number) => void
    ): number => {
      const epsilon = 1e-6
      const original = get()
      set(original + epsilon)
      const plus = readDevelopedWeight()
      set(original - epsilon)
      const minus = readDevelopedWeight()
      set(original)
      return (plus - minus) / (2 * epsilon)
    }
    const topologyDerivative = centralDifference(
      () => topologyLink.weight,
      (weight) => {
        topologyLink.weight = weight
        genome.connections.setEdge(
          linkCoord.topologyFromNodeKey as number,
          linkCoord.topologyToNodeKey as number,
          weight
        )
      }
    )
    const cppnDerivative = centralDifference(
      () => cppnWeightOutput.bias,
      (bias) => {
        cppnWeightOutput.bias = bias
      }
    )
    expect(topologyDerivative).toBeCloseTo(linkCoord.subCPPNOutput, 6)
    expect(cppnDerivative).toBeCloseTo(linkCoord.linkWeight, 6)

    const originalSubCPPN = createCPPNPhenotype(subCPPN)
    const originalOutputBias = originalSubCPPN.actions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === originalSubCPPN.outputs[0]
    )?.[2]
    if (originalOutputBias == null) {
      throw new Error('Expected link CPPN output bias')
    }
    const gradients = new Float64Array(phenotype.actions.length)
    const gradient = 1.25
    gradients[linkCoord.actionIndex] = gradient
    const synchronized = phenotype.synchronizeBackward(gradients, 1)

    const payload = phenotype.transformWriteback(synchronized)
    if (payload == null) {
      throw new Error('Expected DES-HyperNEAT writeback payload')
    }
    const coordinateCount =
      coordinateMap.linkCoords.length + coordinateMap.nodeCoords.length
    const topologyDelta = payload.topologyLinkWeightDeltas?.find(
      ([from, to]) =>
        from === linkCoord.topologyFromNodeKey &&
        to === linkCoord.topologyToNodeKey
    )?.[2]
    expect(topologyDelta).toBeCloseTo(
      (-cppnLearningRate * gradient * linkCoord.subCPPNOutput) /
        coordinateCount,
      12
    )
    const subCPPNActions = payload.auxiliary?.find(
      ([key]) => key === linkCoord.sourceKey
    )?.[1]
    const trainedOutputBias = subCPPNActions?.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === originalSubCPPN.outputs[0]
    )?.[2]
    expect(trainedOutputBias).toBeCloseTo(
      originalOutputBias +
        (-cppnLearningRate * gradient * linkCoord.linkWeight) / coordinateCount,
      12
    )

    DESHyperNEATAlgorithm.writeBackWeights(genome, payload)
    const rebuiltWeight = readDevelopedWeight()
    expect(rebuiltWeight).toBeCloseTo(
      synchronized[linkCoord.actionIndex]?.[3] as number,
      12
    )
  })

  test('returns an identity writeback before any DES backward call', () => {
    const genome = createTestGenome(
      getFirstFactoryOptions(),
      { inputs: 4, outputs: 3 },
      { enableBackprop: true, useBias: true }
    )
    const phenotype = createPhenotype(genome)

    expect(phenotype.transformWriteback?.(phenotype.actions)).toEqual({
      actions: [],
    })
  })

  test('trains through the production executor and writes DES-owned parameters', () => {
    const candidate = testCases
      .map(({ factoryOptions }) => {
        const genome = createTestGenome(
          withDifferentiableCPPNs(factoryOptions),
          { inputs: 4, outputs: 3 },
          {
            enableBackprop: true,
            useBias: true,
            hiddenActivation: Activation.Linear,
            outputActivation: Activation.Linear,
            cppnLearningRate: 0.1,
          }
        )
        return { genome, phenotype: createPhenotype(genome) }
      })
      .find(({ phenotype }) =>
        phenotype.coordinateMap?.linkCoords.some(
          (coord) => coord.sourceKey !== undefined
        )
      )

    expect(candidate).toBeDefined()
    if (candidate == null) {
      throw new Error('Expected a fixture with DES-HyperNEAT link provenance')
    }
    const { genome, phenotype } = candidate
    const before = genome.toFactoryOptions()
    const executor = createTrainableExecutor(phenotype)
    const errors = new Float64Array(phenotype.outputs.length)
    errors[0] = 1
    const probe = new Float64Array(phenotype.inputs.length).fill(0.5)

    executor.forward(probe)
    executor.backward(errors, 0.1)
    const trainedOutput = executor.forward(probe)[0] as number
    const payload = executor.getUpdatedActions()
    const update = executor.getGenomeUpdate?.()
    if (update == null) throw new Error('Expected a DES genome update')

    expect(payload.actions).toEqual([])
    expect(payload.auxiliary?.length).toBeGreaterThan(0)
    expect(payload.topologyLinkWeightDeltas?.length).toBeGreaterThan(0)
    expect(structuredClone(update)).toEqual(update)
    expect(
      update.parameters.some(({ ownerId }) => ownerId.kind === 'des-link-cppn')
    ).toBe(true)
    expect(
      update.parameters.some(
        ({ ownerId }) => ownerId.kind === 'des-topology-link'
      )
    ).toBe(true)

    DESHyperNEATAlgorithm.applyGenomeUpdate?.(genome, update)
    expect(genome.revision).toBe(1)
    expect(genome.toFactoryOptions()).not.toEqual(before)
    const rebuiltOutput = createTrainableExecutor(
      createPhenotype(genome)
    ).forward(probe)[0] as number
    expect(rebuiltOutput).toBeCloseTo(trainedOutput, 12)

    const committed = genome.toFactoryOptions()
    expect(() =>
      DESHyperNEATAlgorithm.applyGenomeUpdate?.(genome, update)
    ).toThrow(/Stale genome update/)
    expect(genome.toFactoryOptions()).toEqual(committed)
  })

  test('rolls back a DES proposal that crosses a discovery boundary', () => {
    let verifiedBoundaryRollback = false

    for (const { factoryOptions } of testCases) {
      for (const learningRate of [1, 10, 100, 1000]) {
        const genome = createTestGenome(
          withDifferentiableCPPNs(factoryOptions),
          { inputs: 4, outputs: 3 },
          {
            enableBackprop: true,
            useBias: true,
            hiddenActivation: Activation.Linear,
            outputActivation: Activation.Linear,
            cppnLearningRate: learningRate,
          }
        )
        const phenotype = createPhenotype(genome)
        if (phenotype.actions.length === 0 || phenotype.outputs.length === 0) {
          continue
        }
        const executor = createTrainableExecutor(phenotype)
        const probe = new Float64Array(phenotype.inputs.length).fill(0.5)
        const errors = new Float64Array(phenotype.outputs.length)
        errors[0] = 1
        const genomeBefore = genome.toFactoryOptions()
        const updateBefore = executor.getGenomeUpdate?.()
        const outputBefore = executor.forward(probe)

        try {
          executor.backward(errors, learningRate)
        } catch (error) {
          if (
            !(error instanceof Error) ||
            !/changed substrate topology/.test(error.message)
          ) {
            throw error
          }
          expect(executor.getGenomeUpdate?.()).toEqual(updateBefore)
          expect(executor.forward(probe)).toEqual(outputBefore)
          expect(genome.toFactoryOptions()).toEqual(genomeBefore)
          expect(Array.from(executor.getWeightGradients())).toEqual(
            Array.from(new Float64Array(executor.getWeightGradients().length))
          )
          verifiedBoundaryRollback = true
          break
        }
      }
      if (verifiedBoundaryRollback) break
    }

    expect(verifiedBoundaryRollback).toBe(true)
  })
})
