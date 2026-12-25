import { describe, expect, test } from 'vite-plus/test'

import { type TestCase, testCases } from './fixtures/calc_variance/index.ts'

describe('QuadPoint.calcVariance', () => {
  test.each([...testCases.entries()])(
    'should calcVariance for test case #%d',
    (_index, testCase: TestCase) => {
      const result = testCase.quadPoint.calcVariance(...testCase.args)
      expect(result).toEqual(testCase.variance)
    }
  )
})
