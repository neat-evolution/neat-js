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
