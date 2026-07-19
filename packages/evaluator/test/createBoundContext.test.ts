import { createGenomeUpdate, genomeUpdateIdentity } from '@neat-evolution/core'
import type { TrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import { createBoundContext } from '../src/createBoundContext.js'

const writeback = createGenomeUpdate({
  algorithm: 'test',
  sourceRevision: 0,
  structuralSignature: 'test-structure',
  parameters: [],
})

function createRecordingExecutor(events: string[]): TrainableExecutor {
  return {
    forward: () => new Float64Array(0),
    forwardBatch: () => [],
    backward() {},
    accumulateBackward() {},
    applyGradients() {},
    zeroGradients() {},
    getWeightGradients: () => new Float64Array(0),
    createSnapshot() {
      return this
    },
    createRedevelopedCandidate() {
      events.push('redevelop')
      return {
        id: genomeUpdateIdentity(writeback),
        executor: this,
        update: writeback,
      }
    },
    getDevelopmentMetrics: () => ({
      numericRefreshCount: 0,
      fullRedevelopmentCount: 1,
      zeroGradientUpdateCount: 0,
      zeroDisplacementUpdateCount: 0,
    }),
    getParameterActions: () => [],
    getOwnedParameters: () => [],
    getGenomeUpdate() {
      events.push('writeback')
      return writeback
    },
    getOwnedGradients: () => [],
    applyOwnedGradients: () => {},
  }
}

describe('createBoundContext', () => {
  test('flushes buffered metrics after learner finalizers', async () => {
    const events: string[] = []
    const context = createBoundContext({
      rng: createRNG('metric-flush'),
      telemetry: {
        wants: () => true,
        record: () => {},
        flush: () => {
          events.push('flush')
        },
        toJSON: () => ({
          wantedMetrics: ['learner-update'],
          bufferCapacity: 4,
        }),
      },
    })
    const executor = {
      forward: () => new Float64Array(0),
      forwardBatch: () => [],
    }
    context.executorMap.set(executor, 0)
    context.scheduleEvaluationFinalizer(executor, () => {
      events.push('finalizer')
    })

    await context.finalize([1])

    expect(events).toEqual(['finalizer', 'flush'])
  })

  test('runs each async evaluation finalizer once even without writeback', async () => {
    const context = createBoundContext({ rng: createRNG('finalize-only') })
    const events: string[] = []
    const executor = createRecordingExecutor(events)
    context.executorMap.set(executor, 0)
    context.scheduleEvaluationFinalizer(executor, async () => {
      await Promise.resolve()
      events.push('finalize')
    })

    await expect(context.finalize([2])).resolves.toEqual([{ fitness: 2 }])
    await expect(context.finalize([2])).rejects.toThrow('already finalized')
    expect(events).toEqual(['finalize'])
  })

  test('correlates finalizers, writebacks, callbacks, and telemetry by executor', async () => {
    const context = createBoundContext({ rng: createRNG('finalize-writeback') })
    const events: string[] = []
    const first = createRecordingExecutor(events)
    const second = createRecordingExecutor(events)
    context.executorMap.set(first, 0)
    context.executorMap.set(second, 1)
    context.scheduleWriteback(first)
    context.scheduleWriteback(second)
    context.scheduleEvaluationFinalizer(first, () => {
      events.push('finalize:0')
    })
    context.scheduleEvaluationFinalizer(second, () => {
      events.push('finalize:1')
    })
    context.onFitness(first, (fitness) => events.push(`fitness:0:${fitness}`))
    context.onFitness(second, (fitness) => events.push(`fitness:1:${fitness}`))
    context.recordTelemetry(first, 'episode.return', 3)
    context.recordTelemetry(second, 'episode.return', 7)

    await expect(context.finalize([11, 13])).resolves.toEqual([
      {
        fitness: 11,
        writeback,
        telemetry: { 'episode.return': 3 },
      },
      {
        fitness: 13,
        writeback,
        telemetry: { 'episode.return': 7 },
      },
    ])
    expect(events).toEqual([
      'finalize:0',
      'finalize:1',
      'writeback',
      'writeback',
      'fitness:0:11',
      'fitness:1:13',
    ])
  })

  test('does not capture writebacks or fire callbacks after a finalizer fails', async () => {
    const context = createBoundContext({ rng: createRNG('finalizer-failure') })
    const events: string[] = []
    const executor = createRecordingExecutor(events)
    context.executorMap.set(executor, 0)
    context.scheduleWriteback(executor)
    context.scheduleEvaluationFinalizer(executor, () => {
      throw new Error('finalizer failed')
    })
    context.onFitness(executor, () => events.push('fitness'))

    await expect(context.finalize([1])).rejects.toThrow('finalizer failed')
    expect(events).toEqual([])
  })

  test('binds canonical fitness and writeback to a redeveloped candidate', async () => {
    const context = createBoundContext({ rng: createRNG('phase-scores') })
    const events: string[] = []
    const executor = createRecordingExecutor(events)
    context.executorMap.set(executor, 0)
    context.scheduleWriteback(executor)

    const candidate = context.createRedevelopedCandidate(executor)
    context.recordLearningPhaseScores(executor, {
      onlineAdaptationScore: 3,
      learnedFixedTopologyScore: 5,
      redevelopedFinalScore: 7,
    })

    await expect(context.finalize([7])).resolves.toEqual([
      {
        fitness: 7,
        learning: {
          onlineAdaptationScore: 3,
          learnedFixedTopologyScore: 5,
          redevelopedFinalScore: 7,
          candidateId: candidate.id,
          candidateUpdate: writeback,
        },
        writeback,
        telemetry: {
          'development-epoch': {
            numericRefreshCount: 0,
            fullRedevelopmentCount: 1,
            zeroGradientUpdateCount: 0,
            zeroDisplacementUpdateCount: 0,
          },
          'learning-phases': {
            onlineAdaptationScore: 3,
            learnedFixedTopologyScore: 5,
            redevelopedFinalScore: 7,
            candidateId: candidate.id,
          },
        },
      },
    ])
    expect(events).toEqual(['redevelop'])
  })

  test('rejects a pre-redevelopment score as canonical fitness', async () => {
    const context = createBoundContext({ rng: createRNG('wrong-score') })
    const executor = createRecordingExecutor([])
    context.executorMap.set(executor, 0)
    context.createRedevelopedCandidate(executor)
    context.recordLearningPhaseScores(executor, {
      onlineAdaptationScore: 3,
      redevelopedFinalScore: 7,
    })

    await expect(context.finalize([3])).rejects.toThrow(
      'Canonical fitness must equal'
    )
  })
})
