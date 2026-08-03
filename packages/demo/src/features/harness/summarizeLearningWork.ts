import type { AnyGenome, EvaluationTelemetryRecord } from '@neat-evolution/core'

export interface LearningComponentOptimizationSummary {
  parameterCount: number
  changedParameterCount: number
  parameterDisplacementL2: number
  maximumParameterDisplacement: number
  appliedUpdates: number
  zeroAppliedUpdates: number
  appliedParameterUpdates: number
  meanAppliedUpdateL2: number
  maximumAppliedUpdateL2: number
}

export interface ActorCriticOptimizationSummary {
  version: 1
  actor: LearningComponentOptimizationSummary
  critic: LearningComponentOptimizationSummary
}

export interface LearningWorkSummary {
  learnerUpdates: number
  learnerSamples: number
  updatedParameters: number
  learnerElapsedMs: number
  fusedBatch: boolean
  retainedUpdateDetails: number
  ppoUpdatesEnabled?: boolean
  ppoFirstOptimizerUpdateStep: number
  ppoLastOptimizerUpdateStep: number
  ppoMeanTotalLoss: number
  ppoMeanPolicyLoss: number
  ppoMeanValueLoss: number
  ppoMeanEntropy: number
  ppoMeanApproximateKL: number
  ppoMeanClipFraction: number
  ppoMeanExplainedVariance: number
  ppoTargetKLEarlyStops: number
  ppoImportanceSamplingEpochs?: number
  ppoImportanceMeanESS?: number
  ppoImportanceMinimumESS?: number
  ppoImportanceMeanUniqueSelected?: number
  ppoImportanceMaximumWeight?: number
  ppoImportanceMeanWeight?: number
  ppoImportanceStrata?: Array<{
    key: string
    population: number
    selectedDraws: number
    uniqueSelected: number
  }>
  numericRefreshes: number
  initialMaterializations: number
  fullRedevelopments: number
  zeroGradientUpdates: number
  zeroDisplacementUpdates: number
  redevelopmentTimeMs: number
  numericRefreshTimeMs: number
  generatorVersion: number
  materializedVersion: number
  numericRefreshCacheHits: number
  expressionFlips: number
  addedNodes: number
  removedNodes: number
  addedLinks: number
  removedLinks: number
  fixedLinks: number
  redevelopedLinks: number
  fixedLinkQueries: number
  fixedNodeQueries: number
  fixedOwners: number
  activeOwners: number
  fixedOwnedParameters: number
  redevelopedOwners: number
  redevelopedOwnedParameters: number
  addedOwners: number
  removedOwners: number
  addedOwnedParameters: number
  removedOwnedParameters: number
  onlineAdaptationScore?: number
  learnedFixedTopologyScore?: number
  redevelopedFinalScore?: number
  redevelopmentPolicyKLSamples: number
  redevelopmentPolicyKLMean: number
  redevelopmentPolicyKLMaximum: number
  fixedTopologyHash?: string
  redevelopedTopologyHash?: string
  fixedQueryMapHash?: string
  redevelopedQueryMapHash?: string
  actorCriticOptimization?: ActorCriticOptimizationSummary
}

interface EvaluationTelemetryReader {
  getTelemetry(
    genome: AnyGenome
  ): readonly EvaluationTelemetryRecord[] | undefined
}

