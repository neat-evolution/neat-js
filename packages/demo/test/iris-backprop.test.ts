import { Activation } from '@neat-evolution/core'
import { defaultBackpropHiddenActivations } from '@neat-evolution/cppn'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import { Methods } from '../src/demo.js'
import { runIrisOracleCase } from '../src/features/iris/irisOracle.js'
import {
  createIrisAlgorithmOptions,
  createIrisBackpropLearner,
  createIrisDESHyperNEATDevelopmentProfile,
  createIrisESHyperNEATSearchProfile,
  createIrisHyperNEATSubstrateProfile,
  irisBackpropDemo,
} from '../src/features/iris-backprop/irisBackpropDemo.js'

describe.sequential('Iris backprop integration demo', () => {
  test.each(
    Object.values(Methods)
  )('%s uses one algorithm profile across vanilla and learned modes', (method) => {
    const vanilla = structuredClone(
      createIrisAlgorithmOptions(method, { enableBackprop: false })
    )
    const learned = structuredClone(
      createIrisAlgorithmOptions(method, { enableBackprop: true })
    )
    const vanillaGenomeOptions = vanilla.genomeOptions as
      | Record<string, unknown>
      | undefined
    const learnedGenomeOptions = learned.genomeOptions as
      | Record<string, unknown>
      | undefined
    delete vanillaGenomeOptions?.enableBackprop
    delete learnedGenomeOptions?.enableBackprop

    expect(learned).toEqual(vanilla)
  })

  test('standalone CPPN preserves evolutionary results with zero-rate SGD', async () => {
    const shared = {
      algorithm: 'CPPN' as const,
      seed: 'iris:cppn:zero-learning-parity',
      iterations: 1,
      populationSize: 4,
      initialMutations: 20,
      threadCount: 1,
      taskCount: 4,
      stopOnTarget: false,
    }
    const vanilla = await runIrisOracleCase({
      ...shared,
      mode: 'vanilla',
    })
    const learned = await runIrisOracleCase({
      ...shared,
      mode: 'backprop-lamarckian',
      epochs: 2,
      learningRate: 0,
    })

    expect(learned.selectionFitness).toBe(vanilla.selectionFitness)
    expect(learned.inheritedTestFitness).toBe(vanilla.inheritedTestFitness)
    expect(learned.inheritedTestAccuracy).toBe(vanilla.inheritedTestAccuracy)
    expect(learned.firstTargetGeneration).toBe(vanilla.firstTargetGeneration)
    expect(learned.evaluatedGenerations).toBe(vanilla.evaluatedGenerations)
    expect(learned.evolvedGenerations).toBe(vanilla.evolvedGenerations)
    expect(learned.stopReason).toBe(vanilla.stopReason)
    expect(learned.learningWork.learnerUpdates).toBe(2)
  }, 30_000)

  test('HyperNEAT preserves evolutionary results with zero-rate SGD', async () => {
    const shared = {
      algorithm: 'HyperNEAT' as const,
      seed: 'iris:hyperneat:zero-learning-parity',
      iterations: 1,
      populationSize: 4,
      initialMutations: 20,
      threadCount: 1,
      taskCount: 4,
      stopOnTarget: false,
    }
    const vanilla = await runIrisOracleCase({
      ...shared,
      mode: 'vanilla',
    })
    const learned = await runIrisOracleCase({
      ...shared,
      mode: 'backprop-lamarckian',
      epochs: 2,
      learningRate: 0,
    })

    expect(learned.selectionFitness).toBe(vanilla.selectionFitness)
    expect(learned.inheritedTestFitness).toBe(vanilla.inheritedTestFitness)
    expect(learned.inheritedTestAccuracy).toBe(vanilla.inheritedTestAccuracy)
    expect(learned.firstTargetGeneration).toBe(vanilla.firstTargetGeneration)
    expect(learned.evaluatedGenerations).toBe(vanilla.evaluatedGenerations)
    expect(learned.evolvedGenerations).toBe(vanilla.evolvedGenerations)
    expect(learned.stopReason).toBe(vanilla.stopReason)
    expect(learned.learningWork.learnerUpdates).toBe(2)
  }, 30_000)

  test('ES-HyperNEAT preserves evolutionary results with zero-rate SGD', async () => {
    const shared = {
      algorithm: 'ES-HyperNEAT' as const,
      seed: 'iris:es-hyperneat:zero-learning-parity',
      iterations: 1,
      populationSize: 4,
      initialMutations: 20,
      threadCount: 1,
      taskCount: 4,
      stopOnTarget: false,
    }
    const vanilla = await runIrisOracleCase({
      ...shared,
      mode: 'vanilla',
    })
    const learned = await runIrisOracleCase({
      ...shared,
      mode: 'backprop-lamarckian',
      epochs: 2,
      learningRate: 0,
    })

    expect(learned.selectionFitness).toBe(vanilla.selectionFitness)
    expect(learned.inheritedTestFitness).toBe(vanilla.inheritedTestFitness)
    expect(learned.inheritedTestAccuracy).toBe(vanilla.inheritedTestAccuracy)
    expect(learned.firstTargetGeneration).toBe(vanilla.firstTargetGeneration)
    expect(learned.evaluatedGenerations).toBe(vanilla.evaluatedGenerations)
    expect(learned.evolvedGenerations).toBe(vanilla.evolvedGenerations)
    expect(learned.stopReason).toBe(vanilla.stopReason)
    expect(learned.learningWork.learnerUpdates).toBe(2)
  }, 30_000)

  test('DES-HyperNEAT preserves evolutionary results with zero-rate SGD', async () => {
    const shared = {
      algorithm: 'DES-HyperNEAT' as const,
      seed: 'iris:des-hyperneat:zero-learning-parity',
      iterations: 1,
      populationSize: 4,
      initialMutations: 20,
      threadCount: 1,
      taskCount: 4,
      stopOnTarget: false,
    }
    const vanilla = await runIrisOracleCase({
      ...shared,
      mode: 'vanilla',
    })
    const learned = await runIrisOracleCase({
      ...shared,
      mode: 'backprop-lamarckian',
      epochs: 2,
      learningRate: 0,
    })

    expect(learned.selectionFitness).toBe(vanilla.selectionFitness)
    expect(learned.inheritedTestFitness).toBe(vanilla.inheritedTestFitness)
    expect(learned.inheritedTestAccuracy).toBe(vanilla.inheritedTestAccuracy)
    expect(learned.firstTargetGeneration).toBe(vanilla.firstTargetGeneration)
    expect(learned.evaluatedGenerations).toBe(vanilla.evaluatedGenerations)
    expect(learned.evolvedGenerations).toBe(vanilla.evolvedGenerations)
    expect(learned.stopReason).toBe(vanilla.stopReason)
    expect(learned.learningWork.learnerUpdates).toBe(2)
  }, 30_000)

  test('standalone CPPN uses the complete backprop-safe Iris palette', () => {
    const profile = createIrisAlgorithmOptions(Methods.CPPN, {
      enableBackprop: true,
    })
    const genomeOptions = profile.genomeOptions as
      | Record<string, unknown>
      | undefined

    expect(genomeOptions?.hiddenActivations).toEqual(
      defaultBackpropHiddenActivations
    )
    expect(genomeOptions?.outputActivations).toEqual(
      defaultBackpropHiddenActivations
    )
    expect(genomeOptions?.standaloneOutputActivation).toEqual([
      [3, Activation.Softmax],
    ])
  })

  test('ES-HyperNEAT uses the complete backprop-safe generator palette', () => {
    const profile = createIrisAlgorithmOptions(Methods.ES_HyperNEAT, {
      enableBackprop: true,
    })
    const genomeOptions = profile.genomeOptions as
      | Record<string, unknown>
      | undefined

    expect(genomeOptions?.hiddenActivations).toEqual(
      defaultBackpropHiddenActivations
    )
    expect(genomeOptions?.outputActivations).toEqual(
      defaultBackpropHiddenActivations
    )
  })

  test('pins the fixed HyperNEAT Iris coordinate profile', () => {
    expect(createIrisHyperNEATSubstrateProfile()).toEqual({
      inputCount: 4,
      hiddenCount: 4,
      outputCount: 3,
      nodeQueryCount: 7,
      linkQueryCount: 28,
      hash: '03280be4',
    })
  })

  test('pins the ES-HyperNEAT Iris search profile', () => {
    expect(createIrisESHyperNEATSearchProfile()).toEqual({
      inputCount: 4,
      outputCount: 3,
      inputLayout: '-0.5,-0.5;0.5,-0.5;-0.5,0.5;0.5,0.5',
      outputLayout: 'line',
      initialResolution: 4,
      maxResolution: 5,
      iterationLevel: 3,
      maxDiscoveries: 256,
      maxOutgoing: 32,
      varianceThreshold: 0.03,
      divisionThreshold: 0.03,
      bandThreshold: 0.3,
      hash: '3e63018f',
    })
  })

  test('pins the DES-HyperNEAT Iris development profile', () => {
    expect(createIrisDESHyperNEATDevelopmentProfile()).toEqual({
      inputCount: 4,
      outputCount: 3,
      inputLayout: '-0.5,-0.5;0.5,-0.5;-0.5,0.5;0.5,0.5',
      outputLayout: 'line',
      initialResolution: 4,
      maxResolution: 5,
      iterationLevel: 3,
      maxDiscoveries: 16,
      maxOutgoing: 8,
      varianceThreshold: 0.5,
      divisionThreshold: 0.05,
      bandThreshold: 0,
      singleCPPNState: false,
      mutateAllComponents: true,
      enableIdentityMapping: false,
      staticSubstrateDepth: 0,
      maxInputSubstrateDepth: 0,
      maxHiddenSubstrateDepth: 0,
      maxOutputSubstrateDepth: 0,
      useBias: true,
      biasComposition: 'topology-scalar-plus-node-cppn-output',
      linkComposition: 'topology-scalar-times-link-cppn-output',
      hash: '7e861c1b',
    })
  })

  test.each(
    Object.values(Methods)
  )('%s completes a Lamarckian evaluation transaction', async (method) => {
    const best = await irisBackpropDemo({
      method,
      inheritance: 'lamarckian',
      optimizer: {
        kind: 'sgd',
        learningRate: 0.01,
        reduction: 'mean',
      },
      epochs: 1,
      datasetOptions: {
        dataset: new URL('../generated/iris', import.meta.url).pathname,
      },
      population: { options: { populationSize: 2 } },
      evolution: {
        initialMutations: 0,
        iterations: 1,
        secondsLimit: 0,
        quiet: true,
      },
      evaluation: {
        backend: { kind: 'workers', threadCount: 1, taskCount: 2 },
      },
      rng: createRNG(`iris-backprop-integration:${method}`),
    })

    expect(best).toBeDefined()
    expect(best?.fitness).toBeTypeOf('number')
    expect(Number.isFinite(best?.fitness)).toBe(true)
  }, 30_000)

  test('Baldwinian learner disables writeback without disabling training', () => {
    expect(
      createIrisBackpropLearner({
        inheritance: 'baldwinian',
        optimizer: { kind: 'adam', learningRate: 0.01 },
        epochs: 2,
      })
    ).toEqual({
      kind: 'module',
      moduleSpecifier: '@neat-evolution/evaluation-runtime/backprop',
      inheritance: 'baldwinian',
      options: {
        optimizer: { kind: 'adam', learningRate: 0.01 },
        epochs: 2,
        selectionSplit: 'validation',
      },
    })
  })

  test('retains the frozen Vision 03 indirect profiles for comparison', () => {
    expect(createIrisESHyperNEATSearchProfile('vision-03').hash).toBe(
      '597279ea'
    )
    expect(createIrisDESHyperNEATDevelopmentProfile('vision-03').hash).toBe(
      'd0ad2f05'
    )
  })
})
