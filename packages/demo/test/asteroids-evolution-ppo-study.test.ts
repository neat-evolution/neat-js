import { describe, expect, test } from 'vitest'
import {
  ASTEROIDS_EVOLUTION_PPO_ALGORITHMS,
  type AsteroidsEvolutionPPOSampler,
  type AsteroidsEvolutionPPOStudyRun,
  createAsteroidsEvolutionPPOStudySummary,
} from '../src/features/asteroids/asteroidsEvolutionPPOStudy.js'
import type {
  AsteroidsMode,
  AsteroidsOracleCompletedResult,
} from '../src/features/asteroids/asteroidsOracle.js'

describe('Asteroids evolutionary PPO study', () => {
  test('audits every family, control, sampler, and redevelopment boundary', () => {
    const summary = createAsteroidsEvolutionPPOStudySummary(createRuns(), {
      phase: 'development',
      requestedRuns: 1,
      seed: 'project-40:summary',
      bootstrapSamples: 20,
    })

    expect(summary.lifecycle).toEqual({
      numericRefresh: 'optimizer-update',
      fullTopologyRedevelopment: 'evaluation-finalization',
      ppoPeriodicRedevelopment: 'unsupported-rollout-invalidating',
    })
    expect(summary.arms).toHaveLength(24)
    expect(summary.pairedEffects).toHaveLength(16)
    expect(summary.bootstrapSamples).toBe(20)
    const firstEffect = summary.pairedEffects[0]
    if (firstEffect == null) throw new Error('Missing paired-effect fixture')
    expect(firstEffect.validationAUCDifference95).toEqual([
      firstEffect.meanValidationAUCDifference,
      firstEffect.meanValidationAUCDifference,
    ])
    expect(firstEffect.heldOutRawReturnDifference95).toEqual([
      firstEffect.meanHeldOutRawReturnDifference,
      firstEffect.meanHeldOutRawReturnDifference,
    ])
    expect(summary.failures).toBe(0)
    expect(summary.workViolations).toEqual([])
    expect(summary.recommendation).toBe('development-only')
    expect(
      summary.arms.find(
        ({ algorithm, mode, sampler }) =>
          algorithm === 'ES-HyperNEAT' &&
          mode === 'ppo-lamarckian' &&
          sampler === 'importance-corrected'
      )
    ).toMatchObject({
      topologyChangedShare: 1,
      meanRedevelopmentDelta: -10,
      meanImportanceESS: 80,
      maximumImportanceWeight: 1.5,
    })
  })

  test('invalidates a paired study when configured learner work differs', () => {
    const runs = createRuns()
    const mismatch = runs.find(
      ({ result, sampler }) =>
        result.algorithm === 'NEAT' &&
        result.mode === 'ppo-lamarckian' &&
        sampler === 'uniform'
    )
    if (mismatch?.result.status !== 'completed') {
      throw new Error('Missing study mismatch fixture')
    }
    const budget = mismatch.result.ppoLearningBudget
    if (budget == null) throw new Error('Missing PPO budget fixture')
    budget.minibatchSize = 8

    const summary = createAsteroidsEvolutionPPOStudySummary(runs, {
      phase: 'development',
      requestedRuns: 1,
      seed: 'project-40:mismatch',
      bootstrapSamples: 20,
    })
    expect(summary.recommendation).toBe('invalid-study')
    expect(summary.workViolations).toContain(
      'NEAT/uniform/ppo-no-update:configured-work'
    )
  })
})

function createRuns(): AsteroidsEvolutionPPOStudyRun[] {
  const runs: AsteroidsEvolutionPPOStudyRun[] = []
  for (const algorithm of ASTEROIDS_EVOLUTION_PPO_ALGORITHMS) {
    runs.push({
      run: 0,
      seed: 'project-40:test',
      sampler: 'not-applicable',
      result: completed(algorithm, 'vanilla', 'not-applicable'),
    })
    runs.push({
      run: 0,
      seed: 'project-40:test',
      sampler: 'uniform',
      result: completed(algorithm, 'ppo-no-update', 'uniform'),
    })
    for (const mode of ['ppo-baldwinian', 'ppo-lamarckian'] as const) {
      for (const sampler of ['uniform', 'importance-corrected'] as const) {
        runs.push({
          run: 0,
          seed: 'project-40:test',
          sampler,
          result: completed(algorithm, mode, sampler),
        })
      }
    }
  }
  return runs
}

function completed(
  algorithm: (typeof ASTEROIDS_EVOLUTION_PPO_ALGORITHMS)[number],
  mode: AsteroidsMode,
  sampler: AsteroidsEvolutionPPOSampler
): AsteroidsOracleCompletedResult {
  const learned = mode !== 'vanilla'
  const lamarckian = mode === 'ppo-lamarckian'
  const indirect = algorithm !== 'NEAT'
  const validation = lamarckian ? 130 : mode === 'ppo-baldwinian' ? 115 : 100
  return {
    algorithm,
    mode,
    status: 'completed',
    inputEncoding: 'complete-v5',
    populationSize: 2,
    trainingEpisodes: 1,
    validationEpisodes: 1,
    testEpisodes: 1,
    maxEpisodeSteps: 128,
    ...(learned
      ? {
          ppoLearningBudget: {
            updatesEnabled: mode !== 'ppo-no-update',
            epochsPerBatch: 4,
            batchTransitions: 128,
            minibatchSize: 32,
            rolloutLength: 128,
            maximumTransitionsPerLifetime: 128,
            maximumBatchesPerLifetime: 1,
            maximumOptimizerUpdatesPerLifetime: 16,
            scheduleClock: 'accepted-optimizer-update',
            contextSampling: sampler === 'importance-corrected',
          },
        }
      : {}),
    selectionRawReturn: learned ? 110 : 100,
    ...(learned
      ? {
          selectionPreLearningRawReturn: 100,
          selectionFixedTopologyRawReturn: 120,
          redevelopment: {
            fixedTopologyRawReturn: 120,
            redevelopedRawReturn: 110,
            rawReturnDelta: -10,
            retentionRatio: 110 / 120,
            policyKLSamples: 10,
            policyKLMean: 0.01,
            policyKLMaximum: 0.02,
            topologyChanged: indirect,
            disconnected: false,
          },
        }
      : {}),
    inheritedTestRawReturn: validation,
    learningWork: {
      learnerSamples: learned && mode !== 'ppo-no-update' ? 512 : 0,
      learnerUpdates: learned && mode !== 'ppo-no-update' ? 16 : 0,
      ppoImportanceSamplingEpochs: sampler === 'importance-corrected' ? 4 : 0,
      ppoImportanceMeanESS: sampler === 'importance-corrected' ? 80 : 0,
      ppoImportanceMaximumWeight: sampler === 'importance-corrected' ? 1.5 : 0,
    },
    generations: [
      {
        generation: 0,
        environmentWork: {
          preLearningDecisions: learned ? 100 : 0,
          adaptationDecisions: learned ? 100 : 0,
          fixedTopologyScoringDecisions: learned ? 100 : 0,
          frozenScoringDecisions: 100,
          totalDecisions: learned ? 400 : 100,
        },
      },
    ],
    validationSelection: {
      generation: 0,
      rawReturn: validation,
      fitness: 0,
      candidates: [
        {
          generation: 0,
          trainingRawReturn: 100,
          validationRawReturn: validation,
        },
      ],
    },
  } as unknown as AsteroidsOracleCompletedResult
}
