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
})
