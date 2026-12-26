import { describe, expect, test } from 'vite-plus/test'

import {
  addScore,
  createSkillEstimate,
  followUsualScore,
  type ScoreRecord,
  type UsualScore,
  usualMean,
} from '../src/ScoreRecord.ts'

const record = (...[first = 0, ...others]: number[]): ScoreRecord =>
  others.reduce(
    (all, score) => addScore(all, score),
    addScore(undefined, first)
  )

/** Ten scores around this number, some higher and some lower. */
const around = (mean: number): number[] =>
  [-9, 7, -5, 3, -1, 1, -3, 5, -7, 9].map((luck) => mean + 4 * luck)

describe('a score record', () => {
  test('counts the scores, their mean and how far they are from it', () => {
    expect(record(2, 4, 9)).toEqual({ count: 3, mean: 5, squares: 26 })
  })

  test('does not round when every score is the same', () => {
    const scores = Array.from({ length: 50 }, () => 0.1)
    expect(record(...scores)).toEqual({ count: 50, mean: 0.1, squares: 0 })
  })
})

describe('the usual score', () => {
  test('is that of the networks with one score', () => {
    expect(
      followUsualScore(undefined, [record(1), record(9, 9), record(3)])
    ).toEqual({ average: 2, slowAverage: 2, variance: 2 })
    expect(followUsualScore(undefined, [record(9, 9)])).toBeUndefined()
  })

  const after = (generations: number, mean: (generation: number) => number) => {
    let usual: UsualScore | undefined
    for (let i = 0; i < generations; i++) {
      usual = followUsualScore(usual, [
        record(mean(i) - 1),
        record(mean(i) + 1),
      ])
    }
    return usual == null ? Number.NaN : usualMean(usual)
  }

  test('hardly moves for one easy generation', () => {
    expect(after(51, (i) => (i === 50 ? 200 : 100))).toBeCloseTo(119)
  })

  test('does not stay behind while the networks get better', () => {
    expect(after(100, (i) => 5 * i)).toBeCloseTo(5 * 99, 0)
  })
})

describe('the estimated skill', () => {
  const lucky = around(100).map((score) => record(score))
  const usual = followUsualScore(undefined, lucky)

  test('is the score itself when there is no luck', () => {
    const records = [record(3, 3, 3), record(1), record(2), record(0.1)]
    const usual = { average: 5, slowAverage: 5, variance: 1 }
    const estimate = createSkillEstimate(records, usual)
    expect(records.map(estimate)).toEqual([3, 1, 2, 0.1])
  })

  test('puts a network that proved itself before a lucky one', () => {
    const proven = record(...around(115), ...around(115))
    const weak = record(...around(85), ...around(85))
    const estimate = createSkillEstimate([...lucky, proven, weak], usual)
    const skills = lucky.map(estimate)
    expect(estimate(proven)).toBeGreaterThan(Math.max(...skills))
    expect(estimate(proven)).toBeLessThan(115)
    expect(estimate(weak)).toBeLessThan(Math.min(...skills))
  })

  test('does not put new networks first because their games were easy', () => {
    const proven = record(...around(115), ...around(115))
    const easy = around(600).map((score) => record(score))
    const estimate = createSkillEstimate([...easy, proven], usual)
    expect(estimate(proven)).toBeGreaterThan(Math.max(...easy.map(estimate)))
  })

  test('trusts one score more when the networks really differ', () => {
    const steady = [record(100, 101, 99), record(50, 49, 51)]
    const different = [10, 60, 110, 160].map((score) => record(score))
    const estimate = createSkillEstimate(
      [...steady, ...different],
      followUsualScore(undefined, different)
    )
    expect(estimate(record(160))).toBeGreaterThan(159)
  })
})
