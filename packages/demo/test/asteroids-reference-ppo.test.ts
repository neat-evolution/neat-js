import { PhenotypeActionType } from '@neat-evolution/core'
import { createPPOStepAgent } from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import {
  ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT,
  createAsteroidsPPOResearchProfile,
} from '../src/features/asteroids/AsteroidsPPOResearchProfile.js'
import {
  ASTEROIDS_REFERENCE_ARCHITECTURE_HASH,
  ASTEROIDS_REFERENCE_HIDDEN_SIZE,
  createAsteroidsReferenceActorCritic,
} from '../src/features/asteroids/AsteroidsReferenceActorCritic.js'
import { createAsteroidsStandalonePPOSession } from '../src/features/asteroids/AsteroidsStandalonePPO.js'

describe('Asteroids standalone PPO reference', () => {
  test('resolves every conventional single-stream setting explicitly', () => {
    const profile = createAsteroidsPPOResearchProfile({ totalDecisions: 256 })

    expect(profile).toMatchObject({
      version: 1,
      name: 'verified-semantic-ppo-v1',
      inputCount: 97,
      actionCount: 14,
      frameSkip: 4,
      stickyActionProbability: 0.25,
      maxResetNoops: 30,
      totalDecisions: 256,
      maximumRollouts: 2,
      maximumOptimizerUpdates: 8,
      scheduleClock: 'accepted-optimizer-update',
      rollout: {
        streams: 1,
        decisionsPerStream: ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT,
        batchTransitions: ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT,
      },
      ppo: {
        optimizer: {
          kind: 'adam',
          epsilon: 1e-5,
          clipGlobalNorm: 0.5,
          learningRate: {
            kind: 'linear',
            initialValue: 0.00025,
            finalValue: 0,
            totalSteps: 8,
          },
        },
        targetKL: 0.015,
        clipRange: 0.1,
        valueClipRange: 0.1,
        minibatchSize: 128,
        epochs: 4,
      },
    })
    expect(() =>
      createAsteroidsPPOResearchProfile({ totalDecisions: 129 })
    ).toThrow('divisible')
  })

  test('builds a deterministic orthogonally initialized 256x256 model', () => {
    const first = createAsteroidsReferenceActorCritic('reference-model')
    const second = createAsteroidsReferenceActorCritic('reference-model')

    expect(first.architectureHash).toBe(ASTEROIDS_REFERENCE_ARCHITECTURE_HASH)
    expect(first.parameterCount).toBe(94_735)
    expect(first.executor.getParameterActions()).toEqual(
      second.executor.getParameterActions()
    )
    const output = first.executor.forward(new Float64Array(first.inputCount))
    expect(Array.from(output.slice(0, first.actionCount))).toEqual(
      new Array<number>(first.actionCount).fill(1 / first.actionCount)
    )
    expect(output[first.actionCount]).toBe(0)

    const hidden = ASTEROIDS_REFERENCE_HIDDEN_SIZE
    const firstHidden = first.inputCount
    const secondHidden = firstHidden + hidden
    const outputStart = secondHidden + hidden
    assertOrthogonalColumns(
      extractMatrix(
        first.phenotype.actions,
        0,
        first.inputCount,
        firstHidden,
        hidden
      ),
      hidden,
      first.inputCount,
      2
    )
    assertOrthogonalRows(
      extractMatrix(
        first.phenotype.actions,
        firstHidden,
        hidden,
        secondHidden,
        hidden
      ),
      hidden,
      hidden,
      2
    )
    assertOrthogonalRows(
      extractMatrix(
        first.phenotype.actions,
        secondHidden,
        hidden,
        outputStart,
        14
      ),
      14,
      hidden,
      0.0001
    )
    assertOrthogonalRows(
      extractMatrix(
        first.phenotype.actions,
        secondHidden,
        hidden,
        outputStart + 14,
        1
      ),
      1,
      hidden,
      1
    )
    for (const action of first.phenotype.actions) {
      if (action[0] === PhenotypeActionType.Activation)
        expect(action[2]).toBe(0)
    }
  })

  test('improves a controlled contextual policy across five seeds', () => {
    const results = Array.from({ length: 5 }, (_, seedIndex) => {
      const model = createAsteroidsReferenceActorCritic(
        `reference-learning:${seedIndex}`
      )
      const profile = createAsteroidsPPOResearchProfile({ totalDecisions: 128 })
      const before = contextualAccuracy(model.executor)
      const beforeActions = model.executor.getParameterActions()
      const agent = createPPOStepAgent(
        model.executor,
        profile.ppo,
        createRNG(`reference-learning:${seedIndex}:policy`).gen
      )
      for (let episode = 0; episode < 128; episode++) {
        const cue = episode % 2 === 0 ? -1 : 1
        const expected = cue < 0 ? 0 : 1
        const observation = contextualObservation(cue)
        agent.startEpisode({ episodeIndex: episode })
        const action = agent.act(observation)
        agent.completeStep({
          reward: chosenAction(action) === expected ? 1 : 0,
          nextState: observation,
          terminated: true,
          truncated: false,
        })
        agent.endEpisode({
          fitness: 0,
          episodeReturn: 0,
          totalSteps: 1,
          terminated: true,
        })
      }
      agent.finalize()
      const afterActions = model.executor.getParameterActions()
      const outputStart = 97 + 2 * ASTEROIDS_REFERENCE_HIDDEN_SIZE
      return {
        improvement: contextualAccuracy(model.executor) - before,
        actorChanged: outputLinksChanged(
          beforeActions,
          afterActions,
          outputStart,
          outputStart + 14
        ),
        criticChanged: outputLinksChanged(
          beforeActions,
          afterActions,
          outputStart + 14,
          outputStart + 15
        ),
      }
    })

    expect(results.every(({ improvement }) => improvement >= 0)).toBe(true)
    expect(
      results.reduce((sum, { improvement }) => sum + improvement, 0) / 5
    ).toBeGreaterThan(0)
    expect(results.every(({ actorChanged }) => actorChanged)).toBe(true)
    expect(results.every(({ criticChanged }) => criticChanged)).toBe(true)
  }, 20_000)

  test('restores an ALE learner exactly at the supported fresh-episode rollout boundary', async () => {
    const profile = createAsteroidsPPOResearchProfile({ totalDecisions: 256 })
    const options = {
      profile,
      modelSeed: 'reference-checkpoint:model',
      trainingSeed: 'reference-checkpoint:training',
    }
    const uninterrupted = createAsteroidsStandalonePPOSession(options)
    await uninterrupted.train(128)
    const midpoint = uninterrupted.checkpoint()
    await uninterrupted.train(128)
    const expected = uninterrupted.checkpoint()

    const resumed = createAsteroidsStandalonePPOSession({
      ...options,
      checkpoint: structuredClone(midpoint),
    })
    await resumed.train(128)
    const actual = resumed.checkpoint()

    expect(actual.parameterSnapshot).toEqual(expected.parameterSnapshot)
    expect(actual.learner).toEqual(expected.learner)
    expect(actual.decisions).toBe(256)
    expect(actual.diagnostics.actionCounts).toEqual(
      expected.diagnostics.actionCounts
    )
    expect(actual.diagnostics.optimizerUpdates).toBe(
      expected.diagnostics.optimizerUpdates
    )
  }, 20_000)
})

