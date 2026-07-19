import { describe, expect, test } from 'vitest'
import type { LearningWorkSummary } from '../src/features/harness/summarizeLearningWork.js'
import type { IrisOracleResult } from '../src/features/iris/irisOracle.js'
import { createIrisReadinessSummary } from '../src/features/iris/irisReadinessSummary.js'

type CompletedIrisResult = Extract<IrisOracleResult, { status: 'completed' }>

describe('createIrisReadinessSummary', () => {
  test('pairs arms and stratifies final redevelopment retention', () => {
    const runs = [
      {
        run: 0,
        seed: 'seed:0',
        result: completedResult('vanilla', 0.8, 0.8, 0.9),
      },
      {
        run: 0,
        seed: 'seed:0',
        result: completedResult('backprop-lamarckian', 0.9, 0.85, 0.95, {
          fixedTopologyHash: 'fixed',
          redevelopedTopologyHash: 'changed',
          onlineAdaptationScore: 0.92,
          redevelopedFinalScore: 0.9,
          redevelopedLinks: 8,
          activeOwners: 1,
        }),
      },
      {
        run: 1,
        seed: 'seed:1',
        result: completedResult('vanilla', 0.7, 0.75, 0.8),
      },
      {
        run: 1,
        seed: 'seed:1',
        result: completedResult('backprop-lamarckian', 0.8, 0.8, 0.9, {
          fixedTopologyHash: 'same',
          redevelopedTopologyHash: 'same',
          onlineAdaptationScore: 0.8,
          redevelopedFinalScore: 0.8,
          redevelopedLinks: 4,
          activeOwners: 1,
        }),
      },
    ]

    const summary = createIrisReadinessSummary(runs)
    const learned = summary.arms.find(
      ({ mode }) => mode === 'backprop-lamarckian'
    )
    const paired = summary.pairedEffects[0]

    expect(learned?.topologyRetention?.changed.count).toBe(1)
    expect(learned?.topologyRetention?.changed.minimumScoreDelta).toBeCloseTo(
      -0.02,
      12
    )
    expect(learned?.topologyRetention?.unchanged).toMatchObject({
      count: 1,
      minimumScoreDelta: 0,
    })
    expect(learned).toMatchObject({
      zeroFinalLinkChampions: 0,
      missingActiveOwnerTelemetry: 0,
      speciesCollapseRuns: 0,
    })
    expect(paired?.pairedCount).toBe(2)
    expect(paired?.heldOutAccuracyDifference?.mean).toBeCloseTo(0.075, 12)
    expect(paired?.heldOutFitnessDifference?.mean).toBeCloseTo(0.05, 12)
  })
})

function completedResult(
  mode: 'vanilla' | 'backprop-lamarckian',
  selectionFitness: number,
  inheritedTestFitness: number,
  inheritedTestAccuracy: number,
  learningWorkOverrides: Partial<LearningWorkSummary> = {}
): CompletedIrisResult {
  const learning = mode !== 'vanilla'
  return {
    algorithm: 'ES-HyperNEAT',
    mode,
    status: 'completed',
    selectionFitness,
    inheritedTestFitness,
    inheritedTestAccuracy,
    firstTargetGeneration: selectionFitness >= 0.9 ? 10 : null,
    learningWork: {
      ...emptyLearningWork(),
      learnerUpdates: learning ? 100 : 0,
      updatedParameters: learning ? 10 : 0,
      ...learningWorkOverrides,
    },
    speciesStability: {
      minimumActiveSpecies: 5,
      minimumEffectiveSpecies: 3,
      maximumLargestSpeciesShare: 0.5,
    },
  } as unknown as CompletedIrisResult
}

function emptyLearningWork(): LearningWorkSummary {
  return {
    learnerUpdates: 0,
    learnerSamples: 0,
    updatedParameters: 0,
    learnerElapsedMs: 0,
    fusedBatch: false,
    retainedUpdateDetails: 0,
    ppoFirstOptimizerUpdateStep: 0,
    ppoLastOptimizerUpdateStep: 0,
    ppoMeanTotalLoss: 0,
    ppoMeanPolicyLoss: 0,
    ppoMeanValueLoss: 0,
    ppoMeanEntropy: 0,
    ppoMeanApproximateKL: 0,
    ppoMeanClipFraction: 0,
    ppoMeanExplainedVariance: 0,
    ppoTargetKLEarlyStops: 0,
    numericRefreshes: 0,
    initialMaterializations: 0,
    fullRedevelopments: 0,
    zeroGradientUpdates: 0,
    zeroDisplacementUpdates: 0,
    redevelopmentTimeMs: 0,
    numericRefreshTimeMs: 0,
    generatorVersion: 0,
    materializedVersion: 0,
    numericRefreshCacheHits: 0,
    expressionFlips: 0,
    addedNodes: 0,
    removedNodes: 0,
    addedLinks: 0,
    removedLinks: 0,
    fixedLinks: 0,
    redevelopedLinks: 0,
    fixedLinkQueries: 0,
    fixedNodeQueries: 0,
    fixedOwners: 0,
    activeOwners: 0,
    fixedOwnedParameters: 0,
    redevelopedOwners: 0,
    redevelopedOwnedParameters: 0,
    addedOwners: 0,
    removedOwners: 0,
    addedOwnedParameters: 0,
    removedOwnedParameters: 0,
    redevelopmentPolicyKLSamples: 0,
    redevelopmentPolicyKLMean: 0,
    redevelopmentPolicyKLMaximum: 0,
  }
}
