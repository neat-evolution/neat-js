import { describe, expect, test } from 'vitest'
import {
  ASTEROIDS_COMPLETE_POLICY_ENCODING,
  ASTEROIDS_LEGACY_POLICY_ENCODING,
} from '../src/features/asteroids/AsteroidsPolicyObservation.js'
import type { AsteroidsOracleCompletedResult } from '../src/features/asteroids/asteroidsOracle.js'
import {
  type AsteroidsPolicyStudyRun,
  createAsteroidsPolicyStudySummary,
} from '../src/features/asteroids/asteroidsPolicyStudy.js'

describe('Asteroids policy representation study', () => {
  test('pairs complete and legacy views under identical configured work', () => {
    const runs: AsteroidsPolicyStudyRun[] = [
      run(ASTEROIDS_LEGACY_POLICY_ENCODING, 100, 120, 5, 10),
      run(ASTEROIDS_COMPLETE_POLICY_ENCODING, 140, 150, 8, 10),
    ]

    const summary = createAsteroidsPolicyStudySummary(runs)
    expect(summary).toEqual({
      version: 1,
      control: ASTEROIDS_LEGACY_POLICY_ENCODING,
      treatment: ASTEROIDS_COMPLETE_POLICY_ENCODING,
      effects: [
        {
          algorithm: 'NEAT',
          mode: 'ppo-lamarckian',
          completedPairs: 1,
          configuredWorkMatchedPairs: 1,
          meanValidationRawReturnDifference: 40,
          meanHeldOutRawReturnDifference: 30,
          meanHitRateDifference: summary.effects[0]?.meanHitRateDifference,
        },
      ],
      interpretation: 'descriptive-only',
    })
    expect(summary.effects[0]?.meanHitRateDifference).toBeCloseTo(0.3)
  })
})

function run(
  inputEncoding: AsteroidsOracleCompletedResult['inputEncoding'],
  validationRawReturn: number,
  inheritedTestRawReturn: number,
  attributedTargetHits: number,
  playerProjectilesFired: number
): AsteroidsPolicyStudyRun {
  return {
    run: 0,
    seed: 'project-34:paired',
    result: {
      algorithm: 'NEAT',
      mode: 'ppo-lamarckian',
      status: 'completed',
      inputEncoding,
      populationSize: 8,
      initialMutations: 50,
      trainingEpisodes: 4,
      validationEpisodes: 4,
      testEpisodes: 4,
      maxEpisodeSteps: 4_096,
      generations: [{ generation: 0 }],
      ppoLearningBudget: { updatesEnabled: true },
      validationSelection: { rawReturn: validationRawReturn },
      inheritedTestRawReturn,
      selectionAttribution: {
        playerProjectilesFired,
        attributedTargetHits,
        wastedPlayerProjectiles: 0,
        unattributedPositiveReward: 0,
        unresolvedPlayerProjectiles: 0,
      },
    } as unknown as AsteroidsOracleCompletedResult,
  }
}
