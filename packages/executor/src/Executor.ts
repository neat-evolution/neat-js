import type { PackedPhenotype } from './PackedPhenotype.ts'

export type Inputs = number[] | Float64Array
export type BatchInputs = Inputs[]
export type Outputs = number[] | Float64Array
export type BatchOutputs = Outputs[]

export interface StaticExecutor {
  readonly packedPhenotype?: PackedPhenotype
  forward(input: Inputs): Outputs
  /**
   * Write a forward result into caller-owned storage when supported.
   * The buffer must have room for every network output.
   */
  forwardInto?(input: Inputs, output: Float64Array): Float64Array
  forwardBatch(batch: BatchInputs): BatchOutputs
  forwardBatchFlat?(
    inputsFlat: Float64Array,
    count: number,
    outputsFlat?: Float64Array
  ): Float64Array
  /** Reset recurrent state to zero. No-op for feedforward-only executors. */
  reset?(): void
}

export type Executor = StaticExecutor
