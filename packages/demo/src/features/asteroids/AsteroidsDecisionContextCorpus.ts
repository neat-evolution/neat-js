import type { PPORolloutAnalysis } from '@neat-evolution/rl-core'
import {
  ASTEROIDS_DECISION_CATEGORIES,
  ASTEROIDS_DECISION_CONTEXT_CONFIG,
  ASTEROIDS_DECISION_CONTEXT_VERSION,
  type AsteroidsDecisionCategory,
  type AsteroidsDecisionContext,
} from './AsteroidsDecisionContext.js'
import type { AsteroidsStepInfo } from './AsteroidsEnvironment.js'
import type { AsteroidsEvent } from './AsteroidsWorldModel.js'

export const ASTEROIDS_DECISION_CONTEXT_CORPUS_VERSION = 1 as const

export interface AsteroidsDelayedOutcome {
  type: 'hit' | 'wasted' | 'unresolved'
  projectileId: number
  latencyDecisions: number
}

export interface AsteroidsDecisionContextCorpusRecord {
  recordIndex: number
  streamIndex: number
  episodeIndex: number
  decisionIndex: number
  context: AsteroidsDecisionContext
  selectedActionIndex: number
  selectedAction: number
  appliedAction: number
  rawReward: number | null
  learningReward: number
  terminated: boolean
  truncated: boolean
  rawAdvantage: number
  normalizedAdvantage: number
  returnTarget: number
  oldValue: number
  nextValue: number
  policyEntropy: number
  eventTypes: AsteroidsEvent['type'][]
  delayedOutcomes: AsteroidsDelayedOutcome[]
}

export interface AsteroidsDecisionContextCategorySummary {
  count: number
  share: number
  meanNovelty: number
  meanRawReward: number
  meanLearningReward: number
  meanRawAdvantage: number
  meanNormalizedAdvantage: number
  meanReturnTarget: number
  meanPolicyEntropy: number
}

export interface AsteroidsDecisionContextCorpusSummary {
  records: number
  droppedRecords: number
  unknownRecords: number
  categories: Record<
    AsteroidsDecisionCategory,
    AsteroidsDecisionContextCategorySummary
  >
  reasonCounts: Record<string, number>
  eventCounts: Record<string, number>
  transitionCounts: Record<string, number>
  delayedOutcomeCounts: Record<AsteroidsDelayedOutcome['type'], number>
  quietRuns: { count: number; meanLength: number; maximumLength: number }
  violations: string[]
}

export interface AsteroidsDecisionContextCorpus {
  version: typeof ASTEROIDS_DECISION_CONTEXT_CORPUS_VERSION
  contextVersion: typeof ASTEROIDS_DECISION_CONTEXT_VERSION
  source: Readonly<Record<string, string | number | boolean>>
  classifierConfig: typeof ASTEROIDS_DECISION_CONTEXT_CONFIG
  records: AsteroidsDecisionContextCorpusRecord[]
  summary: AsteroidsDecisionContextCorpusSummary
}

/** Collects every post-GAE transition without influencing PPO or its sampler. */
export class AsteroidsDecisionContextCorpusBuilder {
  private readonly records: AsteroidsDecisionContextCorpusRecord[] = []
  private readonly firingRecords = new Map<
    string,
    AsteroidsDecisionContextCorpusRecord
  >()
  private droppedRecords = 0

  constructor(
    private readonly options: {
      maxRecords: number
      source?: Readonly<Record<string, string | number | boolean>>
    }
  ) {
    if (!Number.isSafeInteger(options.maxRecords) || options.maxRecords <= 0) {
      throw new Error('Asteroids context corpus limit must be positive')
    }
  }

