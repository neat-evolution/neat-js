import type { StaticExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vite-plus/test'
import { createVanillaStepAgent } from '../src/index.js'

function executorReturning(output: ArrayLike<number>): StaticExecutor {
  return {
    forward: () => output,
    forwardBatch: () => [],
  } as unknown as StaticExecutor
}

describe('createVanillaStepAgent', () => {
  test('returns the executor output without copying it', () => {
    const output = new Float64Array([0.25, 0.75])
    const agent = createVanillaStepAgent(executorReturning(output))

    expect(agent.act(new Float64Array([1]))).toBe(output)
  })

  test('converts array outputs and ignores episode lifecycle calls', () => {
    const agent = createVanillaStepAgent(executorReturning([1, 0]))
    const nextState = new Float64Array([1])

    agent.startEpisode({ episodeIndex: 0 })
    expect(agent.act(nextState)).toEqual(new Float64Array([1, 0]))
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
    agent.finalize()
  })
})
