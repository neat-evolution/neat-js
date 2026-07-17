import type { TrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import type { StepAgentContext } from '../src/core/StepAgent.js'
import { createStepAgent } from '../src/features/behavior-cloning/plugin.js'

function createRecordingExecutor(): TrainableExecutor & {
  backwardCalls: Array<{ errors: number[]; learningRate: number }>
} {
  return {
    backwardCalls: [],
    forward: () => new Float64Array([0.75, 0.25]),
    forwardBatch: (batch) => batch.map(() => new Float64Array([0.75, 0.25])),
    backward(errors, learningRate) {
      this.backwardCalls.push({ errors: Array.from(errors), learningRate })
    },
    accumulateBackward() {},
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

describe('behavior-cloning step-agent plugin', () => {
  test.each([
    ['Baldwinian', false, 0],
    ['Lamarckian', true, 1],
  ] as const)('%s training applies the target and schedules expected writeback', (_label, isLamarckian, expectedWritebacks) => {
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
        config: { actionCount: 2, learningRate: 0.05 },
        isLamarckian,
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

    expect(executor.backwardCalls).toEqual([
      { errors: [0.75, -0.75], learningRate: 0.05 },
    ])
    expect(writebackSchedules).toBe(expectedWritebacks)
  })

  test('rejects missing teacher targets', () => {
    const agent = createStepAgent(createRecordingExecutor(), {
      config: { actionCount: 2, learningRate: 0.05 },
      isLamarckian: false,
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
