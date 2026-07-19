import {
  Activation,
  defaultNEATConfigOptions,
  ownedParameterKey,
  PhenotypeActionType,
  phenotypeStructuralSignature,
} from '@neat-evolution/core'
import {
  createExecutor,
  createTrainableExecutor,
} from '@neat-evolution/executor'
import { describe, expect, test, vi } from 'vitest'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultBackpropESHyperNEATGenomeOptions,
  defaultESHyperNEATGenomeOptions,
  ESHyperNEATAlgorithm,
} from '../src/index.js'
import { testCases } from './fixtures/find_connections/index.js'

const withDifferentiableCPPN = <
  T extends { hiddenNodes: unknown[]; outputs: unknown[] },
>(
  factoryOptions: T
): T => {
  const clone = structuredClone(factoryOptions)
  for (const rawNode of [...clone.hiddenNodes, ...clone.outputs]) {
    const node = rawNode as [number, number, Activation]
    node[2] = Activation.Linear
  }
  return clone
}

const withStableDifferentiableCPPN = <
  T extends {
    hiddenNodes: unknown[]
    outputs: unknown[]
    links: unknown[]
  },
>(
  factoryOptions: T
): T => {
  const clone = withDifferentiableCPPN(factoryOptions)
  for (const rawNode of [...clone.hiddenNodes, ...clone.outputs]) {
    const node = rawNode as [number, number, Activation]
    node[1] *= 0.1
  }
  for (const rawLink of clone.links) {
    const link = rawLink as [number, number, number]
    link[2] *= 0.1
  }
  return clone
}

const createBackpropCandidate = () => {
  for (const { factoryOptions } of testCases) {
    const options = {
      ...defaultESHyperNEATGenomeOptions,
      initConfig: { inputs: 1, outputs: 1 },
      hiddenActivation: Activation.Linear,
      outputActivation: Activation.Linear,
      enableBackprop: true,
      cppnLearningRate: 0.1,
    }
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      options,
      { inputs: 4, outputs: 2 },
      factoryOptions
    )
    const phenotype = createPhenotype(genome)
    const cppnPhenotype = phenotype.coordinateMap?.cppnPhenotype
    const inputActivation = phenotype.actions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.inputs[0]
    )
    if (cppnPhenotype != null && inputActivation != null) {
      const rawInputBias = createExecutor(cppnPhenotype).forward([
        0, 0, 0, -1,
      ])[1] as number
      if (Math.abs(rawInputBias) > 1e-8) {
        return { genome, phenotype, inputActivation, rawInputBias }
      }
    }
  }
  throw new Error('Expected an ES-HyperNEAT fixture with a nonzero bias output')
}

const classificationInput = [0.6, -0.35, 0.2, 0.9]
const classificationTarget = [0, 1, 0]

const categoricalCrossEntropy = (
  output: Float64Array,
  target: readonly number[]
): number => {
  let loss = 0
  for (let index = 0; index < target.length; index++) {
    loss -=
      (target[index] as number) *
      Math.log(Math.max(output[index] as number, 1e-7))
  }
  return loss
}

const categoricalCrossEntropyGradient = (
  output: Float64Array,
  target: readonly number[]
): Float64Array => {
  const gradient = new Float64Array(output.length)
  for (let index = 0; index < output.length; index++) {
    const expected = target[index] as number
    gradient[index] =
      expected === 0 ? 0 : -expected / Math.max(output[index] as number, 1e-7)
  }
  return gradient
}

const createClassificationCandidate = () => {
  for (const { factoryOptions } of testCases) {
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      {
        ...defaultBackpropESHyperNEATGenomeOptions,
        initConfig: { inputs: 4, outputs: 3 },
        hiddenActivation: Activation.Tanh,
        outputActivation: [[3, Activation.Softmax]],
        cppnLearningRate: 1,
        varianceThreshold: 0.02,
        divisionThreshold: 0.02,
        bandThreshold: 0.03,
      },
      { inputs: 4, outputs: 2 },
      withStableDifferentiableCPPN(factoryOptions)
    )
    const phenotype = createPhenotype(genome)
    if (
      phenotype.outputs.length !== 3 ||
      (phenotype.coordinateMap?.linkCoords.length ?? 0) === 0 ||
      (phenotype.coordinateMap?.nodeCoords.length ?? 0) < 3
    ) {
      continue
    }
    const output =
      createTrainableExecutor(phenotype).forward(classificationInput)
    if (
      output.every(Number.isFinite) &&
      output.every((value) => value > 0.01 && value < 0.98) &&
      Math.abs(output.reduce((sum, value) => sum + value, 0) - 1) < 1e-12
    ) {
      return { genome, phenotype }
    }
  }
  throw new Error('Expected a connected ES-HyperNEAT classification fixture')
}