/** Summarize the actual champion-local work recorded by evaluation telemetry. */
export function summarizeLearningWork(
  evaluator: unknown,
  genome: AnyGenome
): LearningWorkSummary {
  const summary: LearningWorkSummary = {
    learnerUpdates: 0,
    learnerSamples: 0,
    updatedParameters: 0,
    learnerElapsedMs: 0,
    fusedBatch: false,
    retainedUpdateDetails: 0,
    ppoFirstOptimizerUpdateStep: 0,
    ppoLastOptimizerUpdateStep: 0,
    ppoMeanTotalLoss: 0,
    ppoMeanPolicyLoss: 0,
    ppoMeanValueLoss: 0,
    ppoMeanEntropy: 0,
    ppoMeanApproximateKL: 0,
    ppoMeanClipFraction: 0,
    ppoMeanExplainedVariance: 0,
    ppoTargetKLEarlyStops: 0,
    ppoImportanceSamplingEpochs: 0,
    ppoImportanceMeanESS: 0,
    ppoImportanceMinimumESS: 0,
    ppoImportanceMeanUniqueSelected: 0,
    ppoImportanceMaximumWeight: 0,
    ppoImportanceMeanWeight: 0,
    numericRefreshes: 0,
    initialMaterializations: 0,
    fullRedevelopments: 0,
    zeroGradientUpdates: 0,
    zeroDisplacementUpdates: 0,
    redevelopmentTimeMs: 0,
    numericRefreshTimeMs: 0,
    generatorVersion: 0,
    materializedVersion: 0,
    numericRefreshCacheHits: 0,
    expressionFlips: 0,
    addedNodes: 0,
    removedNodes: 0,
    addedLinks: 0,
    removedLinks: 0,
    fixedLinks: 0,
    redevelopedLinks: 0,
    fixedLinkQueries: 0,
    fixedNodeQueries: 0,
    fixedOwners: 0,
    activeOwners: 0,
    fixedOwnedParameters: 0,
    redevelopedOwners: 0,
    redevelopedOwnedParameters: 0,
    addedOwners: 0,
    removedOwners: 0,
    addedOwnedParameters: 0,
    removedOwnedParameters: 0,
    redevelopmentPolicyKLSamples: 0,
    redevelopmentPolicyKLMean: 0,
    redevelopmentPolicyKLMaximum: 0,
  }
  if (!isEvaluationTelemetryReader(evaluator)) return summary

  for (const record of evaluator.getTelemetry(genome) ?? []) {
    const ppoSummary = record.values['ppo-learner-summary']
    const hasPPOSummary = isRecord(ppoSummary)
    if (hasPPOSummary) {
      summary.learnerUpdates += finiteField(ppoSummary, 'updates')
      summary.learnerSamples += finiteField(ppoSummary, 'samples')
      summary.updatedParameters += finiteField(
        ppoSummary,
        'updatedParameterCount'
      )
      summary.learnerElapsedMs += finiteField(ppoSummary, 'elapsedMs')
      summary.retainedUpdateDetails += finiteField(
        ppoSummary,
        'retainedUpdateDetails'
      )
      summary.ppoUpdatesEnabled = ppoSummary.updatesEnabled === true
      summary.ppoFirstOptimizerUpdateStep = finiteField(
        ppoSummary,
        'firstOptimizerUpdateStep'
      )
      summary.ppoLastOptimizerUpdateStep = finiteField(
        ppoSummary,
        'lastOptimizerUpdateStep'
      )
      summary.ppoMeanTotalLoss = finiteField(ppoSummary, 'meanTotalLoss')
      summary.ppoMeanPolicyLoss = finiteField(ppoSummary, 'meanPolicyLoss')
      summary.ppoMeanValueLoss = finiteField(ppoSummary, 'meanValueLoss')
      summary.ppoMeanEntropy = finiteField(ppoSummary, 'meanEntropy')
      summary.ppoMeanApproximateKL = finiteField(
        ppoSummary,
        'meanApproximateKL'
      )
      summary.ppoMeanClipFraction = finiteField(ppoSummary, 'meanClipFraction')
      summary.ppoMeanExplainedVariance = finiteField(
        ppoSummary,
        'meanExplainedVariance'
      )
      summary.ppoTargetKLEarlyStops += finiteField(
        ppoSummary,
        'targetKLEarlyStopCount'
      )
      const importance = ppoSummary.importanceSampling
      if (isRecord(importance)) {
        summary.ppoImportanceSamplingEpochs =
          (summary.ppoImportanceSamplingEpochs ?? 0) +
          finiteField(importance, 'epochs')
        summary.ppoImportanceMeanESS = finiteField(
          importance,
          'meanEffectiveSampleSize'
        )
        summary.ppoImportanceMinimumESS = finiteField(
          importance,
          'minimumEffectiveSampleSize'
        )
        summary.ppoImportanceMeanUniqueSelected = finiteField(
          importance,
          'meanUniqueSelected'
        )
        summary.ppoImportanceMaximumWeight = finiteField(
          importance,
          'maximumImportanceWeight'
        )
        summary.ppoImportanceMeanWeight = finiteField(
          importance,
          'meanImportanceWeight'
        )
        if (Array.isArray(importance.strata)) {
          summary.ppoImportanceStrata = importance.strata.flatMap((value) => {
            if (!isRecord(value) || typeof value.key !== 'string') return []
            return [
              {
                key: value.key,
                population: finiteField(value, 'population'),
                selectedDraws: finiteField(value, 'selectedDraws'),
                uniqueSelected: finiteField(value, 'uniqueSelected'),
              },
            ]
          })
        }
      }
    }

    const learnerSummary = record.values['backprop-learner-summary']
    const hasLearnerSummary = isRecord(learnerSummary)
    if (hasLearnerSummary) {
      summary.learnerUpdates += finiteField(learnerSummary, 'updates')
      summary.learnerSamples += finiteField(learnerSummary, 'samples')
      summary.updatedParameters += finiteField(
        learnerSummary,
        'updatedParameterCount'
      )
      summary.learnerElapsedMs += finiteField(learnerSummary, 'elapsedMs')
      summary.retainedUpdateDetails += finiteField(
        learnerSummary,
        'retainedUpdateDetails'
      )
      summary.fusedBatch ||= learnerSummary.fusedBatch === true
    }

    const updates = record.values['learner-updates']
    if (!hasLearnerSummary && !hasPPOSummary && Array.isArray(updates)) {
      for (const update of updates) {
        if (!isRecord(update)) continue
        summary.learnerUpdates++
        summary.learnerSamples += finiteField(update, 'samples')
        const optimizer = update.optimizer
        if (isRecord(optimizer)) {
          summary.updatedParameters += finiteField(
            optimizer,
            'updatedParameterCount'
          )
        }
      }
    }

    const development = record.values['development-epoch']
    if (isRecord(development)) {
      summary.numericRefreshes += finiteField(
        development,
        'numericRefreshCount'
      )
      summary.initialMaterializations += finiteField(
        development,
        'initialMaterializationCount'
      )
      summary.fullRedevelopments += finiteField(
        development,
        'fullRedevelopmentCount'
      )
      summary.zeroGradientUpdates += finiteField(
        development,
        'zeroGradientUpdateCount'
      )
      summary.zeroDisplacementUpdates += finiteField(
        development,
        'zeroDisplacementUpdateCount'
      )
      summary.redevelopmentTimeMs += finiteField(
        development,
        'fullRedevelopmentTimeMs'
      )
      summary.numericRefreshTimeMs += finiteField(
        development,
        'numericRefreshTimeMs'
      )
      summary.generatorVersion = finiteField(development, 'generatorVersion')
      summary.materializedVersion = finiteField(
        development,
        'materializedVersion'
      )
      summary.numericRefreshCacheHits += finiteField(
        development,
        'numericRefreshCacheHitCount'
      )
      summary.expressionFlips += finiteField(development, 'expressionFlipCount')
      summary.addedNodes += finiteField(development, 'addedNodeCount')
      summary.removedNodes += finiteField(development, 'removedNodeCount')
      summary.addedLinks += finiteField(development, 'addedLinkCount')
      summary.removedLinks += finiteField(development, 'removedLinkCount')
      summary.fixedLinks = finiteField(development, 'fixedLinkCount')
      summary.redevelopedLinks = finiteField(
        development,
        'redevelopedLinkCount'
      )
      summary.fixedLinkQueries = finiteField(development, 'fixedLinkQueryCount')
      summary.fixedNodeQueries = finiteField(development, 'fixedNodeQueryCount')
      summary.fixedOwners = finiteField(development, 'fixedOwnerCount')
      summary.activeOwners = finiteField(development, 'activeOwnerCount')
      summary.fixedOwnedParameters = finiteField(
        development,
        'fixedOwnedParameterCount'
      )
      summary.redevelopedOwners = finiteField(
        development,
        'redevelopedOwnerCount'
      )
      summary.redevelopedOwnedParameters = finiteField(
        development,
        'redevelopedOwnedParameterCount'
      )
      summary.addedOwners += finiteField(development, 'addedOwnerCount')
      summary.removedOwners += finiteField(development, 'removedOwnerCount')
      summary.addedOwnedParameters += finiteField(
        development,
        'addedOwnedParameterCount'
      )
      summary.removedOwnedParameters += finiteField(
        development,
        'removedOwnedParameterCount'
      )
      copyStringField(summary, development, 'fixedTopologyHash')
      copyStringField(summary, development, 'redevelopedTopologyHash')
      copyStringField(summary, development, 'fixedQueryMapHash')
      copyStringField(summary, development, 'redevelopedQueryMapHash')
    }

    const phases = record.values['learning-phases']
    if (isRecord(phases)) {
      const online = phases.onlineAdaptationScore
      const fixed = phases.learnedFixedTopologyScore
      const final = phases.redevelopedFinalScore
      if (typeof online === 'number' && Number.isFinite(online)) {
        summary.onlineAdaptationScore = online
      }
      if (typeof fixed === 'number' && Number.isFinite(fixed)) {
        summary.learnedFixedTopologyScore = fixed
      }
      if (typeof final === 'number' && Number.isFinite(final)) {
        summary.redevelopedFinalScore = final
      }
    }

    const policyKL = record.values['redevelopment-policy-kl']
    if (isRecord(policyKL)) {
      summary.redevelopmentPolicyKLSamples = finiteField(policyKL, 'samples')
      summary.redevelopmentPolicyKLMean = finiteField(policyKL, 'mean')
      summary.redevelopmentPolicyKLMaximum = finiteField(policyKL, 'maximum')
    }

    const componentOptimization =
      record.values['asteroids.actorCriticOptimization']
    if (isRecord(componentOptimization)) {
      const actor = readComponentOptimization(componentOptimization.actor)
      const critic = readComponentOptimization(componentOptimization.critic)
      if (actor != null && critic != null) {
        summary.actorCriticOptimization = {
          version: 1,
          actor,
          critic,
        }
      }
    }
  }
  return summary
}

