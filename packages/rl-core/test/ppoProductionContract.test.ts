import type { LearnerUpdateMetrics } from '@neat-evolution/evaluation-runtime'
import type { TrainableExecutor } from '@neat-evolution/executor'
import { describe, expect, test, vi } from 'vitest'

import {
  createPPOStepAgent,
  type PPOStepAgentConfig,
} from '../src/features/step-agent/ppo/createPPOStepAgent.js'
import { createStubDevelopmentEpoch } from './helpers/createStubDevelopmentEpoch.js'

interface RecordingExecutor extends TrainableExecutor {
  inputs: number[][]
  errors: number[][]
  updates: number[]
  zeroCount: number
}

function createRecordingExecutor(
  outputForCall: (call: number) => Float64Array
): RecordingExecutor {
  let call = 0
  return {
    ...createStubDevelopmentEpoch(),
    inputs: [],
    errors: [],
    updates: [],
    zeroCount: 0,
    forward(input) {
      this.inputs.push(Array.from(input))
      return Float64Array.from(outputForCall(call++))
    },
    forwardBatch(batch) {
      return batch.map((input) => this.forward(input))
    },
    backward() {},
    accumulateBackward(errors) {
      this.errors.push(Array.from(errors))
    },
    applyGradients() {},
    zeroGradients() {
      this.zeroCount++
    },
    getWeightGradients: () => new Float64Array(0),
    getParameterActions: () => [],
    getOwnedParameters: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'ppo-production-fixture' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: 0,
      },
    ],
    getOwnedGradients: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'ppo-production-fixture' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: 1,
      },
    ],
    applyOwnedGradients(gradients, scale) {
      this.updates.push((gradients[0]?.value ?? 0) * scale)
    },
    createSnapshot() {
      return this
    },
  }
}

function config(
  overrides: Partial<PPOStepAgentConfig> = {}
): PPOStepAgentConfig {
  return {
    optimizer: { kind: 'sgd', learningRate: 0.1 },
    policy: { kind: 'categorical', categories: 2 },
    discountFactor: 0,
    clipRange: 0.2,
    entropyCoefficient: 0,
    valueLossCoefficient: 0,
    normalizeAdvantages: false,
    minibatchSize: 1,
    epochs: 1,
    trajectoryConfig: {
      rolloutLength: 'episode',
      batchTransitions: 1,
    },
    ...overrides,
  }
}

