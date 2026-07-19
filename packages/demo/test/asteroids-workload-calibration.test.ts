import { describe, expect, test } from 'vitest'
import { createAsteroidsWorkloadCalibration } from '../src/features/asteroids/AsteroidsWorkloadCalibration.js'

describe('Asteroids workload calibration', () => {
  test('compares nested shared game packs against the largest pack', () => {
    const calibration = createAsteroidsWorkloadCalibration(
      [
        { episodeReturns: [10, 10, 10, 10, 10, 10, 10, 10] },
        { episodeReturns: [8, 8, 8, 8, 8, 8, 8, 8] },
        { episodeReturns: [1, 1, 1, 1, 20, 20, 20, 20] },
      ],
      [4, 8]
    )

    expect(calibration?.referenceEpisodes).toBe(8)
    expect(calibration?.points).toHaveLength(2)
    expect(calibration?.points[0]).toMatchObject({
      episodes: 4,
      championAgreement: false,
      topOverlap: 0,
    })
    expect(calibration?.points[1]).toMatchObject({
      episodes: 8,
      championAgreement: true,
      spearmanRankCorrelation: 1,
      topOverlap: 1,
    })
  })

  test('requires at least two candidates and one requested shared pack', () => {
    expect(
      createAsteroidsWorkloadCalibration([{ episodeReturns: [1, 2, 3, 4] }])
    ).toBeUndefined()
    expect(
      createAsteroidsWorkloadCalibration(
        [{ episodeReturns: [1, 2] }, { episodeReturns: [2, 1] }],
        [4]
      )
    ).toBeUndefined()
  })
})
