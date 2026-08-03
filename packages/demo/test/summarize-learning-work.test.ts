import type { AnyGenome } from '@neat-evolution/core'
import { describe, expect, test } from 'vitest'
import { summarizeLearningWork } from '../src/features/harness/summarizeLearningWork.js'

describe('summarizeLearningWork', () => {
  test('prefers bounded learner summaries over retained update details', () => {
    const genome = {} as AnyGenome
    const evaluator = {
      getTelemetry: () => [
        {
          evaluationIndex: 0,
          participantIndex: 0,
          values: {
            'backprop-learner-summary': {
              updates: 1000,
              samples: 90_000,
              updatedParameterCount: 12_000,
              elapsedMs: 125,
              fusedBatch: true,
              retainedUpdateDetails: 0,
            },
            'learner-updates': [
              {
                samples: 90,
                optimizer: { updatedParameterCount: 12 },
              },
            ],
          },
        },
      ],
    }

    const summary = summarizeLearningWork(evaluator, genome)

    expect(summary).toMatchObject({
      learnerUpdates: 1000,
      learnerSamples: 90_000,
      updatedParameters: 12_000,
      learnerElapsedMs: 125,
      fusedBatch: true,
      retainedUpdateDetails: 0,
    })
  })

  test('distinguishes fixed and finally redeveloped link counts', () => {
    const genome = {} as AnyGenome
    const evaluator = {
      getTelemetry: () => [
        {
          evaluationIndex: 0,
          participantIndex: 0,
          values: {
            'development-epoch': {
              fixedLinkCount: 12,
              redevelopedLinkCount: 0,
              removedLinkCount: 12,
            },
          },
        },
      ],
    }

    expect(summarizeLearningWork(evaluator, genome)).toMatchObject({
      fixedLinks: 12,
      redevelopedLinks: 0,
      removedLinks: 12,
    })
  })

  test('reads bounded PPO lifetime diagnostics without retained updates', () => {
    const genome = {} as AnyGenome
    const evaluator = {
      getTelemetry: () => [
        {
          evaluationIndex: 0,
          participantIndex: 0,
          values: {
            'ppo-learner-summary': {
              updatesEnabled: true,
              updates: 8,
              samples: 2_048,
              updatedParameterCount: 320,
              firstOptimizerUpdateStep: 1,
              lastOptimizerUpdateStep: 8,
              meanTotalLoss: 1.5,
              meanPolicyLoss: -0.1,
              meanValueLoss: 3.2,
              meanEntropy: 2.1,
              meanApproximateKL: 0.01,
              meanClipFraction: 0.2,
              meanExplainedVariance: 0.3,
              targetKLEarlyStopCount: 1,
              elapsedMs: 50,
              retainedUpdateDetails: 0,
            },
            'learner-updates': [{ samples: 1 }],
          },
        },
      ],
    }

    expect(summarizeLearningWork(evaluator, genome)).toMatchObject({
      learnerUpdates: 8,
      learnerSamples: 2_048,
      updatedParameters: 320,
      ppoUpdatesEnabled: true,
      ppoFirstOptimizerUpdateStep: 1,
      ppoLastOptimizerUpdateStep: 8,
      ppoMeanValueLoss: 3.2,
      ppoTargetKLEarlyStops: 1,
      retainedUpdateDetails: 0,
    })
  })

  test('reads fixed-policy retention and redevelopment policy KL', () => {
    const genome = {} as AnyGenome
    const evaluator = {
      getTelemetry: () => [
        {
          evaluationIndex: 0,
          participantIndex: 0,
          values: {
            'learning-phases': {
              onlineAdaptationScore: 0.4,
              learnedFixedTopologyScore: 0.6,
              redevelopedFinalScore: 0.5,
            },
            'redevelopment-policy-kl': {
              samples: 32,
              mean: 0.0125,
              maximum: 0.05,
            },
          },
        },
      ],
    }

    expect(summarizeLearningWork(evaluator, genome)).toMatchObject({
      onlineAdaptationScore: 0.4,
      learnedFixedTopologyScore: 0.6,
      redevelopedFinalScore: 0.5,
      redevelopmentPolicyKLSamples: 32,
      redevelopmentPolicyKLMean: 0.0125,
      redevelopmentPolicyKLMaximum: 0.05,
    })
  })

  test('reads separated actor and critic optimization movement', () => {
    const genome = {} as AnyGenome
    const evaluator = {
      getTelemetry: () => [
        {
          evaluationIndex: 0,
          participantIndex: 0,
          values: {
            'asteroids.actorCriticOptimization': {
              version: 1,
              actor: {
                parameterCount: 10,
                changedParameterCount: 3,
                parameterDisplacementL2: 0.25,
                maximumParameterDisplacement: 0.2,
                appliedUpdates: 4,
                zeroAppliedUpdates: 1,
                appliedParameterUpdates: 9,
                meanAppliedUpdateL2: 0.05,
                maximumAppliedUpdateL2: 0.1,
              },
              critic: {
                parameterCount: 20,
                changedParameterCount: 8,
                parameterDisplacementL2: 0.5,
                maximumParameterDisplacement: 0.3,
                appliedUpdates: 4,
                zeroAppliedUpdates: 0,
                appliedParameterUpdates: 16,
                meanAppliedUpdateL2: 0.1,
                maximumAppliedUpdateL2: 0.2,
              },
            },
          },
        },
      ],
    }

    expect(summarizeLearningWork(evaluator, genome)).toMatchObject({
      actorCriticOptimization: {
        version: 1,
        actor: {
          parameterCount: 10,
          changedParameterCount: 3,
          parameterDisplacementL2: 0.25,
        },
        critic: {
          parameterCount: 20,
          changedParameterCount: 8,
          parameterDisplacementL2: 0.5,
        },
      },
    })
  })
})
