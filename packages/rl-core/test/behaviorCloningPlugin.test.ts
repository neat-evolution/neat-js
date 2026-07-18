import type { TrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import { createStepAgent } from '../src/features/step-agent/behavior-cloning/plugin.js'
import type { StepAgentContext } from '../src/features/step-agent/core/StepAgent.js'
import { createStubDevelopmentEpoch } from './helpers/createStubDevelopmentEpoch.js'

function createRecordingExecutor(): TrainableExecutor & {
  accumulatedErrors: number[][]
  appliedUpdates: number[]
} {
  let gradient = 0
  return {
    ...createStubDevelopmentEpoch(),
    accumulatedErrors: [],
    appliedUpdates: [],
    forward: () => new Float64Array([0.75, 0.25]),
    forwardBatch: (batch) => batch.map(() => new Float64Array([0.75, 0.25])),
    backward() {
      throw new Error('implicit SGD must not be used')
    },
    accumulateBackward(errors) {
      this.accumulatedErrors.push(Array.from(errors))
      gradient += errors[0] ?? 0
    },
    applyGradients() {},
    zeroGradients() {
      gradient = 0
    },
    getWeightGradients: () => new Float64Array(0),
    createSnapshot() {
      return this
    },
    getParameterActions: () => [],
    getOwnedParameters: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'behavior-fixture' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: 0,
      },
    ],
    getOwnedGradients: () => [
      {
        ownerId: { kind: 'ephemeral-model', id: 'behavior-fixture' },
        parameterId: { kind: 'owner-scalar', name: 'weight' },
        value: gradient,
      },
    ],
    applyOwnedGradients(gradients, scale) {
      this.appliedUpdates.push((gradients[0]?.value ?? 0) * scale)
    },
  }
}

describe('behavior-cloning step-agent plugin', () => {
  test.each([
    ['Baldwinian', 'baldwinian', 0],
    ['Lamarckian', 'lamarckian', 1],
  ] as const)('%s training applies the target and schedules expected writeback', (_label, inheritance, expectedWritebacks) => {
    const executor = createRecordingExecutor()
    let writebackSchedules = 0
    let finalizer: (() => void) | undefined
    const context: StepAgentContext = {
      rng: createRNG('behavior-cloning-plugin'),
      scheduleWriteback: () => {
        writebackSchedules++
      },
      scheduleEvaluationFinalizer: (_executor, callback) => {
        finalizer = callback
      },
    }
    const agent = createStepAgent(
      executor,
      {
        config: {
          actionCount: 2,
          optimizer: { kind: 'sgd', learningRate: 0.05 },
        },
        inheritance,
      },
      context
    )

    agent.startEpisode({ episodeIndex: 0 })
    expect(Array.from(agent.act(new Float64Array([0, 0, 0, 0])))).toEqual([
      0.75, 0.25,
    ])
    agent.completeStep({
      reward: 1,
      nextState: new Float64Array([0, 0, 0, 0]),
      terminated: false,
      truncated: true,
      info: { targetAction: 1 },
    })
    agent.endEpisode({
      fitness: 1,
      episodeReturn: 1,
      totalSteps: 1,
      terminated: false,
      truncated: true,
    })
    finalizer?.()

    expect(executor.accumulatedErrors).toEqual([[0.75, -0.75]])
    expect(executor.appliedUpdates).toEqual([expect.closeTo(0.0375, 12)])
    expect(writebackSchedules).toBe(expectedWritebacks)
  })

  test('rejects missing teacher targets', () => {
    const agent = createStepAgent(createRecordingExecutor(), {
      config: {
        actionCount: 2,
        optimizer: { kind: 'sgd', learningRate: 0.05 },
      },
      inheritance: 'baldwinian',
    })
    agent.act(new Float64Array([0, 0, 0, 0]))
    expect(() =>
      agent.completeStep({
        reward: 0,
        nextState: new Float64Array([0, 0, 0, 0]),
        terminated: true,
        truncated: false,
      })
    ).toThrow('outcome.info.targetAction')
  })
})
