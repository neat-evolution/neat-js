import { describe, expect, test } from 'vite-plus/test'
import type { IrisOracleResult } from '../src/features/iris/irisOracle.js'
import { createIrisReadinessSummary } from '../src/features/iris/irisReadinessSummary.js'

type CompletedIrisResult = Extract<IrisOracleResult, { status: 'completed' }>

describe('createIrisReadinessSummary', () => {
  test('summarizes target rate, held-out accuracy, and species collapse', () => {
    const summary = createIrisReadinessSummary([
      { run: 0, seed: 'seed:0', result: completedResult(0.95, 0.9, 5) },
      { run: 1, seed: 'seed:1', result: completedResult(0.8, 0.8, 2) },
      {
        run: 2,
        seed: 'seed:2',
        result: { algorithm: 'ES-HyperNEAT', status: 'failed', error: 'boom' },
      },
    ])

    expect(summary.arms).toHaveLength(1)
    const arm = summary.arms[0]
    expect(arm).toMatchObject({
      algorithm: 'ES-HyperNEAT',
      completed: 2,
      failed: 1,
      speciesCollapseRuns: 1,
      target: { count: 1, total: 3 },
    })
    expect(arm?.heldOutAccuracy?.mean).toBeCloseTo(0.85, 12)
  })
})

function completedResult(
  selectionFitness: number,
  heldOutAccuracy: number,
  minimumActiveSpecies: number
): CompletedIrisResult {
  return {
    algorithm: 'ES-HyperNEAT',
    status: 'completed',
    selectionFitness,
    heldOutAccuracy,
    firstTargetGeneration: selectionFitness >= 0.9 ? 10 : null,
    speciesStability: {
      minimumActiveSpecies,
      minimumEffectiveSpecies: 3,
      maximumLargestSpeciesShare: 0.5,
    },
  } as unknown as CompletedIrisResult
}
