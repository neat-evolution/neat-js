export const RUNNING_MEAN_VARIANCE_STATE_VERSION = 1 as const

export interface RunningMeanVarianceState {
  version: typeof RUNNING_MEAN_VARIANCE_STATE_VERSION
  dimension: number
  count: number
  mean: number[]
  squaredDeviation: number[]
}

export interface RunningMeanVariance {
  readonly dimension: number
  readonly count: number
  readonly mean: Float64Array
  readonly variance: Float64Array
  update(sample: Float64Array): void
  normalize(
    sample: Float64Array,
    output: Float64Array,
    clip: number,
    epsilon: number
  ): Float64Array
  toJSON(): RunningMeanVarianceState
}

export function createRunningMeanVariance(
  dimension: number
): RunningMeanVariance {
  if (!Number.isSafeInteger(dimension) || dimension <= 0) {
    throw new Error('Running moments dimension must be a positive integer')
  }
  return createFromValues(
    dimension,
    0,
    new Float64Array(dimension),
    new Float64Array(dimension)
  )
}

export function restoreRunningMeanVariance(
  state: RunningMeanVarianceState
): RunningMeanVariance {
  if (state.version !== RUNNING_MEAN_VARIANCE_STATE_VERSION) {
    throw new Error(
      `Unsupported running moments state version ${state.version}`
    )
  }
  if (!Number.isSafeInteger(state.dimension) || state.dimension <= 0) {
    throw new Error(
      'Running moments state dimension must be a positive integer'
    )
  }
  if (!Number.isSafeInteger(state.count) || state.count < 0) {
    throw new Error('Running moments state count must be non-negative')
  }
  if (
    state.mean.length !== state.dimension ||
    state.squaredDeviation.length !== state.dimension
  ) {
    throw new Error('Running moments state arrays must match its dimension')
  }
  const mean = Float64Array.from(state.mean)
  const squaredDeviation = Float64Array.from(state.squaredDeviation)
  for (let index = 0; index < state.dimension; index++) {
    assertFinite(mean[index] as number, `Running mean ${index}`)
    const value = squaredDeviation[index] as number
    if (!Number.isFinite(value) || value < 0) {
      throw new Error(
        `Running squared deviation ${index} must be finite and non-negative`
      )
    }
  }
  return createFromValues(state.dimension, state.count, mean, squaredDeviation)
}

function createFromValues(
  dimension: number,
  initialCount: number,
  initialMean: Float64Array,
  initialSquaredDeviation: Float64Array
): RunningMeanVariance {
  let count = initialCount
  const mean = initialMean
  const squaredDeviation = initialSquaredDeviation
  const variance = new Float64Array(dimension)
  const updateVariance = (): void => {
    if (count === 0) {
      variance.fill(0)
      return
    }
    for (let index = 0; index < dimension; index++) {
      variance[index] = (squaredDeviation[index] as number) / count
    }
  }
  updateVariance()

  return {
    dimension,
    get count() {
      return count
    },
    mean,
    variance,
    update(sample) {
      assertDimension(sample, dimension)
      for (let index = 0; index < dimension; index++) {
        assertFinite(sample[index] as number, `Running moments sample ${index}`)
      }
      if (count >= Number.MAX_SAFE_INTEGER) {
        throw new Error('Running moments count exceeds the safe integer range')
      }
      const nextCount = count + 1
      const nextMean = new Float64Array(dimension)
      const nextSquaredDeviation = new Float64Array(dimension)
      for (let index = 0; index < dimension; index++) {
        const value = sample[index] as number
        const delta = value - (mean[index] as number)
        const updatedMean = (mean[index] as number) + delta / nextCount
        const nextDelta = value - updatedMean
        const updatedSquaredDeviation =
          (squaredDeviation[index] as number) + delta * nextDelta
        assertFinite(updatedMean, `Running mean ${index}`)
        if (
          !Number.isFinite(updatedSquaredDeviation) ||
          updatedSquaredDeviation < 0
        ) {
          throw new Error(
            `Running squared deviation ${index} must be finite and non-negative`
          )
        }
        nextMean[index] = updatedMean
        nextSquaredDeviation[index] = updatedSquaredDeviation
      }
      mean.set(nextMean)
      squaredDeviation.set(nextSquaredDeviation)
      count = nextCount
      updateVariance()
    },
    normalize(sample, output, clip, epsilon) {
      assertDimension(sample, dimension)
      assertDimension(output, dimension)
      if (!Number.isFinite(clip) || clip <= 0) {
        throw new Error('Normalization clip must be finite and positive')
      }
      if (!Number.isFinite(epsilon) || epsilon <= 0) {
        throw new Error('Normalization epsilon must be finite and positive')
      }
      for (let index = 0; index < dimension; index++) {
        const value = sample[index] as number
        assertFinite(value, `Normalization sample ${index}`)
        const normalized =
          (value - (mean[index] as number)) /
          Math.sqrt((variance[index] as number) + epsilon)
        assertFinite(normalized, `Normalized sample ${index}`)
        output[index] = Math.min(Math.max(normalized, -clip), clip)
      }
      return output
    },
    toJSON() {
      return {
        version: RUNNING_MEAN_VARIANCE_STATE_VERSION,
        dimension,
        count,
        mean: Array.from(mean),
        squaredDeviation: Array.from(squaredDeviation),
      }
    },
  }
}

function assertDimension(values: Float64Array, dimension: number): void {
  if (values.length !== dimension) {
    throw new Error(
      `Running moments expected dimension ${dimension}, received ${values.length}`
    )
  }
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new Error(`${label} must be finite`)
}
