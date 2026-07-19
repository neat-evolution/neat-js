export type NumericVector = ArrayLike<number>

export interface ValueAndGradient {
  value: number
  gradient: Float64Array
}

export interface ProbabilityLossOptions {
  epsilon?: number
}

export interface CategoricalLossOptions extends ProbabilityLossOptions {
  requireNormalizedTargets?: boolean
}
