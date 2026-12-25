import {
  type AlgorithmName,
  algorithms,
} from '@neat-evolution/evolution-session/algorithms'
import { describe, expect, test } from 'vite-plus/test'
import { createIrisHyperNEATSubstrateProfile } from '../src/features/iris/irisGenomeOptions.ts'
import { runIrisOracleCase } from '../src/features/iris/irisOracle.ts'

describe('Iris demo', { concurrent: false }, () => {
  test('pins the fixed HyperNEAT Iris coordinate profile', () => {
    expect(createIrisHyperNEATSubstrateProfile()).toEqual({
      inputCount: 4,
      hiddenCount: 4,
      outputCount: 3,
      nodeQueryCount: 7,
      linkQueryCount: 28,
      hash: '03280be4',
    })
  })

  test.each(Object.keys(algorithms) as AlgorithmName[])(
    '%s completes a seeded evolution run',
    async (algorithm) => {
      const options = {
        algorithm,
        seed: 'iris-integration',
        iterations: 1,
        datasetPath: new URL('../generated/iris', import.meta.url).pathname,
        populationSize: 4,
        initialMutations: 20,
        threadCount: 1,
        stopOnTarget: false,
      }
      const first = await runIrisOracleCase(options)
      const repeated = await runIrisOracleCase(options)

      expect(first.evaluatedGenerations).toBe(2)
      expect(Number.isFinite(first.selectionFitness)).toBe(true)
      expect(repeated.selectionFitness).toBe(first.selectionFitness)
      expect(repeated.heldOutFitness).toBe(first.heldOutFitness)
      expect(repeated.heldOutAccuracy).toBe(first.heldOutAccuracy)
    },
    30_000
  )
})