describe('ES-HyperNEAT production writeback', () => {
  test('rejects trainable construction without indirect ownership metadata', () => {
    const candidate = createBackpropCandidate()
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      { ...candidate.genome.genomeOptions, enableBackprop: false },
      { inputs: 4, outputs: 2 },
      candidate.genome.toFactoryOptions()
    )

    expect(() => createTrainableExecutor(createPhenotype(genome))).toThrow(
      /inference-only.*ownership/i
    )
    expect(genome.toFactoryOptions()).toEqual(
      candidate.genome.toFactoryOptions()
    )
  })

  test('preserves adjacent output activation group boundaries', () => {
    const fixture = testCases[0]
    if (fixture == null) throw new Error('Expected an ES-HyperNEAT fixture')
    const outputActivation = [
      [2, Activation.Softmax],
      [2, Activation.Softmax],
      [3, Activation.Softmax],
      [1, Activation.Linear],
    ] as const
    const options = {
      ...defaultESHyperNEATGenomeOptions,
      initConfig: { inputs: 1, outputs: 8 },
      outputActivation,
    }
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      options,
      { inputs: 4, outputs: 2 },
      fixture.factoryOptions
    )

    expect(createPhenotype(genome).outputActivationGroups).toEqual(
      outputActivation
    )
  })

  test('does not apply the CPPN bias output to external input nodes', () => {
    const { inputActivation, rawInputBias } = createBackpropCandidate()

    expect(Math.abs(rawInputBias)).toBeGreaterThan(1e-8)
    expect(inputActivation[2]).toBe(0)
  })

  test('returns an identity CPPN update before any backward call', () => {
    const { genome, phenotype } = createBackpropCandidate()
    const update = createTrainableExecutor(phenotype).getGenomeUpdate?.()
    if (update == null)
      throw new Error('Expected an ES-HyperNEAT genome update')

    const before = genome.toFactoryOptions()
    const beforeCPPN = phenotype.coordinateMap?.cppnPhenotype?.actions
    ESHyperNEATAlgorithm.applyGenomeUpdate(genome, update)
    expect(genome.revision).toBe(1)
    expect(
      createPhenotype(genome).coordinateMap?.cppnPhenotype?.actions
    ).toEqual(beforeCPPN)
    expect({ ...genome.toFactoryOptions(), revision: undefined }).toEqual({
      ...before,
      revision: undefined,
    })
  })

  test('trains through the production substrate and writes back CPPN actions', () => {
    const { genome, phenotype } = createBackpropCandidate()
    const originalCPPN = phenotype.coordinateMap?.cppnPhenotype
    if (originalCPPN == null) throw new Error('Expected CPPN metadata')
    const executor = createTrainableExecutor(phenotype)
    const originalUpdate = executor.getGenomeUpdate?.()

    executor.forward([0.5])
    executor.backward(new Float64Array([1]), 0.1)
    const trainedOutput = executor.forward([0.5])[0] as number
    const update = executor.getGenomeUpdate?.()
    if (update == null)
      throw new Error('Expected an ES-HyperNEAT genome update')

    expect(originalCPPN.parameterOwnership.kind).toBe('direct')
    const trainableParameterCount =
      originalCPPN.parameterOwnership.kind === 'direct'
        ? (originalCPPN.parameterOwnership.parameterIds?.filter(
            (parameterId) => parameterId != null
          ).length ?? originalCPPN.actions.length)
        : 0
    expect(update.parameters).toHaveLength(trainableParameterCount)
    expect(update.parameters).not.toEqual(originalUpdate?.parameters)

    ESHyperNEATAlgorithm.applyGenomeUpdate(genome, update)
    expect(genome.revision).toBe(1)
    const rebuiltPhenotype = createPhenotype(genome)
    const rebuiltOutput = createTrainableExecutor(rebuiltPhenotype).forward([
      0.5,
    ])[0] as number
    const rebuiltUpdate =
      createTrainableExecutor(rebuiltPhenotype).getGenomeUpdate?.()
    expect(rebuiltUpdate?.parameters).toEqual(update.parameters)
    expect(rebuiltPhenotype.actions).toHaveLength(phenotype.actions.length)
    expect(rebuiltOutput).toBeCloseTo(trainedOutput, 12)
    expect(executor.getDevelopmentMetrics()).toMatchObject({
      generatorVersion: 1,
      materializedVersion: 1,
      initialMaterializationCount: 1,
      numericRefreshCount: 1,
      fullRedevelopmentCount: 0,
      fixedLinkCount: phenotype.coordinateMap?.linkCoords.length,
      fixedLinkQueryCount: phenotype.coordinateMap?.linkCoords.length,
      fixedNodeQueryCount: phenotype.coordinateMap?.nodeCoords.length,
    })
  })

  test('matches grouped-Softmax cross-entropy finite differences for every root parameter', () => {
    const { genome, phenotype } = createClassificationCandidate()
    const fixedSignature = phenotypeStructuralSignature(phenotype)
    const executor = createTrainableExecutor(phenotype)
    const output = executor.forward(classificationInput)
    executor.accumulateBackward(
      categoricalCrossEntropyGradient(output, classificationTarget)
    )

    const update = executor.getGenomeUpdate?.()
    if (update == null)
      throw new Error('Expected an ES-HyperNEAT genome update')
    const analytic = new Map(
      executor
        .getOwnedGradients()
        .map(({ ownerId, parameterId, value }) => [
          ownedParameterKey(ownerId, parameterId),
          value,
        ])
    )
    const epsilon = 1e-6

    for (let index = 0; index < update.parameters.length; index++) {
      const parameter = update.parameters[index]
      if (parameter == null) throw new Error('Expected a CPPN parameter')
      const evaluate = (delta: number): number => {
        const candidate = genome.clone()
        ESHyperNEATAlgorithm.applyGenomeUpdate(candidate, {
          ...update,
          parameters: update.parameters.map((value, candidateIndex) =>
            candidateIndex === index
              ? { ...value, value: value.value + delta }
              : value
          ),
        })
        const developed = createPhenotype(candidate)
        expect(
          phenotypeStructuralSignature(developed),
          `finite difference crossed discovery for parameter ${index}`
        ).toBe(fixedSignature)
        return categoricalCrossEntropy(
          createTrainableExecutor(developed).forward(classificationInput),
          classificationTarget
        )
      }
      const numerical = (evaluate(epsilon) - evaluate(-epsilon)) / (2 * epsilon)
      const key = ownedParameterKey(parameter.ownerId, parameter.parameterId)
      expect(analytic.get(key) ?? 0, key).toBeCloseTo(numerical, 4)
    }
  })

  test('lowers fixed-discovery cross-entropy with one exact SGD step', () => {
    const { phenotype } = createClassificationCandidate()
    const executor = createTrainableExecutor(phenotype)
    const beforeOutput = executor.forward(classificationInput)
    const beforeLoss = categoricalCrossEntropy(
      beforeOutput,
      classificationTarget
    )

    executor.backward(
      categoricalCrossEntropyGradient(beforeOutput, classificationTarget),
      0.0001
    )

    const afterLoss = categoricalCrossEntropy(
      executor.forward(classificationInput),
      classificationTarget
    )
    expect(afterLoss).toBeLessThan(beforeLoss)
    expect(executor.getDevelopmentMetrics()).toMatchObject({
      generatorVersion: 1,
      materializedVersion: 1,
      initialMaterializationCount: 1,
      numericRefreshCount: 1,
      numericRefreshCacheHitCount: 0,
      fullRedevelopmentCount: 0,
      fixedOwnerCount: 1,
      activeOwnerCount: 1,
    })
  })

  test('reuses one fixed discovery plan until final redevelopment', () => {
    const { genome, phenotype } = createClassificationCandidate()
    const clone = vi.spyOn(genome, 'clone')
    const executor = createTrainableExecutor(phenotype)

    for (let step = 0; step < 3; step++) {
      const output = executor.forward(classificationInput)
      executor.backward(
        categoricalCrossEntropyGradient(output, classificationTarget),
        0.0001
      )
    }

    expect(clone).not.toHaveBeenCalled()
    expect(executor.getDevelopmentMetrics()).toMatchObject({
      generatorVersion: 3,
      materializedVersion: 3,
      numericRefreshCount: 3,
      fullRedevelopmentCount: 0,
      fixedNodeCount: phenotype.length,
      fixedActionCount: phenotype.actions.length,
    })

    executor.createRedevelopedCandidate()
    expect(clone).toHaveBeenCalledTimes(1)
    expect(executor.getDevelopmentMetrics()).toMatchObject({
      numericRefreshCount: 3,
      fullRedevelopmentCount: 1,
      redevelopedNodeCount: expect.any(Number),
      redevelopedActionCount: expect.any(Number),
    })
  })

  test('keeps a thousand-update topology epoch bounded to one development plan', () => {
    const { genome, phenotype } = createClassificationCandidate()
    const clone = vi.spyOn(genome, 'clone')
    const executor = createTrainableExecutor(phenotype)

    for (let step = 0; step < 1000; step++) {
      const output = executor.forward(classificationInput)
      executor.backward(
        categoricalCrossEntropyGradient(output, classificationTarget),
        0.000001
      )
    }

    expect(clone).not.toHaveBeenCalled()
    expect(executor.getDevelopmentMetrics()).toMatchObject({
      generatorVersion: 1000,
      materializedVersion: 1000,
      initialMaterializationCount: 1,
      numericRefreshCount: 1000,
      fullRedevelopmentCount: 0,
      fixedOwnerCount: 1,
      activeOwnerCount: 1,
    })

    executor.createRedevelopedCandidate()
    expect(clone).toHaveBeenCalledTimes(1)
    expect(executor.getDevelopmentMetrics()).toMatchObject({
      numericRefreshCount: 1000,
      fullRedevelopmentCount: 1,
    })
  })

  test('matches complete loss-to-root-CPPN finite differences', () => {
    const { genome } = createBackpropCandidate()
    genome.genomeOptions.cppnLearningRate = 0
    const phenotype = createPhenotype(genome)
    const executor = createTrainableExecutor(phenotype)
    const input = [0.5]
    executor.forward(input)
    executor.accumulateBackward(new Float64Array([1]))

    const update = executor.getGenomeUpdate?.()
    if (update == null)
      throw new Error('Expected an ES-HyperNEAT genome update')
    const analytic = new Map(
      executor
        .getOwnedGradients()
        .map(({ ownerId, parameterId, value }) => [
          ownedParameterKey(ownerId, parameterId),
          value,
        ])
    )
    const epsilon = 1e-6

    for (let index = 0; index < update.parameters.length; index++) {
      const parameter = update.parameters[index]
      if (parameter == null) throw new Error('Expected a CPPN parameter')
      const evaluate = (delta: number): number => {
        const candidate = genome.clone()
        ESHyperNEATAlgorithm.applyGenomeUpdate(candidate, {
          ...update,
          parameters: update.parameters.map((value, candidateIndex) =>
            candidateIndex === index
              ? { ...value, value: value.value + delta }
              : value
          ),
        })
        return createTrainableExecutor(createPhenotype(candidate)).forward(
          input
        )[0] as number
      }
      const numerical = (evaluate(epsilon) - evaluate(-epsilon)) / (2 * epsilon)
      const key = ownedParameterKey(parameter.ownerId, parameter.parameterId)
      expect(analytic.get(key) ?? 0, key).toBeCloseTo(numerical, 4)
    }
  })

  test('holds ES discovery fixed and redevelops once at the boundary', () => {
    let verifiedTopologyEpoch = false

    for (const { factoryOptions } of testCases) {
      for (const learningRate of [1, 10, 100, 1000]) {
        const genome = createGenome(
          createConfig({ neat: defaultNEATConfigOptions }),
          createState(),
          {
            ...defaultESHyperNEATGenomeOptions,
            initConfig: { inputs: 1, outputs: 1 },
            hiddenActivation: Activation.Linear,
            outputActivation: Activation.Linear,
            enableBackprop: true,
            cppnLearningRate: 1,
          },
          { inputs: 4, outputs: 2 },
          withDifferentiableCPPN(factoryOptions)
        )
        const phenotype = createPhenotype(genome)
        if (phenotype.actions.length === 0 || phenotype.outputs.length === 0) {
          continue
        }
        const executor = createTrainableExecutor(phenotype)
        const genomeBefore = genome.toFactoryOptions()

        executor.forward([0.5])
        executor.backward(new Float64Array([1]), learningRate)
        expect(genome.toFactoryOptions()).toEqual(genomeBefore)
        expect(executor.getParameterActions()).toHaveLength(
          phenotype.actions.length
        )

        const candidate = executor.createRedevelopedCandidate()
        ESHyperNEATAlgorithm.applyGenomeUpdate(genome, candidate.update)
        const redeveloped = createPhenotype(genome)
        if (
          phenotypeStructuralSignature(redeveloped) ===
          phenotypeStructuralSignature(phenotype)
        ) {
          continue
        }
        expect(candidate.executor.forward([0.5])).toEqual(
          createTrainableExecutor(redeveloped).forward([0.5])
        )
        const inherited = genome.clone()
        expect(createPhenotype(inherited).actions).toEqual(redeveloped.actions)
        const metrics = executor.getDevelopmentMetrics()
        expect(metrics.fullRedevelopmentCount).toBe(1)
        expect(metrics.redevelopedTopologyHash).not.toBe(
          metrics.fixedTopologyHash
        )
        expect(
          (metrics.addedNodeCount ?? 0) +
            (metrics.removedNodeCount ?? 0) +
            (metrics.addedLinkCount ?? 0) +
            (metrics.removedLinkCount ?? 0)
        ).toBeGreaterThan(0)
        verifiedTopologyEpoch = true
        break
      }
      if (verifiedTopologyEpoch) break
    }

    expect(verifiedTopologyEpoch).toBe(true)
  })
})
