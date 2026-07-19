import { createGenomeUpdate, genomeUpdateIdentity } from '@neat-evolution/core'
import type { TrainableExecutor } from '@neat-evolution/executor'
import { describe, expect, test, vi } from 'vitest'

import { finalizeLearningEvaluation } from '../src/features/runtime/finalizeLearningEvaluation.js'

function createExecutor(events: string[]): TrainableExecutor {
  return {
    forward: () => new Float64Array([0]),
    forwardBatch: () => [],
    backward() {},
    accumulateBackward() {},
    applyGradients() {},
    zeroGradients() {},
    getWeightGradients: () => new Float64Array(0),
    createSnapshot() {
      events.push('snapshot')
      return {
        forward: () => new Float64Array([0.5]),
        forwardBatch: () => [],
      }
    },
    createRedevelopedCandidate() {
      events.push('redevelop')
      const update = createGenomeUpdate({
        algorithm: 'test',
        sourceRevision: 0,
        structuralSignature: 'fixed',
        parameters: [],
      })
      return {
        id: genomeUpdateIdentity(update),
        executor: {
          forward: () => new Float64Array([1]),
          forwardBatch: () => [],
        },
        update,
      }
    },
    getDevelopmentMetrics: () => ({
      numericRefreshCount: 0,
      fullRedevelopmentCount: 0,
      zeroGradientUpdateCount: 0,
      zeroDisplacementUpdateCount: 0,
    }),
    getParameterActions: () => [],
    getOwnedParameters: () => [],
    getOwnedGradients: () => [],
    applyOwnedGradients: () => {},
  }
}

describe('finalizeLearningEvaluation', () => {
  test('fixes finalization, redevelopment, frozen scoring, and score binding order', () => {
    const events: string[] = []
    const executor = createExecutor(events)
    const recordLearningPhaseScores = vi.fn(() => events.push('bind'))

    const evaluation = finalizeLearningEvaluation({
      executor,
      context: { recordLearningPhaseScores } as never,
      onlineAdaptationScore: 0.4,
      finalizeAdaptation: () => events.push('finalize'),
      scoreFixedCandidate: (candidate) => {
        events.push('score-fixed')
        expect(candidate).not.toBe(executor)
        return { score: 0.6, result: 'fixed' }
      },
      scoreCandidate: (candidate) => {
        events.push('score')
        expect(candidate).not.toBe(executor)
        return { score: 0.75, result: 'scored' }
      },
    })

    expect(events).toEqual([
      'finalize',
      'snapshot',
      'redevelop',
      'score-fixed',
      'score',
      'bind',
    ])
    expect(evaluation).toMatchObject({
      onlineAdaptationScore: 0.4,
      learnedFixedTopologyScore: 0.6,
      fixedTopologyResult: 'fixed',
      redevelopedFinalScore: 0.75,
      result: 'scored',
    })
    expect(recordLearningPhaseScores).toHaveBeenCalledWith(executor, {
      onlineAdaptationScore: 0.4,
      learnedFixedTopologyScore: 0.6,
      redevelopedFinalScore: 0.75,
    })
  })
})
