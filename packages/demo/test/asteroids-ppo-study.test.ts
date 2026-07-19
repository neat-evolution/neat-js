import { describe, expect, test } from 'vitest'
import type {
  AsteroidsMode,
  AsteroidsOracleCompletedResult,
} from '../src/features/asteroids/asteroidsOracle.js'
import {
  type AsteroidsPPOStudyRun,
  computeValidationAUC,
  createAsteroidsPPOStudySummary,
} from '../src/features/asteroids/asteroidsPPOStudy.js'

describe('Asteroids PPO study', () => {
  test('weights the fixed-validation curve by measured environment decisions', () => {
    const result = completedResult('ppo-lamarckian', [100, 200], 250, [10, 30])

    expect(computeValidationAUC(result)).toEqual({
      normalized: 175,
      decisions: 120,
    })
  })

  test('rejects missing PPO phase work instead of producing a silent AUC', () => {
    const result = completedResult('ppo-lamarckian', [100], 100)
    const generation = result.generations[0]
    if (generation == null)
      throw new Error('Missing Asteroids study generation')
    generation.environmentWork.adaptationDecisions = 0
    generation.environmentWork.totalDecisions =
      generation.environmentWork.preLearningDecisions +
      generation.environmentWork.fixedTopologyScoringDecisions +
      generation.environmentWork.frozenScoringDecisions

    expect(() => computeValidationAUC(result)).toThrow('missing a required')
  })

  test('keeps development evidence from making a confirmation claim', () => {
    const summary = createAsteroidsPPOStudySummary(createRuns(2), {
      phase: 'development',
      requestedRuns: 2,
      bootstrapSamples: 20,
      seed: 'project-27:development-summary',
    })

    expect(summary.recommendation).toBe('development-only')
    expect(summary.pairedEffects).toHaveLength(3)
    expect(
      summary.pairedEffects.find(({ control }) => control === 'ppo-no-update')
    ).toMatchObject({
      completedPairs: 2,
      configuredWorkMatchedPairs: 2,
      meanValidationAUCDifference: 30,
      meanHeldOutRawReturnDifference: 50,
    })
    expect(
      summary.pairedEffects.find(({ control }) => control === 'vanilla')
    ).toMatchObject({ configuredWorkMatchedPairs: 0 })
  })

  test('records a go only from a complete preregistered confirmation', () => {
    const summary = createAsteroidsPPOStudySummary(createRuns(20), {
      phase: 'confirmation',
      requestedRuns: 20,
      bootstrapSamples: 100,
      seed: 'project-27:confirmation-summary',
    })

    expect(summary.recommendation).toBe('go')
    const noUpdate = summary.pairedEffects.find(
      ({ control }) => control === 'ppo-no-update'
    )
    expect(noUpdate).toMatchObject({
      completedPairs: 20,
      configuredWorkMatchedPairs: 20,
      meanValidationAUCDifference: 30,
      validationAUCDifference95: [30, 30],
      meanHeldOutRawReturnDifference: 50,
    })
    expect(noUpdate?.medianValidationAUCRelativeDifference).toBe(0.3)
  })
})

function createRuns(count: number): AsteroidsPPOStudyRun[] {
  const runs: AsteroidsPPOStudyRun[] = []
  for (let run = 0; run < count; run++) {
    const seed = `project-27:run:${run}`
    runs.push(
      {
        run,
        seed,
        result: completedResult('vanilla', [90], 90),
      },
      {
        run,
        seed,
        result: completedResult('ppo-no-update', [100], 100),
      },
      {
        run,
        seed,
        result: completedResult('ppo-baldwinian', [110], 110),
      },
      {
        run,
        seed,
        result: completedResult('ppo-lamarckian', [130], 150),
      }
    )
  }
  return runs
}

function completedResult(
  mode: AsteroidsMode,
  validationReturns: readonly number[],
  heldOutRawReturn: number,
  generationWork: readonly number[] = validationReturns.map(() => 10)
): AsteroidsOracleCompletedResult {
  const learned = mode !== 'vanilla'
  return {
    algorithm: 'NEAT',
    mode,
    status: 'completed',
    populationSize: 8,
    trainingEpisodes: 4,
    validationEpisodes: 4,
    testEpisodes: 4,
    maxEpisodeSteps: 4_096,
    ...(learned
      ? {
          ppoLearningBudget: {
            updatesEnabled: mode !== 'ppo-no-update',
          },
        }
      : {}),
    selectionRawReturn: mode === 'ppo-lamarckian' ? 120 : 100,
    ...(learned ? { selectionPreLearningRawReturn: 100 } : {}),
    inheritedTestRawReturn: heldOutRawReturn,
    generations: validationReturns.map((validationRawReturn, generation) => {
      const work = generationWork[generation] ?? 0
      return {
        generation,
        environmentWork: {
          preLearningDecisions: learned ? work : 0,
          adaptationDecisions: learned ? work : 0,
          fixedTopologyScoringDecisions: 0,
          frozenScoringDecisions: work,
          totalDecisions: learned ? work * 3 : work,
        },
        validationRawReturn,
      }
    }),
    validationSelection: {
      generation: validationReturns.length - 1,
      rawReturn: validationReturns.at(-1) ?? 0,
      fitness: 0,
      candidates: validationReturns.map((validationRawReturn, generation) => ({
        generation,
        trainingRawReturn: 0,
        validationRawReturn,
      })),
    },
  } as unknown as AsteroidsOracleCompletedResult
}
