import type { TrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test, vi } from 'vitest'

import type { StepAgentContext } from '../src/core/StepAgent.js'
import { createStepAgent } from '../src/features/actor-critic/ppo-plugin.js'

function createRecordingExecutor(): TrainableExecutor & {
  accumulatedErrors: number[][]
} {
  return {
    accumulatedErrors: [],
    forward: () => new Float64Array([0.6, 0.4, 0]),
    forwardBatch: (batch) => batch.map(() => new Float64Array([0.6, 0.4, 0])),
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
    getOwnedGradients: () => [],
    applyOwnedGradients: () => {},
  }
}

describe('PPO step-agent plugin', () => {
  test('schedules partial-batch finalization for Baldwinian evaluation', () => {
    const executor = createRecordingExecutor()
    let finalizer: (() => void) | undefined
    let writebackSchedules = 0
    const record = vi.fn()
    const telemetry = vi.fn()
    const context: StepAgentContext = {
      rng: createRNG('ppo-plugin-finalize'),
      stats: {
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
        isLamarckian: false,
        config: {
          optimizer: { kind: 'sgd', learningRate: 0.1 },
          actionCount: 2,
          discountFactor: 0,
          clipEpsilon: 0.2,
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
      })
    )
    expect(telemetry).toHaveBeenCalledWith(
      executor,
      'learner-updates',
      expect.any(Array)
    )
  })
})
