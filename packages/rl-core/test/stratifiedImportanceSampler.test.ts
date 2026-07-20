import { describe, expect, test } from 'vitest'
import {
  createStratifiedImportanceProposal,
  createStratifiedImportanceSchedule,
} from '../src/features/step-agent/ppo/StratifiedImportanceSampler.js'
import type { PPOImportanceSamplingConfig } from '../src/features/step-agent/ppo/types.js'

const config: PPOImportanceSamplingConfig = {
  kind: 'stratified-with-replacement',
  strata: [
    { key: 'quiet', targetMass: 0.5 },
    { key: 'salient', targetMass: 0.5 },
  ],
  fallbackStratum: 'salient',
}

describe('stratified importance sampler', () => {
  test('exposes exact proposal, inclusion probability, and inverse weights', () => {
    const proposal = createStratifiedImportanceProposal(
      ['quiet', 'quiet', 'quiet', 'salient'],
      config
    )

    expect(Array.from(proposal.probabilities)).toEqual([
      1 / 6,
      1 / 6,
      1 / 6,
      1 / 2,
    ])
    expect(Array.from(proposal.weights)).toEqual([1.5, 1.5, 1.5, 0.5])

    const values = [1, 2, 3, 10]
    const expectedWeightedGradient = values.reduce(
      (sum, value, index) =>
        sum +
        value *
          (proposal.probabilities[index] as number) *
          (proposal.weights[index] as number),
      0
    )
    expect(expectedWeightedGradient).toBeCloseTo(4)
  })

  test('retains quiet coverage and reports realized ESS deterministically', () => {
    const draws = [0.1, 0.8, 0, 0, 0.7, 0, 0.9]
    let drawIndex = 0
    const schedule = createStratifiedImportanceSchedule(
      ['quiet', 'quiet', 'quiet', 'salient'],
      config,
      2,
      () => draws[drawIndex++] ?? 0
    )

    expect(Array.from(schedule.indices)).toEqual([3, 2, 0, 3])
    expect(Array.from(schedule.weights)).toEqual([0.5, 1.5, 1.5, 0.5])
    expect(schedule.metrics).toMatchObject({
      epoch: 2,
      population: 4,
      draws: 4,
      uniqueSelected: 3,
      effectiveSampleSize: 3.2,
      meanImportanceWeight: 1,
      maximumImportanceWeight: 1.5,
      strata: [
        {
          key: 'quiet',
          population: 3,
          selectedDraws: 2,
          uniqueSelected: 2,
          drawProbabilityPerMember: 1 / 6,
        },
        {
          key: 'salient',
          population: 1,
          selectedDraws: 2,
          uniqueSelected: 1,
          drawProbabilityPerMember: 0.5,
          inclusionProbabilityPerMember: 1,
        },
      ],
    })
    expect(
      schedule.metrics.strata[0]?.inclusionProbabilityPerMember
    ).toBeCloseTo(1 - (2 / 3) ** 2)
  })

  test('renormalizes target mass over strata present in the rollout', () => {
    const proposal = createStratifiedImportanceProposal(
      ['quiet', 'quiet'],
      config
    )
    expect(Array.from(proposal.probabilities)).toEqual([0.5, 0.5])
    expect(Array.from(proposal.weights)).toEqual([1, 1])
  })
})