function readComponentOptimization(
  value: unknown
): LearningComponentOptimizationSummary | undefined {
  if (!isRecord(value)) return undefined
  return {
    parameterCount: finiteField(value, 'parameterCount'),
    changedParameterCount: finiteField(value, 'changedParameterCount'),
    parameterDisplacementL2: finiteField(value, 'parameterDisplacementL2'),
    maximumParameterDisplacement: finiteField(
      value,
      'maximumParameterDisplacement'
    ),
    appliedUpdates: finiteField(value, 'appliedUpdates'),
    zeroAppliedUpdates: finiteField(value, 'zeroAppliedUpdates'),
    appliedParameterUpdates: finiteField(value, 'appliedParameterUpdates'),
    meanAppliedUpdateL2: finiteField(value, 'meanAppliedUpdateL2'),
    maximumAppliedUpdateL2: finiteField(value, 'maximumAppliedUpdateL2'),
  }
}

function copyStringField(
  target: LearningWorkSummary,
  source: Record<string, unknown>,
  key:
    | 'fixedTopologyHash'
    | 'redevelopedTopologyHash'
    | 'fixedQueryMapHash'
    | 'redevelopedQueryMapHash'
): void {
  const value = source[key]
  if (typeof value === 'string') target[key] = value
}

function isEvaluationTelemetryReader(
  value: unknown
): value is EvaluationTelemetryReader {
  return (
    isRecord(value) &&
    'getTelemetry' in value &&
    typeof value.getTelemetry === 'function'
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function finiteField(record: Record<string, unknown>, key: string): number {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}
