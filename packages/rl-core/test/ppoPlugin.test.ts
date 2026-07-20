import {
  LEARNER_UPDATE_METRIC,
  PPO_LEARNER_SUMMARY_TELEMETRY,
  PPO_TARGET_KL_EARLY_STOP_METRIC,
  type PPOLearnerSummary,
} from '@neat-evolution/evaluation-runtime'
import type { TrainableExecutor } from '@neat-evolution/executor'
import { createWorkerMetricSink } from '@neat-evolution/telemetry'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test, vi } from 'vitest'

import type { StepAgentContext } from '../src/features/step-agent/core/StepAgent.js'
import { createStepAgent } from '../src/features/step-agent/ppo/plugin.js'
import { createStubDevelopmentEpoch } from './helpers/createStubDevelopmentEpoch.js'

function createRecordingExecutor(
  outputForCall: (call: number) => Float64Array = () =>
    new Float64Array([0.6, 0.4, 0])
): TrainableExecutor & {
  accumulatedErrors: number[][]
} {
  let forwardCalls = 0
  return {
    ...createStubDevelopmentEpoch(),
    accumulatedErrors: [],
    forward: () => Float64Array.from(outputForCall(forwardCalls++)),
    forwardBatch: (batch) => batch.map(() => outputForCall(forwardCalls++)),
    backward() {},
    accumulateBackward(outputErrors) {
      this.accumulatedErrors.push(Array.from(outputErrors))
    },
    applyGradients() {},
    zeroGradients() {},
    getWeightGradients: () => new Float64Array(0),
    createSnapshot() {
      return this
    },
    getParameterActions: () => [],
    getOwnedParameters: () => [],
    getOwnedGradients: () => [],
    applyOwnedGradients: () => {},
  }
}