function extractMatrix(
  actions: ReturnType<
    typeof createAsteroidsReferenceActorCritic
  >['phenotype']['actions'],
  fromStart: number,
  columns: number,
  toStart: number,
  rows: number
): Float64Array {
  const matrix = new Float64Array(rows * columns)
  for (const action of actions) {
    if (
      action[0] !== PhenotypeActionType.Link ||
      action[1] < fromStart ||
      action[1] >= fromStart + columns ||
      action[2] < toStart ||
      action[2] >= toStart + rows
    ) {
      continue
    }
    const row = action[2] - toStart
    const column = action[1] - fromStart
    matrix[row * columns + column] = action[3]
  }
  return matrix
}

function assertOrthogonalRows(
  matrix: Float64Array,
  rows: number,
  columns: number,
  squaredGain: number
): void {
  for (let left = 0; left < rows; left++) {
    for (let right = 0; right < rows; right++) {
      let dot = 0
      for (let column = 0; column < columns; column++) {
        dot +=
          (matrix[left * columns + column] as number) *
          (matrix[right * columns + column] as number)
      }
      expect(dot).toBeCloseTo(left === right ? squaredGain : 0, 8)
    }
  }
}

function assertOrthogonalColumns(
  matrix: Float64Array,
  rows: number,
  columns: number,
  squaredGain: number
): void {
  for (let left = 0; left < columns; left++) {
    for (let right = 0; right < columns; right++) {
      let dot = 0
      for (let row = 0; row < rows; row++) {
        dot +=
          (matrix[row * columns + left] as number) *
          (matrix[row * columns + right] as number)
      }
      expect(dot).toBeCloseTo(left === right ? squaredGain : 0, 8)
    }
  }
}

function outputLinksChanged(
  before: ReturnType<
    typeof createAsteroidsReferenceActorCritic
  >['phenotype']['actions'],
  after: ReturnType<
    typeof createAsteroidsReferenceActorCritic
  >['phenotype']['actions'],
  outputStart: number,
  outputEnd: number
): boolean {
  for (let index = 0; index < before.length; index++) {
    const beforeAction = before[index]
    const afterAction = after[index]
    if (
      beforeAction?.[0] === PhenotypeActionType.Link &&
      beforeAction[2] >= outputStart &&
      beforeAction[2] < outputEnd &&
      afterAction?.[0] === PhenotypeActionType.Link &&
      beforeAction[3] !== afterAction[3]
    ) {
      return true
    }
  }
  return false
}

function contextualObservation(cue: number): Float64Array {
  const observation = new Float64Array(97)
  observation[0] = cue
  observation[96] = 1
  return observation
}

function chosenAction(action: Float64Array): number {
  for (let index = 0; index < action.length; index++) {
    if (action[index] === 1) return index
  }
  throw new Error('Reference policy did not select an action')
}

function contextualAccuracy(
  executor: ReturnType<typeof createAsteroidsReferenceActorCritic>['executor']
): number {
  let correct = 0
  for (const cue of [-1, 1]) {
    const expected = cue < 0 ? 0 : 1
    const output = executor.forward(contextualObservation(cue))
    let selected = 0
    for (let index = 1; index < 14; index++) {
      if ((output[index] as number) > (output[selected] as number)) {
        selected = index
      }
    }
    if (selected === expected) correct++
  }
  return correct / 2
}
