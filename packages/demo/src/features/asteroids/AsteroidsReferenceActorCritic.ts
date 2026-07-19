import {
  Activation,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import {
  createTrainableExecutor,
  type TrainableExecutor,
} from '@neat-evolution/executor'
import { createRNG, type RNG } from '@neat-evolution/utils'
import {
  ASTEROIDS_ACTION_COUNT,
  ASTEROIDS_POLICY_INPUT_COUNT,
} from './AsteroidsEnvironment.js'

export const ASTEROIDS_REFERENCE_MODEL_VERSION = 1 as const
export const ASTEROIDS_REFERENCE_HIDDEN_SIZE = 256
export const ASTEROIDS_REFERENCE_ARCHITECTURE_HASH =
  'asteroids-actor-critic/v1:97-256-256-14+1'

export interface AsteroidsReferenceActorCritic {
  version: typeof ASTEROIDS_REFERENCE_MODEL_VERSION
  architectureHash: typeof ASTEROIDS_REFERENCE_ARCHITECTURE_HASH
  inputCount: number
  actionCount: number
  hiddenSizes: readonly [number, number]
  parameterCount: number
  phenotype: Phenotype
  executor: TrainableExecutor
}

/** Build the conventional fixed-topology PPO control, not an evolvable genome. */
export function createAsteroidsReferenceActorCritic(
  seed = 'asteroids:ppo-reference:model'
): AsteroidsReferenceActorCritic {
  const rng = createRNG(seed)
  const inputCount = ASTEROIDS_POLICY_INPUT_COUNT
  const hiddenSize = ASTEROIDS_REFERENCE_HIDDEN_SIZE
  const actionCount = ASTEROIDS_ACTION_COUNT
  const valueCount = 1
  const firstHiddenStart = inputCount
  const secondHiddenStart = firstHiddenStart + hiddenSize
  const outputStart = secondHiddenStart + hiddenSize
  const nodeCount = outputStart + actionCount + valueCount
  const actions: PhenotypeAction[] = []

  appendDenseLayer({
    actions,
    fromStart: 0,
    fromCount: inputCount,
    toStart: firstHiddenStart,
    toCount: hiddenSize,
    activation: Activation.Tanh,
    weights: orthogonalMatrix(hiddenSize, inputCount, Math.SQRT2, rng),
  })
  appendDenseLayer({
    actions,
    fromStart: firstHiddenStart,
    fromCount: hiddenSize,
    toStart: secondHiddenStart,
    toCount: hiddenSize,
    activation: Activation.Tanh,
    weights: orthogonalMatrix(hiddenSize, hiddenSize, Math.SQRT2, rng),
  })
  appendDenseLayer({
    actions,
    fromStart: secondHiddenStart,
    fromCount: hiddenSize,
    toStart: outputStart,
    toCount: actionCount,
    activation: Activation.Softmax,
    weights: orthogonalMatrix(actionCount, hiddenSize, 0.01, rng),
  })
  appendDenseLayer({
    actions,
    fromStart: secondHiddenStart,
    fromCount: hiddenSize,
    toStart: outputStart + actionCount,
    toCount: valueCount,
    activation: Activation.Linear,
    weights: orthogonalMatrix(valueCount, hiddenSize, 1, rng),
  })

  const phenotype: Phenotype = {
    length: nodeCount,
    inputs: Array.from({ length: inputCount }, (_, index) => index),
    outputs: Array.from(
      { length: actionCount + valueCount },
      (_, index) => outputStart + index
    ),
    actions,
    parameterOwnership: {
      kind: 'direct',
      ownerId: { kind: 'ephemeral-model', id: 'asteroids-ppo-reference' },
    },
    outputActivationGroups: [
      [actionCount, Activation.Softmax],
      [valueCount, Activation.Linear],
    ],
    trainableBiases: true,
  }
  return {
    version: ASTEROIDS_REFERENCE_MODEL_VERSION,
    architectureHash: ASTEROIDS_REFERENCE_ARCHITECTURE_HASH,
    inputCount,
    actionCount,
    hiddenSizes: [hiddenSize, hiddenSize],
    parameterCount: actions.length,
    phenotype,
    executor: createTrainableExecutor(phenotype),
  }
}

interface DenseLayerOptions {
  actions: PhenotypeAction[]
  fromStart: number
  fromCount: number
  toStart: number
  toCount: number
  activation: Activation
  weights: Float64Array
}

function appendDenseLayer(options: DenseLayerOptions): void {
  for (let to = 0; to < options.toCount; to++) {
    const toNode = options.toStart + to
    for (let from = 0; from < options.fromCount; from++) {
      options.actions.push([
        PhenotypeActionType.Link,
        options.fromStart + from,
        toNode,
        options.weights[to * options.fromCount + from] as number,
      ])
    }
    options.actions.push([
      PhenotypeActionType.Activation,
      toNode,
      0,
      options.activation,
    ])
  }
}

/** Row-major orthogonal initializer matching dense-layer fan orientation. */
function orthogonalMatrix(
  rows: number,
  columns: number,
  gain: number,
  rng: RNG
): Float64Array {
  const matrix = new Float64Array(rows * columns)
  if (rows <= columns) {
    const vectors: Float64Array[] = []
    for (let row = 0; row < rows; row++) {
      const vector = gaussianVector(columns, rng)
      orthonormalize(vector, vectors)
      vectors.push(vector)
      for (let column = 0; column < columns; column++) {
        matrix[row * columns + column] = (vector[column] as number) * gain
      }
    }
    return matrix
  }

  const vectors: Float64Array[] = []
  for (let column = 0; column < columns; column++) {
    const vector = gaussianVector(rows, rng)
    orthonormalize(vector, vectors)
    vectors.push(vector)
    for (let row = 0; row < rows; row++) {
      matrix[row * columns + column] = (vector[row] as number) * gain
    }
  }
  return matrix
}

function gaussianVector(length: number, rng: RNG): Float64Array {
  return Float64Array.from({ length }, () => rng.genGaussian())
}

function orthonormalize(
  vector: Float64Array,
  basis: readonly Float64Array[]
): void {
  for (const existing of basis) {
    let projection = 0
    for (let index = 0; index < vector.length; index++) {
      projection += (vector[index] as number) * (existing[index] as number)
    }
    for (let index = 0; index < vector.length; index++) {
      vector[index] =
        (vector[index] as number) - projection * (existing[index] as number)
    }
  }
  let norm = Math.hypot(...vector)
  if (!Number.isFinite(norm) || norm < 1e-12) {
    vector.fill(0)
    vector[basis.length % vector.length] = 1
    norm = 1
  }
  for (let index = 0; index < vector.length; index++) {
    vector[index] = (vector[index] as number) / norm
  }
}
