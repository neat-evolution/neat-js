import {
  type AlgorithmName,
  algorithms,
} from '@neat-evolution/evolution-session/algorithms'
import { describe, expect, test } from 'vite-plus/test'
import {
  createIrisDESHyperNEATDevelopmentProfile,
  createIrisESHyperNEATSearchProfile,
  createIrisHyperNEATSubstrateProfile,
} from '../src/features/iris/irisGenomeOptions.js'
import { runIrisOracleCase } from '../src/features/iris/irisOracle.js'

describe('Iris demo', { concurrent: false }, () => {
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

  test.each(Object.keys(algorithms) as AlgorithmName[])(
    '%s completes a seeded evolution run',
    async (algorithm) => {
      const options = {
        algorithm,
        seed: 'iris-integration',
        iterations: 1,
        datasetPath: new URL('../generated/iris', import.meta.url).pathname,
        populationSize: 4,
        initialMutations: 20,
        threadCount: 1,
        stopOnTarget: false,
      }
      const first = await runIrisOracleCase(options)
      const repeated = await runIrisOracleCase(options)

      expect(first.evaluatedGenerations).toBe(2)
      expect(Number.isFinite(first.selectionFitness)).toBe(true)
      expect(repeated.selectionFitness).toBe(first.selectionFitness)
      expect(repeated.heldOutFitness).toBe(first.heldOutFitness)
      expect(repeated.heldOutAccuracy).toBe(first.heldOutAccuracy)
    },
    30_000
  )

  test('retains the frozen Vision 03 indirect profiles for comparison', () => {
    expect(createIrisESHyperNEATSearchProfile('vision-03').hash).toBe(
      '597279ea'
    )
    expect(createIrisDESHyperNEATDevelopmentProfile('vision-03').hash).toBe(
      'd0ad2f05'
    )
  })
})