  observe(analysis: PPORolloutAnalysis): void {
    if (analysis.version !== 1) {
      throw new Error('Unsupported PPO rollout analysis')
    }
    for (const sample of analysis.samples) {
      if (this.records.length >= this.options.maxRecords) {
        this.droppedRecords++
        continue
      }
      const info = readStepInfo(sample.info)
      const context =
        info?.decisionContext ?? unknownContext(sample.trajectoryStep)
      const trace = info?.decisionTrace
      const streamIndex = trace?.streamIndex ?? sample.trajectoryIndex
      const episodeIndex = trace?.episodeIndex ?? -1
      const decisionIndex = trace?.decisionIndex ?? sample.trajectoryStep
      const record: AsteroidsDecisionContextCorpusRecord = {
        recordIndex: this.records.length,
        streamIndex,
        episodeIndex,
        decisionIndex,
        context: structuredClone(context),
        selectedActionIndex:
          trace?.selectedActionIndex ?? selectedIndex(sample.action),
        selectedAction: trace?.selectedAction ?? -1,
        appliedAction: trace?.appliedAction ?? -1,
        rawReward: info?.rawReward ?? null,
        learningReward: sample.reward,
        terminated: sample.terminated,
        truncated: sample.truncated,
        rawAdvantage: sample.rawAdvantage,
        normalizedAdvantage: sample.normalizedAdvantage,
        returnTarget: sample.returnTarget,
        oldValue: sample.oldValue,
        nextValue: sample.nextValue,
        policyEntropy: sample.policyEntropy,
        eventTypes: info?.events.map(({ type }) => type) ?? [],
        delayedOutcomes: [],
      }
      this.records.push(record)
      if (info != null) this.attributeEvents(record, info.events)
    }
  }

  build(): AsteroidsDecisionContextCorpus {
    const records = structuredClone(this.records)
    return {
      version: ASTEROIDS_DECISION_CONTEXT_CORPUS_VERSION,
      contextVersion: ASTEROIDS_DECISION_CONTEXT_VERSION,
      source: structuredClone(this.options.source ?? {}),
      classifierConfig: structuredClone(ASTEROIDS_DECISION_CONTEXT_CONFIG),
      records,
      summary: summarizeCorpus(records, this.droppedRecords),
    }
  }

  private attributeEvents(
    record: AsteroidsDecisionContextCorpusRecord,
    events: readonly AsteroidsEvent[]
  ): void {
    for (const event of events) {
      if (event.type === 'player_projectile_fired') {
        this.firingRecords.set(
          firingKey(record, event.firedDecisionIndex),
          record
        )
        continue
      }
      if (
        event.type !== 'target_hit' &&
        event.type !== 'player_projectile_expired' &&
        event.type !== 'player_projectile_unresolved'
      ) {
        continue
      }
      const origin = this.firingRecords.get(
        firingKey(record, event.firedDecisionIndex)
      )
      if (origin == null) continue
      origin.delayedOutcomes.push({
        type:
          event.type === 'target_hit'
            ? 'hit'
            : event.type === 'player_projectile_unresolved' ||
                event.outcome === 'unknown'
              ? 'unresolved'
              : event.outcome,
        projectileId: event.projectileId,
        latencyDecisions: Math.max(
          0,
          record.decisionIndex - origin.decisionIndex
        ),
      })
      this.firingRecords.delete(firingKey(record, event.firedDecisionIndex))
    }
  }
}

function summarizeCorpus(
  records: readonly AsteroidsDecisionContextCorpusRecord[],
  droppedRecords: number
): AsteroidsDecisionContextCorpusSummary {
  const categories = Object.fromEntries(
    ASTEROIDS_DECISION_CATEGORIES.map((category) => [
      category,
      summarizeCategory(records, category),
    ])
  ) as Record<
    AsteroidsDecisionCategory,
    AsteroidsDecisionContextCategorySummary
  >
  const reasonCounts: Record<string, number> = {}
  const eventCounts: Record<string, number> = {}
  const transitionCounts: Record<string, number> = {}
  const delayedOutcomeCounts = { hit: 0, wasted: 0, unresolved: 0 }
  const quietRuns: number[] = []
  const previousByEpisode = new Map<
    string,
    AsteroidsDecisionContextCorpusRecord
  >()
  let activeQuietKey: string | undefined
  let activeQuietLength = 0
  const violations: string[] = []
  for (const record of records) {
    for (const reason of record.context.reasonCodes)
      increment(reasonCounts, reason)
    for (const event of record.eventTypes) increment(eventCounts, event)
    for (const outcome of record.delayedOutcomes)
      delayedOutcomeCounts[outcome.type]++
    const episodeKey = `${record.streamIndex}:${record.episodeIndex}`
    const previous = previousByEpisode.get(episodeKey)
    if (previous != null) {
      increment(
        transitionCounts,
        `${previous.context.category}->${record.context.category}`
      )
    }
    previousByEpisode.set(episodeKey, record)
    if (record.context.category === 'quiet') {
      if (activeQuietKey !== episodeKey) {
        if (activeQuietLength > 0) quietRuns.push(activeQuietLength)
        activeQuietKey = episodeKey
        activeQuietLength = 0
      }
      activeQuietLength++
      if (
        record.context.signals.newObjectOrPhase ||
        record.context.signals.shipCollisionRisk !== 'none' ||
        record.context.signals.targetInShotCone ||
        record.context.signals.projectileSlotsOccupied > 0
      ) {
        violations.push(`quiet-salience:${record.recordIndex}`)
      }
    } else if (activeQuietLength > 0) {
      quietRuns.push(activeQuietLength)
      activeQuietLength = 0
      activeQuietKey = undefined
    }
    if (record.context.decisionIndex !== record.decisionIndex) {
      violations.push(`decision-index:${record.recordIndex}`)
    }
  }
  if (activeQuietLength > 0) quietRuns.push(activeQuietLength)
  if (droppedRecords > 0) violations.push(`corpus-truncated:${droppedRecords}`)
  return {
    records: records.length,
    droppedRecords,
    unknownRecords: categories.unknown.count,
    categories,
    reasonCounts,
    eventCounts,
    transitionCounts,
    delayedOutcomeCounts,
    quietRuns: {
      count: quietRuns.length,
      meanLength: mean(quietRuns),
      maximumLength: quietRuns.length === 0 ? 0 : Math.max(...quietRuns),
    },
    violations,
  }
}

