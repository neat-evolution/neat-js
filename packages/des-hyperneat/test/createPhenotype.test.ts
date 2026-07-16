import {
  Activation,
  defaultNEATConfigOptions,
  type InitConfig,
  type LinkKey,
  PhenotypeActionType,
  toLinkKey,
} from '@neat-evolution/core'
import { createPhenotype as createCPPNPhenotype } from '@neat-evolution/cppn'
import { createTrainableExecutor } from '@neat-evolution/executor'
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

describe('createPhenotype', () => {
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

  test('accumulates topology-node bias deltas across backward calls', () => {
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
        phenotype.coordinateMap?.nodeCoords.some(
          (coord) => coord.targetNodeKey !== undefined
        )
      )

    expect(candidate).toBeDefined()
    if (candidate == null) {
      throw new Error('Expected a fixture with DES-HyperNEAT node provenance')
    }
    const { genome, phenotype } = candidate
    const coordinateMap = phenotype.coordinateMap
    const nodeCoord = coordinateMap?.nodeCoords.find(
      (coord) => coord.targetNodeKey !== undefined
    )

    expect(phenotype.chainBackward).toBeTypeOf('function')
    expect(phenotype.transformWriteback).toBeTypeOf('function')
    expect(coordinateMap).toBeDefined()
    expect(nodeCoord).toBeDefined()
    if (
      phenotype.chainBackward == null ||
      phenotype.transformWriteback == null ||
      coordinateMap == null ||
      nodeCoord?.targetNodeKey == null
    ) {
      throw new Error('Expected DES-HyperNEAT backprop metadata')
    }

    const gradient = 1.5
    const gradients = new Float64Array(phenotype.actions.length)
    gradients[nodeCoord.actionIndex] = gradient

    phenotype.chainBackward(gradients, 1)
    phenotype.chainBackward(gradients, 1)

    const payload = phenotype.transformWriteback()
    const delta = payload?.nodeBiasDeltas?.find(
      ([nodeKey]) => nodeKey === nodeCoord.targetNodeKey
    )?.[1]
    const expectedPerStepDelta =
      (-cppnLearningRate * gradient) /
      (coordinateMap.linkCoords.length + coordinateMap.nodeCoords.length)

    expect(delta).toBeCloseTo(2 * expectedPerStepDelta, 12)

    const genomeNode = genome.getNodeByKey(nodeCoord.targetNodeKey)
    expect(genomeNode).toBeDefined()
    const originalBias = genomeNode?.bias ?? 0
    if (payload == null) {
      throw new Error('Expected DES-HyperNEAT writeback payload')
    }
    DESHyperNEATAlgorithm.writeBackWeights(genome, payload)
    expect(genomeNode?.bias).toBeCloseTo(originalBias + (delta ?? 0), 12)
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
      phenotype.chainBackward == null ||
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

    const gradient = 1.25
    const gradients = new Float64Array(phenotype.actions.length)
    gradients[linkCoord.actionIndex] = gradient
    const subCPPN = genome.getLinkCPPN(
      linkCoord.topologyFromNodeKey,
      linkCoord.topologyToNodeKey
    )
    if (subCPPN == null) throw new Error('Expected the owning link CPPN')
    const originalSubCPPN = createCPPNPhenotype(subCPPN)
    const originalOutputBias = originalSubCPPN.actions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === originalSubCPPN.outputs[0]
    )?.[2]
    if (originalOutputBias == null) {
      throw new Error('Expected the link CPPN weight-output action')
    }
    phenotype.chainBackward(gradients, 1)

    const payload = phenotype.transformWriteback()
    const topologyDelta = payload?.topologyLinkWeightDeltas?.find(
      ([from, to]) =>
        from === linkCoord.topologyFromNodeKey &&
        to === linkCoord.topologyToNodeKey
    )?.[2]
    const expectedDelta =
      (-cppnLearningRate * gradient * linkCoord.subCPPNOutput) /
      (coordinateMap.linkCoords.length + coordinateMap.nodeCoords.length)
    expect(topologyDelta).toBeCloseTo(expectedDelta, 12)

    const subCPPNActions = payload?.auxiliary?.find(
      ([key]) => key === linkCoord.sourceKey
    )?.[1]
    const trainedOutputBias = subCPPNActions?.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === originalSubCPPN.outputs[0]
    )?.[2]
    const expectedSubCPPNDelta =
      (-cppnLearningRate * gradient * linkCoord.linkWeight) /
      (coordinateMap.linkCoords.length + coordinateMap.nodeCoords.length)
    expect(trainedOutputBias).toBeCloseTo(
      originalOutputBias + expectedSubCPPNDelta,
      12
    )

    const linkKey = toLinkKey(
      linkCoord.topologyFromNodeKey,
      linkCoord.topologyToNodeKey
    )
    const topologyLink = genome.links.get(linkKey)
    expect(topologyLink).toBeDefined()
    const originalWeight = topologyLink?.weight ?? 0
    if (payload == null) {
      throw new Error('Expected DES-HyperNEAT writeback payload')
    }
    DESHyperNEATAlgorithm.writeBackWeights(genome, payload)
    expect(topologyLink?.weight).toBeCloseTo(
      originalWeight + (topologyDelta ?? 0),
      12
    )
    expect(createCPPNPhenotype(subCPPN).actions).toEqual(subCPPNActions)
  })

  test('returns an identity writeback before any DES backward call', () => {
    const genome = createTestGenome(
      getFirstFactoryOptions(),
      { inputs: 4, outputs: 3 },
      { enableBackprop: true, useBias: true }
    )
    const phenotype = createPhenotype(genome)

    expect(phenotype.transformWriteback?.()).toEqual({ actions: [] })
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

    executor.forward(new Float64Array(phenotype.inputs.length).fill(0.5))
    executor.backward(errors, 0.1)
    const payload = executor.getUpdatedActions()

    expect(payload.actions).toEqual([])
    expect(payload.auxiliary?.length).toBeGreaterThan(0)
    expect(payload.topologyLinkWeightDeltas?.length).toBeGreaterThan(0)

    DESHyperNEATAlgorithm.writeBackWeights(genome, payload)
    expect(genome.toFactoryOptions()).not.toEqual(before)
  })
})
