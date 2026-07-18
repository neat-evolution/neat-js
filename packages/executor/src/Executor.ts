export type Inputs = number[] | Float64Array
export type BatchInputs = Inputs[]
export type Outputs = number[] | Float64Array
export type BatchOutputs = Outputs[]

export interface StaticExecutor {
  forward(input: Inputs): Outputs
  /**
   * Write a forward result into caller-owned storage when supported.
   * The buffer must have room for every network output.
   */
  forwardInto?(input: Inputs, output: Float64Array): Float64Array
  forwardBatch(batch: BatchInputs): BatchOutputs
}

export type Executor = StaticExecutor

import type { TrainableExecutor } from './features/backprop/TrainableExecutor.js'

export function isTrainableExecutor(
  executor: unknown
): executor is TrainableExecutor {
  return (
    typeof executor === 'object' &&
    executor !== null &&
    'backward' in executor &&
    'getParameterActions' in executor &&
    'getOwnedParameters' in executor &&
    'getWeightGradients' in executor &&
    'getOwnedGradients' in executor &&
    'applyOwnedGradients' in executor &&
    'accumulateBackward' in executor &&
    'applyGradients' in executor &&
    'createRedevelopedCandidate' in executor &&
    'getDevelopmentMetrics' in executor
  )
}
