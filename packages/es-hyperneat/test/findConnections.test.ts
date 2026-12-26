import { createPhenotype } from '@neat-evolution/cppn'
import { createExecutor } from '@neat-evolution/executor'
import type { Point } from '@neat-evolution/hyperneat'
import { describe, expect, test } from 'vite-plus/test'

import { type TestCase, testCases } from './fixtures/find_connections/index.ts'
import { findConnectionsByTree } from './reference/findConnectionsByTree.ts'

const sortTargets = (targets: Array<{ node: Point; edge: number }>) => {
  return [...targets].sort((a, b) => {
    return a.node[0] - b.node[0] || a.node[1] - b.node[1] || a.edge - b.edge
  })
}

describe('findConnectionsByTree', () => {
  test.each([...testCases.entries()])(
    'should export the same factoryOptions for test case #%d',
    (_index, testCase: TestCase) => {
      const { genome, factoryOptions } = testCase
      const result = genome.toFactoryOptions()
      expect(result).toEqual(factoryOptions)
    }
  )

  test.each([...testCases.entries()])(
    'should create a phenotype for test case #%d',
    (_index, testCase: TestCase) => {
      const { genome, phenotype } = testCase
      const result = createPhenotype(genome)
      expect(result.length).toEqual(phenotype.length)
      expect(result.inputs).toEqual(phenotype.inputs)
      expect(result.outputs).toEqual(phenotype.outputs)
      expect(result.actions.length).toEqual(phenotype.actions.length)
    }
  )

  test.each([...testCases.entries()])(
    'should return targets for test case #%d',
    (_index, testCase: TestCase) => {
      const [x, y, cppn, reverse, options] = testCase.args
      const executor = createExecutor(cppn)
      const targets = findConnectionsByTree(
        x,
        y,
        (ends) => executor.forward(ends)[0] as number,
        reverse,
        options
      )
      expect(sortTargets(targets)).toEqual(sortTargets(testCase.targets))
    }
  )
})
