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
  scoreCandidate(executor: StaticExecutor): {
    score: number
    result: TResult
  }
}

export interface FinalizedLearningEvaluation<TResult> {
  candidate: RedevelopedExecutorCandidate
  onlineAdaptationScore: number
  redevelopedFinalScore: number
  result: TResult
}

/**
 * Close one fixed-topology adaptation epoch, redevelop exactly one frozen
 * candidate, score it without exposing the learner, and bind both phase scores
 * to that candidate.
 */
export function finalizeLearningEvaluation<TResult>(
  options: FinalizeLearningEvaluationOptions<TResult>
): FinalizedLearningEvaluation<TResult> {
  if (!Number.isFinite(options.onlineAdaptationScore)) {
    throw new Error('Online adaptation score must be finite')
  }

  options.finalizeAdaptation()
  const candidate =
    options.context?.createRedevelopedCandidate?.(options.executor) ??
    options.executor.createRedevelopedCandidate()
  const scored = options.scoreCandidate(candidate.executor)
  if (!Number.isFinite(scored.score)) {
    throw new Error('Redeveloped final score must be finite')
  }

  options.context?.recordLearningPhaseScores?.(options.executor, {
    onlineAdaptationScore: options.onlineAdaptationScore,
    redevelopedFinalScore: scored.score,
  })

  return {
    candidate,
    onlineAdaptationScore: options.onlineAdaptationScore,
    redevelopedFinalScore: scored.score,
    result: scored.result,
  }
}