describe('PPO step-agent plugin', () => {
  test('resolves worker-safe metadata strata and retains sampling telemetry', () => {
    const summaries: PPOLearnerSummary[] = []
    let finalizer: (() => void) | undefined
    const agent = createStepAgent(
      createRecordingExecutor(),
      {
        config: {
          optimizer: { kind: 'sgd', learningRate: 0.1 },
          policy: { kind: 'categorical', categories: 2 },
          discountFactor: 0,
          clipRange: 0.2,
          entropyCoefficient: 0,
          normalizeAdvantages: false,
          minibatchSize: 2,
          epochs: 1,
          trajectoryConfig: { rolloutLength: 'episode', batchTransitions: 2 },
          importanceSampling: {
            kind: 'stratified-with-replacement',
            strata: [
              { key: 'quiet', targetMass: 0.5 },
              { key: 'engagement', targetMass: 0.5 },
            ],
            fallbackStratum: 'quiet',
            stratumPath: ['decisionContext', 'category'],
          },
        },
      },
      {
        rng: createRNG('ppo-plugin-context-sampling'),
        scheduleEvaluationFinalizer: (_executor, callback) => {
          finalizer = callback
        },
        recordTelemetry(_executor, key, value) {
          if (key === PPO_LEARNER_SUMMARY_TELEMETRY) {
            summaries.push(value as PPOLearnerSummary)
          }
        },
      }
    )
    for (const [episodeIndex, category] of ['quiet', 'engagement'].entries()) {
      agent.startEpisode({ episodeIndex })
      agent.act(new Float64Array([1]))
      agent.completeStep({
        reward: 1,
        nextState: new Float64Array([1]),
        terminated: true,
        truncated: false,
        info: { decisionContext: { category } },
      })
      agent.endEpisode({
        fitness: 1,
        episodeReturn: 1,
        totalSteps: 1,
        terminated: true,
      })
    }
    finalizer?.()

    expect(summaries[0]?.importanceSampling).toMatchObject({
      epochs: 1,
      meanEffectiveSampleSize: 2,
      minimumEffectiveSampleSize: 2,
      meanUniqueSelected: 2,
      maximumImportanceWeight: 1,
      meanImportanceWeight: 1,
      strata: [
        { key: 'quiet', population: 1, selectedDraws: 1, uniqueSelected: 1 },
        {
          key: 'engagement',
          population: 1,
          selectedDraws: 1,
          uniqueSelected: 1,
        },
      ],
    })
  })

  test('keeps one Adam timeline per lifetime and starts each new agent at step one', () => {
    const summaries: PPOLearnerSummary[] = []

    function runLifetime(episodes: number, seed: string): void {
      let finalizer: (() => void) | undefined
      const executor = createRecordingExecutor()
      const agent = createStepAgent(
        executor,
        {
          inheritance: 'lamarckian',
          config: {
            optimizer: { kind: 'adam', learningRate: 0.01 },
            policy: { kind: 'categorical', categories: 2 },
            discountFactor: 0,
            clipRange: 0.2,
            entropyCoefficient: 0,
            normalizeAdvantages: false,
            minibatchSize: 1,
            epochs: 1,
            trajectoryConfig: {
              rolloutLength: 'episode',
              batchTransitions: 1,
            },
          },
        },
        {
          rng: createRNG(seed),
          scheduleEvaluationFinalizer: (_executor, callback) => {
            finalizer = callback
          },
          recordTelemetry(_executor, key, value) {
            if (key !== PPO_LEARNER_SUMMARY_TELEMETRY) return
            summaries.push(value as PPOLearnerSummary)
          },
        }
      )

      for (let episodeIndex = 0; episodeIndex < episodes; episodeIndex++) {
        agent.startEpisode({ episodeIndex })
        agent.act(new Float64Array([1]))
        agent.completeStep({
          reward: 1,
          nextState: new Float64Array([1]),
          terminated: true,
          truncated: false,
        })
        agent.endEpisode({
          fitness: 1,
          episodeReturn: 1,
          totalSteps: 1,
          terminated: true,
        })
      }
      finalizer?.()
    }

    runLifetime(2, 'ppo-plugin-adam-lifetime:first')
    runLifetime(1, 'ppo-plugin-adam-lifetime:second')

    expect(summaries).toEqual([
      {
        version: 1,
        learner: 'ppo',
        updatesEnabled: true,
        updates: 2,
        samples: 2,
        updatedParameterCount: 0,
        firstOptimizerUpdateStep: 1,
        lastOptimizerUpdateStep: 2,
        meanTotalLoss: expect.any(Number),
        meanPolicyLoss: expect.any(Number),
        meanValueLoss: expect.any(Number),
        meanEntropy: expect.any(Number),
        meanApproximateKL: expect.any(Number),
        meanClipFraction: expect.any(Number),
        meanExplainedVariance: expect.any(Number),
        targetKLEarlyStopCount: 0,
        elapsedMs: expect.any(Number),
        retainedUpdateDetails: 0,
        zeroGradientUpdates: 2,
        zeroDisplacementUpdates: 2,
        rollouts: 2,
        maxConcurrentStreams: 1,
        trajectoriesCollected: 2,
        acceptedMinibatches: 2,
        rejectedMinibatches: 0,
        transitionsCollected: 2,
        actionCounts: [1, 1],
        meanReward: 1,
        rewardStandardDeviation: 0,
        meanRawAdvantage: 1,
        rawAdvantageStandardDeviation: 0,
        meanNormalizedAdvantage: 1,
        normalizedAdvantageStandardDeviation: 0,
        meanOldValue: 0,
        meanNextValue: 0,
        meanReturnTarget: 1,
        meanCurrentValue: 0,
      },
      {
        version: 1,
        learner: 'ppo',
        updatesEnabled: true,
        updates: 1,
        samples: 1,
        updatedParameterCount: 0,
        firstOptimizerUpdateStep: 1,
        lastOptimizerUpdateStep: 1,
        meanTotalLoss: expect.any(Number),
        meanPolicyLoss: expect.any(Number),
        meanValueLoss: expect.any(Number),
        meanEntropy: expect.any(Number),
        meanApproximateKL: expect.any(Number),
        meanClipFraction: expect.any(Number),
        meanExplainedVariance: expect.any(Number),
        targetKLEarlyStopCount: 0,
        elapsedMs: expect.any(Number),
        retainedUpdateDetails: 0,
        zeroGradientUpdates: 1,
        zeroDisplacementUpdates: 1,
        rollouts: 1,
        maxConcurrentStreams: 1,
        trajectoriesCollected: 1,
        acceptedMinibatches: 1,
        rejectedMinibatches: 0,
        transitionsCollected: 1,
        actionCounts: [0, 1],
        meanReward: 1,
        rewardStandardDeviation: 0,
        meanRawAdvantage: 1,
        rawAdvantageStandardDeviation: 0,
        meanNormalizedAdvantage: 1,
        normalizedAdvantageStandardDeviation: 0,
        meanOldValue: 0,
        meanNextValue: 0,
        meanReturnTarget: 1,
        meanCurrentValue: 0,
      },
    ])
  })

  test('schedules partial-batch finalization for Baldwinian evaluation', () => {
    const executor = createRecordingExecutor()
    let finalizer: (() => void) | undefined
    let writebackSchedules = 0
    const record = vi.fn()
    const telemetry = vi.fn()
    const context: StepAgentContext = {
      rng: createRNG('ppo-plugin-finalize'),
      telemetry: {
        wants: () => true,
        record,
        toJSON: () => ({ wantedMetrics: ['learner-update'] }),
      },
      recordTelemetry: telemetry,
      scheduleWriteback: () => {
        writebackSchedules += 1
      },
      scheduleEvaluationFinalizer: (_executor, callback) => {
        finalizer = callback
      },
    }
    const agent = createStepAgent(
      executor,
      {
        inheritance: 'baldwinian',
        config: {
          optimizer: { kind: 'sgd', learningRate: 0.1 },
          policy: { kind: 'categorical', categories: 2 },
          discountFactor: 0,
          clipRange: 0.2,
          entropyCoefficient: 0,
          normalizeAdvantages: false,
          minibatchSize: 1,
          epochs: 1,
          trajectoryConfig: {
            rolloutLength: 'episode',
            batchTransitions: 2,
          },
        },
      },
      context
    )

    agent.startEpisode({ episodeIndex: 0 })
    agent.act(new Float64Array([1, 0]))
    agent.completeStep({
      reward: 1,
      nextState: new Float64Array([0, 1]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: 1,
      episodeReturn: 1,
      totalSteps: 1,
      terminated: true,
    })

    expect(writebackSchedules).toBe(0)
    expect(executor.accumulatedErrors).toHaveLength(0)
    expect(finalizer).toBeTypeOf('function')
    finalizer?.()
    expect(executor.accumulatedErrors).toHaveLength(1)
    expect(record).toHaveBeenCalledWith(
      'learner-update',
      expect.objectContaining({
        version: 1,
        learner: 'ppo',
        samples: 1,
        loss: expect.objectContaining({ total: expect.any(Number) }),
        ppo: expect.objectContaining({
          approximateKL: expect.any(Number),
          clipFraction: expect.any(Number),
          explainedVariance: expect.any(Number),
        }),
      })
    )
    expect(telemetry).toHaveBeenCalledWith(
      executor,
      PPO_LEARNER_SUMMARY_TELEMETRY,
      expect.objectContaining({
        learner: 'ppo',
        updatesEnabled: true,
        updates: 1,
        samples: 1,
        firstOptimizerUpdateStep: 1,
        lastOptimizerUpdateStep: 1,
        retainedUpdateDetails: 0,
      })
    )
  })

  test('records a target-KL stop without applying the rejected minibatch', () => {
    const executor = createRecordingExecutor((call) =>
      call === 0
        ? new Float64Array([0.5, 0.5, 0])
        : new Float64Array([0.9, 0.1, 0])
    )
    const record = vi.fn()
    const agent = createStepAgent(
      executor,
      {
        config: {
          optimizer: { kind: 'sgd', learningRate: 0.1 },
          policy: { kind: 'categorical', categories: 2 },
          discountFactor: 0,
          clipRange: 0.2,
          targetKL: 0.01,
          entropyCoefficient: 0,
          normalizeAdvantages: false,
          minibatchSize: 1,
          epochs: 4,
          trajectoryConfig: {
            rolloutLength: 'episode',
            batchTransitions: 1,
          },
        },
      },
      {
        rng: createRNG('ppo-plugin-target-kl'),
        telemetry: {
          wants: () => true,
          record,
          toJSON: () => ({
            wantedMetrics: [PPO_TARGET_KL_EARLY_STOP_METRIC],
          }),
        },
      }
    )
    agent.startEpisode({ episodeIndex: 0 })
    agent.act(new Float64Array([1]))
    agent.completeStep({
      reward: 1,
      nextState: new Float64Array([1]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: 1,
      episodeReturn: 1,
      totalSteps: 1,
      terminated: true,
    })

    expect(record).toHaveBeenCalledOnce()
    expect(record).toHaveBeenCalledWith(
      PPO_TARGET_KL_EARLY_STOP_METRIC,
      expect.objectContaining({
        learner: 'ppo',
        targetKL: 0.01,
      })
    )
  })

  test('schedules Lamarckian writeback only after a finalized update', () => {
    const executor = createRecordingExecutor()
    let finalizer: (() => void) | undefined
    const scheduleWriteback = vi.fn()
    const agent = createStepAgent(
      executor,
      {
        inheritance: 'lamarckian',
        config: {
          optimizer: { kind: 'sgd', learningRate: 0.1 },
          policy: { kind: 'categorical', categories: 2 },
          discountFactor: 0,
          clipRange: 0.2,
          entropyCoefficient: 0,
          normalizeAdvantages: false,
          minibatchSize: 1,
          epochs: 1,
          trajectoryConfig: {
            rolloutLength: 'episode',
            batchTransitions: 1,
          },
        },
      },
      {
        rng: createRNG('ppo-plugin-lamarckian-finalize'),
        scheduleWriteback,
        scheduleEvaluationFinalizer: (_executor, callback) => {
          finalizer = callback
        },
      }
    )

    expect(scheduleWriteback).not.toHaveBeenCalled()
    agent.startEpisode({ episodeIndex: 0 })
    agent.act(new Float64Array([1]))
    agent.completeStep({
      reward: 1,
      nextState: new Float64Array([1]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: 1,
      episodeReturn: 1,
      totalSteps: 1,
      terminated: true,
    })
    expect(scheduleWriteback).not.toHaveBeenCalled()

    finalizer?.()

    expect(scheduleWriteback).toHaveBeenCalledOnce()
    expect(scheduleWriteback).toHaveBeenCalledWith(executor)
  })

  test('delivers complete PPO diagnostics through a bounded worker sink exactly once', () => {
    const sent = vi.fn()
    const telemetry = createWorkerMetricSink(
      { wantedMetrics: [LEARNER_UPDATE_METRIC], bufferCapacity: 4 },
      sent
    )
    const agent = createStepAgent(
      createRecordingExecutor(),
      {
        config: {
          optimizer: { kind: 'sgd', learningRate: 0.1 },
          policy: { kind: 'categorical', categories: 2 },
          discountFactor: 0,
          clipRange: 0.2,
          targetKL: 1,
          entropyCoefficient: 0,
          normalizeAdvantages: false,
          minibatchSize: 1,
          epochs: 1,
          trajectoryConfig: {
            rolloutLength: 'episode',
            batchTransitions: 1,
          },
        },
      },
      { rng: createRNG('ppo-plugin-worker-metrics'), telemetry }
    )

    agent.startEpisode({ episodeIndex: 0 })
    agent.act(new Float64Array([1]))
    agent.completeStep({
      reward: 1,
      nextState: new Float64Array([1]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: 1,
      episodeReturn: 1,
      totalSteps: 1,
      terminated: true,
    })
    telemetry.flush?.()
    telemetry.flush?.()

    expect(sent).toHaveBeenCalledOnce()
    expect(sent).toHaveBeenCalledWith([
      {
        metric: LEARNER_UPDATE_METRIC,
        value: expect.objectContaining({
          learner: 'ppo',
          samples: 1,
          loss: expect.objectContaining({
            total: expect.any(Number),
            policy: expect.any(Number),
            value: expect.any(Number),
            entropy: expect.any(Number),
          }),
          ppo: expect.objectContaining({
            approximateKL: expect.any(Number),
            clipFraction: expect.any(Number),
            explainedVariance: expect.any(Number),
            clipRange: 0.2,
            targetKL: 1,
            targetKLEarlyStopCount: 0,
            samplesPerSecond: expect.any(Number),
          }),
          optimizer: expect.objectContaining({
            learningRate: 0.1,
            gradientNorm: expect.any(Number),
          }),
        }),
      },
    ])
  })
})
