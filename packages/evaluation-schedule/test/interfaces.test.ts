import type { FitnessData, GenomeEntries } from '@neat-evolution/evaluator'
import { describe, expectTypeOf, test } from 'vitest'

import type {
  EvaluationSchedule,
  EvaluationSchedulerContext,
} from '../src/index.js'

describe('EvaluationSchedulerContext', () => {
  // eslint-disable-next-line vitest/expect-expect
  test('should have correct type structure', () => {
    type Context = EvaluationSchedulerContext

    expectTypeOf<Context>().toHaveProperty('evaluateIndependent')
    expectTypeOf<Context>().toHaveProperty('parallelism')
    expectTypeOf<Context>().toHaveProperty('evaluateIndependentBatch')
    expectTypeOf<Context>().toHaveProperty('evaluateGroup')
  })
})

describe('EvaluationSchedule', () => {
  // eslint-disable-next-line vitest/expect-expect
  test('should have evaluate method with correct signature', () => {
    type Schedule = EvaluationSchedule

    expectTypeOf<Schedule>().toHaveProperty('evaluate')
    expectTypeOf<Schedule['evaluate']>().toBeFunction()
  })

  // eslint-disable-next-line vitest/expect-expect
  test('should return AsyncIterable<FitnessData>', async () => {
    const mockSchedule: EvaluationSchedule = {
      evaluate: async function* (
        _context: EvaluationSchedulerContext,
        _genomeEntries: GenomeEntries
      ): AsyncIterable<FitnessData> {
        yield [0, 0, 1.0] as FitnessData
      },
    }

    const result = mockSchedule.evaluate(
      {} as unknown as EvaluationSchedulerContext,
      [] as GenomeEntries
    )
    expectTypeOf(result).toEqualTypeOf<AsyncIterable<FitnessData>>()
  })
})
