import {
  isTrainableExecutor,
  type StaticExecutor,
  type TrainableExecutor,
} from '@neat-evolution/executor'

export const ASTEROIDS_ACTOR_REPRESENTATION_HEALTH_VERSION = 1 as const
const POLICY_RESPONSE_EPSILON = 1e-12

export type AsteroidsActorHealthReason =
  | 'no-probes'
  | 'missing-actor-outputs'
  | 'non-finite-policy'
  | 'invalid-probability-mass'
  | 'disconnected-actor'
  | 'constant-probe-policy'

export interface AsteroidsActorRepresentationHealth {
  version: typeof ASTEROIDS_ACTOR_REPRESENTATION_HEALTH_VERSION
  probeCount: number
  actorOutputCount: number
  trainableParameterCount: number
  expressedLinkCount: number
  finite: boolean
  normalized: boolean
  connected: boolean
  responsive: boolean
  viable: boolean
  reasonCodes: AsteroidsActorHealthReason[]
  meanEntropy: number
  distinctGreedyActions: number
  maximumProbabilitySpan: number
}

export const ASTEROIDS_COMPONENT_OPTIMIZATION_VERSION = 1 as const

export interface AsteroidsComponentOptimizationMetrics {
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

export interface AsteroidsActorCriticOptimizationMetrics {
  version: typeof ASTEROIDS_COMPONENT_OPTIMIZATION_VERSION
  actor: AsteroidsComponentOptimizationMetrics
  critic: AsteroidsComponentOptimizationMetrics
}

export interface AsteroidsActorCriticExecutor extends TrainableExecutor {
  getActorCriticOptimizationMetrics(): AsteroidsActorCriticOptimizationMetrics
}

export function hasAsteroidsActorCriticOptimizationMetrics(
  value: unknown
): value is AsteroidsActorCriticExecutor {
  return (
    typeof value === 'object' &&
    value !== null &&
    'getActorCriticOptimizationMetrics' in value &&
    typeof value.getActorCriticOptimizationMetrics === 'function'
  )
}

/**
 * Diagnose the unadapted actor on observations collected by its pre-score.
 * This reports a gate result but never changes evaluation or drops a candidate.
 */
export function assessAsteroidsActorRepresentation(
  executor: StaticExecutor,
  probes: readonly Float64Array[],
  expectedActorOutputCount: number
): AsteroidsActorRepresentationHealth {
  if (
    !Number.isSafeInteger(expectedActorOutputCount) ||
    expectedActorOutputCount <= 0
  ) {
    throw new Error('Actor diagnostics require a positive output count')
  }
  const trainable = isTrainableExecutor(executor) ? executor : undefined
  const development = trainable?.getDevelopmentMetrics()
  const trainableParameterCount = trainable?.getOwnedParameters().length ?? 0
  const expressedLinkCount = development?.fixedLinkCount ?? 0
  const minimum = new Float64Array(expectedActorOutputCount)
  minimum.fill(Number.POSITIVE_INFINITY)
  const maximum = new Float64Array(expectedActorOutputCount)
  maximum.fill(Number.NEGATIVE_INFINITY)
  const greedyActions = new Set<number>()
  let actorOutputCount = 0
  let entropy = 0
  let finite = true
  let normalized = true

  for (const probe of probes) {
    const output = executor.forward(probe)
    try {
      actorOutputCount = Math.max(
        actorOutputCount,
        Math.min(output.length, expectedActorOutputCount)
      )
      if (output.length < expectedActorOutputCount) {
        normalized = false
        continue
      }
      let probabilityMass = 0
      let bestAction = 0
      let bestProbability = Number.NEGATIVE_INFINITY
      for (let action = 0; action < expectedActorOutputCount; action++) {
        const probability = output[action]
        if (probability == null || !Number.isFinite(probability)) {
          finite = false
          normalized = false
          continue
        }
        if (probability < 0 || probability > 1) {
          normalized = false
          continue
        }
        probabilityMass += probability
        if (probability > 0) entropy -= probability * Math.log(probability)
        minimum[action] = Math.min(minimum[action] as number, probability)
        maximum[action] = Math.max(maximum[action] as number, probability)
        if (probability > bestProbability) {
          bestProbability = probability
          bestAction = action
        }
      }
      if (Math.abs(probabilityMass - 1) > 1e-9) normalized = false
      greedyActions.add(bestAction)
    } finally {
      releaseOutput(output)
    }
  }

  let maximumProbabilitySpan = 0
  for (let action = 0; action < expectedActorOutputCount; action++) {
    const low = minimum[action] as number
    const high = maximum[action] as number
    if (Number.isFinite(low) && Number.isFinite(high)) {
      maximumProbabilitySpan = Math.max(maximumProbabilitySpan, high - low)
    }
  }
  const connected = expressedLinkCount > 0
  const responsive = maximumProbabilitySpan > POLICY_RESPONSE_EPSILON
  const reasonCodes: AsteroidsActorHealthReason[] = []
  if (probes.length === 0) reasonCodes.push('no-probes')
  if (actorOutputCount < expectedActorOutputCount) {
    reasonCodes.push('missing-actor-outputs')
  }
  if (!finite) reasonCodes.push('non-finite-policy')
  if (!normalized) reasonCodes.push('invalid-probability-mass')
  if (!connected) reasonCodes.push('disconnected-actor')
  if (!responsive) reasonCodes.push('constant-probe-policy')

  return {
    version: ASTEROIDS_ACTOR_REPRESENTATION_HEALTH_VERSION,
    probeCount: probes.length,
    actorOutputCount,
    trainableParameterCount,
    expressedLinkCount,
    finite,
    normalized,
    connected,
    responsive,
    viable: reasonCodes.length === 0,
    reasonCodes,
    meanEntropy: probes.length === 0 ? 0 : entropy / probes.length,
    distinctGreedyActions: greedyActions.size,
    maximumProbabilitySpan,
  }
}

function releaseOutput(output: number[] | Float64Array): void {
  const releasable = output as (number[] | Float64Array) & {
    release?: () => void
  }
  releasable.release?.()
}
