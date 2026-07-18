export type LossConfig =
  | { kind: 'mean-squared-error' }
  | { kind: 'categorical-cross-entropy'; epsilon?: number }

export interface TrainingData {
  inputs: ReadonlyArray<number[] | Float64Array>
  targets: ReadonlyArray<number[] | Float64Array>
  count: number
  /** Objective used for both the reported loss and its output adjoint. */
  loss: LossConfig
}
