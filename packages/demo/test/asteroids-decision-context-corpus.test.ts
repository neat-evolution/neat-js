import type { PPORolloutAnalysisSample } from '@neat-evolution/rl-core'
import { describe, expect, test } from 'vitest'
import type { AsteroidsDecisionContext } from '../src/features/asteroids/AsteroidsDecisionContext.js'
import {
  type AsteroidsDecisionContextCorpus,
  AsteroidsDecisionContextCorpusBuilder,
} from '../src/features/asteroids/AsteroidsDecisionContextCorpus.js'
import type { AsteroidsStepInfo } from '../src/features/asteroids/AsteroidsEnvironment.js'
import type { AsteroidsEvent } from '../src/features/asteroids/AsteroidsWorldModel.js'

describe('AsteroidsDecisionContextCorpusBuilder', () => {
  test('preserves all samples and attributes delayed outcomes to firing decisions', () => {
    const builder = new AsteroidsDecisionContextCorpusBuilder({
      maxRecords: 2,
      source: { seed: 'corpus-test' },
    })
    builder.observe({
      version: 1,
      samples: [
        sample(0, info(0, [firedEvent()])),
        sample(1, info(1, [hitEvent()])),
      ],
    })

    const corpus = builder.build()
    expect(corpus.records).toHaveLength(2)
    expect(corpus.records[0]?.delayedOutcomes).toEqual([
      { type: 'hit', projectileId: 7, latencyDecisions: 1 },
    ])
    expect(corpus.summary.delayedOutcomeCounts.hit).toBe(1)
    expect(corpus.summary.categories.navigation.count).toBe(2)
    expect(corpus.summary.transitionCounts['navigation->navigation']).toBe(1)
    expect(corpus.summary.violations).toEqual([])
  })

  test('maps missing metadata to unknown and builds deterministically', () => {
    const build = (): AsteroidsDecisionContextCorpus => {
      const builder = new AsteroidsDecisionContextCorpusBuilder({
        maxRecords: 1,
      })
      builder.observe({ version: 1, samples: [sample(0, undefined)] })
      return builder.build()
    }

    expect(build()).toEqual(build())
    expect(build().records[0]?.context).toMatchObject({
      category: 'unknown',
      reasonCodes: ['observation-invalid'],
    })
    expect(build().summary.unknownRecords).toBe(1)
  })
})

function sample(
  trajectoryStep: number,
  stepInfo: AsteroidsStepInfo | undefined
): PPORolloutAnalysisSample {
  return {
    trajectoryIndex: 0,
    trajectoryStep,
    info: stepInfo,
    action: new Float64Array([1, 0]),
    actionProbabilities: new Float64Array([0.6, 0.4]),
    reward: trajectoryStep,
    terminated: false,
    truncated: false,
    rawAdvantage: trajectoryStep + 0.5,
    normalizedAdvantage: trajectoryStep === 0 ? -1 : 1,
    returnTarget: trajectoryStep + 1,
    oldValue: 0.5,
    nextValue: 0.75,
    policyEntropy: 0.67,
  }
}

function info(
  decisionIndex: number,
  events: AsteroidsEvent[]
): AsteroidsStepInfo {
  return {
    rawReward: decisionIndex,
    lives: 3,
    events,
    attribution: {
      firedProjectileIds: [],
      hitProjectileIds: [],
      wastedProjectileIds: [],
      unresolvedProjectileIds: [],
      originatingDecisionIndices: [],
      unattributedPositiveReward: 0,
    },
    decisionContext: context(decisionIndex),
    decisionTrace: {
      streamIndex: 0,
      episodeIndex: 0,
      decisionIndex,
      selectedActionIndex: 0,
      selectedAction: 1,
      appliedAction: 1,
    },
  }
}

function context(decisionIndex: number): AsteroidsDecisionContext {
  return {
    version: 1,
    decisionIndex,
    category: 'navigation',
    novelty: 0.25,
    quietRunLength: 0,
    signals: {
      targetInShotCone: false,
      targetReachableBeforeProjectileExpiry: false,
      projectileSlotsOccupied: 0,
      shipCollisionRisk: 'none',
      newObjectOrPhase: false,
      observationDelta: 0.05,
    },
    reasonCodes: ['meaningful-relative-motion'],
  }
}

function firedEvent(): AsteroidsEvent {
  return {
    type: 'player_projectile_fired',
    projectileId: 7,
    slot: 0,
    firedDecisionIndex: 0,
    emulatorFrame: 10,
    evidence: 'ram',
    confidence: 1,
  }
}

function hitEvent(): AsteroidsEvent {
  return {
    type: 'target_hit',
    projectileId: 7,
    projectileSlot: 0,
    firedDecisionIndex: 0,
    targetId: 9,
    targetSlot: 0,
    targetType: 'asteroid',
    targetSize: 'large',
    reward: 20,
    latencyFrames: 4,
    emulatorFrame: 14,
    evidence: 'ram',
    confidence: 1,
  }
}