function summarizeCategory(
  records: readonly AsteroidsDecisionContextCorpusRecord[],
  category: AsteroidsDecisionCategory
): AsteroidsDecisionContextCategorySummary {
  const matching = records.filter(
    (record) => record.context.category === category
  )
  return {
    count: matching.length,
    share: records.length === 0 ? 0 : matching.length / records.length,
    meanNovelty: mean(matching.map((record) => record.context.novelty)),
    meanRawReward: mean(
      matching.flatMap((record) =>
        record.rawReward == null ? [] : [record.rawReward]
      )
    ),
    meanLearningReward: mean(matching.map((record) => record.learningReward)),
    meanRawAdvantage: mean(matching.map((record) => record.rawAdvantage)),
    meanNormalizedAdvantage: mean(
      matching.map((record) => record.normalizedAdvantage)
    ),
    meanReturnTarget: mean(matching.map((record) => record.returnTarget)),
    meanPolicyEntropy: mean(matching.map((record) => record.policyEntropy)),
  }
}

function readStepInfo(value: unknown): AsteroidsStepInfo | undefined {
  if (value == null || typeof value !== 'object') return undefined
  const info = value as Partial<AsteroidsStepInfo>
  if (
    !Number.isFinite(info.rawReward) ||
    !Array.isArray(info.events) ||
    !isDecisionContext(info.decisionContext) ||
    info.decisionTrace == null
  ) {
    return undefined
  }
  return info as AsteroidsStepInfo
}

function isDecisionContext(value: unknown): value is AsteroidsDecisionContext {
  if (value == null || typeof value !== 'object') return false
  const context = value as Partial<AsteroidsDecisionContext>
  return (
    context.version === ASTEROIDS_DECISION_CONTEXT_VERSION &&
    typeof context.decisionIndex === 'number' &&
    ASTEROIDS_DECISION_CATEGORIES.some(
      (category) => category === context.category
    ) &&
    context.signals != null &&
    Array.isArray(context.reasonCodes)
  )
}

function unknownContext(decisionIndex: number): AsteroidsDecisionContext {
  return {
    version: ASTEROIDS_DECISION_CONTEXT_VERSION,
    decisionIndex,
    category: 'unknown',
    novelty: 1,
    quietRunLength: 0,
    signals: {
      targetInShotCone: false,
      targetReachableBeforeProjectileExpiry: false,
      projectileSlotsOccupied: 0,
      shipCollisionRisk: 'none',
      newObjectOrPhase: true,
      observationDelta: 1,
    },
    reasonCodes: ['observation-invalid'],
  }
}

function firingKey(
  record: Pick<
    AsteroidsDecisionContextCorpusRecord,
    'streamIndex' | 'episodeIndex'
  >,
  decisionIndex: number
): string {
  return `${record.streamIndex}:${record.episodeIndex}:${decisionIndex}`
}

function selectedIndex(action: Float64Array): number {
  return action.findIndex((value) => value === 1)
}

function increment(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0
  let sum = 0
  let count = 0
  for (const value of values) {
    if (!Number.isFinite(value)) continue
    sum += value
    count++
  }
  return count === 0 ? 0 : sum / count
}
