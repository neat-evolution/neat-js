import type {
  RedevelopedExecutorCandidate,
  StaticExecutor,
  TrainableExecutor,
} from '@neat-evolution/executor'
import type { PartialEvaluationContext } from './EnvironmentRuntimeOptions.js'

export interface FinalizeLearningEvaluationOptions<TResult> {
  executor: TrainableExecutor
  context?: PartialEvaluationContext | undefined
  onlineAdaptationScore: number
  finalizeAdaptation(): void
  scoreFixedCandidate?(executor: StaticExecutor): {
    score: number
    result: TResult
  }
  shouldScoreFixedCandidate?(candidate: RedevelopedExecutorCandidate): boolean
  scoreCandidate(executor: StaticExecutor): {
    score: number
    result: TResult
  }
}

export interface FinalizedLearningEvaluation<TResult> {
  candidate: RedevelopedExecutorCandidate
  fixedTopologyExecutor: StaticExecutor
  onlineAdaptationScore: number
  learnedFixedTopologyScore?: number
  fixedTopologyResult?: TResult
  redevelopedFinalScore: number
  result: TResult
}

/**
 * Close one fixed-topology adaptation epoch, optionally score its learned
 * numeric policy, redevelop exactly one frozen candidate, score it without
 * exposing the learner, and bind the phase scores to that candidate.
 */
export function finalizeLearningEvaluation<TResult>(
  options: FinalizeLearningEvaluationOptions<TResult>
): FinalizedLearningEvaluation<TResult> {
  if (!Number.isFinite(options.onlineAdaptationScore)) {
    throw new Error('Online adaptation score must be finite')
  }

  options.finalizeAdaptation()
  const fixedTopologyExecutor = options.executor.createSnapshot()
  const candidate =
    options.context?.createRedevelopedCandidate?.(options.executor) ??
    options.executor.createRedevelopedCandidate()
  const scoreFixed =
    options.scoreFixedCandidate != null &&
    (options.shouldScoreFixedCandidate?.(candidate) ?? true)
  const fixed = scoreFixed
    ? options.scoreFixedCandidate?.(fixedTopologyExecutor)
    : undefined
  if (fixed != null && !Number.isFinite(fixed.score)) {
    throw new Error('Learned fixed-topology score must be finite')
  }
  const scored = options.scoreCandidate(candidate.executor)
  if (!Number.isFinite(scored.score)) {
    throw new Error('Redeveloped final score must be finite')
  }

  options.context?.recordLearningPhaseScores?.(options.executor, {
    onlineAdaptationScore: options.onlineAdaptationScore,
    ...(fixed == null ? {} : { learnedFixedTopologyScore: fixed.score }),
    redevelopedFinalScore: scored.score,
  })

  return {
    candidate,
    fixedTopologyExecutor,
    onlineAdaptationScore: options.onlineAdaptationScore,
    ...(fixed == null
      ? {}
      : {
          learnedFixedTopologyScore: fixed.score,
          fixedTopologyResult: fixed.result,
        }),
    redevelopedFinalScore: scored.score,
    result: scored.result,
  }
}