function runOneStep(
  agent: ReturnType<typeof createPPOStepAgent>,
  observation = new Float64Array([1]),
  nextState = new Float64Array([2])
): void {
  agent.startEpisode({ episodeIndex: 0 })
  agent.act(observation)
  agent.completeStep({
    reward: 1,
    nextState,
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

describe('PPO production contract', () => {
  test('rejects an invalid production output before opening a rollout step', () => {
    const executor = createRecordingExecutor(
      () => new Float64Array([0.5, 0.5, 0, 99])
    )
    const agent = createPPOStepAgent(executor, config(), () => 0)
    agent.startEpisode({ episodeIndex: 0 })

    expect(() => agent.act(new Float64Array([1]))).toThrow(
      'expected exactly 3 outputs'
    )
  })

  test('discards a minibatch and stops remaining epochs at target KL', () => {
    const executor = createRecordingExecutor((call) =>
      call === 0
        ? new Float64Array([0.5, 0.5, 0])
        : new Float64Array([0.9, 0.1, 0])
    )
    const onTargetKLEarlyStop = vi.fn()
    const onUpdate = vi.fn()
    const agent = createPPOStepAgent(
      executor,
      config({ targetKL: 0.01, epochs: 4 }),
      () => 0,
      { onTargetKLEarlyStop, onUpdate }
    )

    runOneStep(agent)

    expect(executor.updates).toHaveLength(0)
    expect(executor.zeroCount).toBe(1)
    expect(onUpdate).not.toHaveBeenCalled()
    expect(onTargetKLEarlyStop).toHaveBeenCalledOnce()
    expect(onTargetKLEarlyStop).toHaveBeenCalledWith(
      expect.objectContaining({
        approximateKL: 0.8 - Math.log(1.8),
        targetKL: 0.01,
        epoch: 0,
        minibatch: 0,
      })
    )
    expect(agent.toJSON().targetKLEarlyStopCount).toBe(1)
  })

  test('collects a rollout without backward work when updates are disabled', () => {
    const executor = createRecordingExecutor(
      () => new Float64Array([0.5, 0.5, 0])
    )
    const onUpdate = vi.fn()
    const agent = createPPOStepAgent(
      executor,
      config({ updatesEnabled: false, epochs: 4 }),
      () => 0,
      { onUpdate }
    )

    runOneStep(agent)
    agent.finalize()

    expect(executor.errors).toHaveLength(0)
    expect(executor.updates).toHaveLength(0)
    expect(onUpdate).not.toHaveBeenCalled()
    expect(agent.toJSON().optimizer.updateStep).toBe(0)
  })

  test('anneals the clip range by applied optimizer update and reports diagnostics', () => {
    const executor = createRecordingExecutor((call) =>
      call % 2 === 0
        ? new Float64Array([0.5, 0.5, 0])
        : new Float64Array([0.55, 0.45, 0])
    )
    const updates: LearnerUpdateMetrics[] = []
    const agent = createPPOStepAgent(
      executor,
      config({
        clipRange: {
          kind: 'linear',
          initialValue: 0.2,
          finalValue: 0,
          totalSteps: 1,
        },
        targetKL: 1,
        epochs: 2,
      }),
      () => 0,
      { onUpdate: (update) => updates.push(update) }
    )

    runOneStep(agent)

    expect(updates).toHaveLength(2)
    expect(updates.map((update) => update.ppo?.clipRange)).toEqual([0.2, 0])
    for (const update of updates) {
      expect(update.loss).toEqual(
        expect.objectContaining({
          total: expect.any(Number),
          policy: expect.any(Number),
          value: expect.any(Number),
          entropy: expect.any(Number),
        })
      )
      expect(update.ppo).toEqual(
        expect.objectContaining({
          approximateKL: expect.any(Number),
          clipFraction: expect.any(Number),
          explainedVariance: expect.any(Number),
          targetKL: 1,
          targetKLEarlyStopCount: 0,
          samplesPerSecond: expect.any(Number),
        })
      )
      expect(Number.isFinite(update.ppo?.samplesPerSecond)).toBe(true)
    }
  })

  test('diagnostic callbacks transport metrics without changing training', () => {
    const outputForCall = (call: number) =>
      call % 2 === 0
        ? new Float64Array([0.5, 0.5, 0])
        : new Float64Array([0.55, 0.45, 0])
    const silentExecutor = createRecordingExecutor(outputForCall)
    const reportingExecutor = createRecordingExecutor(outputForCall)
    const silentAgent = createPPOStepAgent(
      silentExecutor,
      config({ epochs: 2 }),
      () => 0
    )
    const onUpdate = vi.fn()
    const reportingAgent = createPPOStepAgent(
      reportingExecutor,
      config({ epochs: 2 }),
      () => 0,
      { onUpdate }
    )

    runOneStep(silentAgent)
    runOneStep(reportingAgent)

    expect(onUpdate).toHaveBeenCalledTimes(2)
    expect(reportingExecutor.errors).toEqual(silentExecutor.errors)
    expect(reportingExecutor.updates).toEqual(silentExecutor.updates)
    expect(reportingAgent.toJSON().optimizer).toEqual(
      silentAgent.toJSON().optimizer
    )
  })

  test('updates and normalizes each observation exactly once', () => {
    const executor = createRecordingExecutor(
      () => new Float64Array([0.5, 0.5, 0])
    )
    const agent = createPPOStepAgent(
      executor,
      config({
        trajectoryConfig: {
          rolloutLength: 'episode',
          batchTransitions: 10,
        },
        normalization: { observations: { clip: 10, epsilon: 1e-8 } },
      }),
      () => 0
    )

    agent.startEpisode({ episodeIndex: 0 })
    agent.act(new Float64Array([1]))
    agent.completeStep({
      reward: 0,
      nextState: new Float64Array([3]),
      terminated: false,
      truncated: false,
    })
    agent.act(new Float64Array([3]))
    agent.completeStep({
      reward: 0,
      nextState: new Float64Array([3]),
      terminated: true,
      truncated: false,
    })
    agent.endEpisode({
      fitness: 0,
      episodeReturn: 0,
      totalSteps: 2,
      terminated: true,
    })

    expect(executor.inputs).toHaveLength(3)
    expect(executor.inputs[0]?.[0]).toBe(0)
    expect(executor.inputs[1]?.[0]).toBeCloseTo(1, 8)
    expect(executor.inputs[2]?.[0]).toBeCloseTo(1, 8)
    expect(agent.toJSON().observationMoments?.count).toBe(2)
  })
})
