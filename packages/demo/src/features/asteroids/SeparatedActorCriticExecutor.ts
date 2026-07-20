import {
  Activation,
  type GenomeUpdate,
  type OwnedGradient,
  ownedParameterKey,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import {
  createTrainableExecutor,
  type DevelopmentEpochMetrics,
  type SoftmaxTrainingOutput,
  type StaticExecutor,
  type TrainableExecutor,
} from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'

import { ASTEROIDS_ACTION_COUNT } from './AsteroidsEnvironment.js'

export const ASTEROIDS_SEPARATED_CRITIC_HIDDEN_SIZE = 64
export const ASTEROIDS_SEPARATED_CRITIC_ARCHITECTURE =
  'asteroids-critic/v1:inputs-64-64-1'

interface ExecutorPair {
  actor: TrainableExecutor
  critic: TrainableExecutor
}

/** Worker executor entrypoint paired with SeparatedActorESHyperNEATAlgorithm. */
export function createExecutor(actorPhenotype: Phenotype): TrainableExecutor {
  if (actorPhenotype.outputs.length !== ASTEROIDS_ACTION_COUNT) {
    throw new Error(
      `Separated Asteroids actor must expose ${ASTEROIDS_ACTION_COUNT} outputs, received ${actorPhenotype.outputs.length}`
    )
  }
  const actor = createTrainableExecutor(actorPhenotype)
  const critic = createTrainableExecutor(
    createSeparatedCriticPhenotype(actorPhenotype.inputs.length)
  )
  return createSeparatedActorCriticExecutor({ actor, critic })
}

/** A deterministic, fixed-topology critic that is never part of the genome. */
export function createSeparatedCriticPhenotype(inputCount: number): Phenotype {
  if (!Number.isSafeInteger(inputCount) || inputCount <= 0) {
    throw new Error('Separated critic input count must be positive')
  }
  const hiddenSize = ASTEROIDS_SEPARATED_CRITIC_HIDDEN_SIZE
  const firstHiddenStart = inputCount
  const secondHiddenStart = firstHiddenStart + hiddenSize
  const outputNode = secondHiddenStart + hiddenSize
  const actions: PhenotypeAction[] = []
  const rng = createRNG('asteroids:project-41:separate-critic')
  appendDenseLayer(
    actions,
    0,
    inputCount,
    firstHiddenStart,
    hiddenSize,
    Activation.Tanh,
    Math.sqrt(2 / inputCount),
    rng.genGaussian.bind(rng)
  )
  appendDenseLayer(
    actions,
    firstHiddenStart,
    hiddenSize,
    secondHiddenStart,
    hiddenSize,
    Activation.Tanh,
    Math.sqrt(2 / hiddenSize),
    rng.genGaussian.bind(rng)
  )
  appendDenseLayer(
    actions,
    secondHiddenStart,
    hiddenSize,
    outputNode,
    1,
    Activation.Linear,
    1 / Math.sqrt(hiddenSize),
    rng.genGaussian.bind(rng)
  )
  return {
    length: outputNode + 1,
    inputs: Array.from({ length: inputCount }, (_, index) => index),
    outputs: [outputNode],
    actions,
    parameterOwnership: {
      kind: 'direct',
      ownerId: {
        kind: 'ephemeral-model',
        id: ASTEROIDS_SEPARATED_CRITIC_ARCHITECTURE,
      },
    },
    outputActivationGroups: [[1, Activation.Linear]],
    trainableBiases: true,
  }
}

export function createSeparatedActorCriticExecutor(
  pair: ExecutorPair
): TrainableExecutor {
  const actorOutputCount = ASTEROIDS_ACTION_COUNT
  const actorKeys = ownedKeys(pair.actor)
  const criticKeys = ownedKeys(pair.critic)
  for (const key of actorKeys) {
    if (criticKeys.has(key)) {
      throw new Error(`Actor and critic share owned parameter ${key}`)
    }
  }
  if (
    pair.actor.forwardWithSoftmaxContext == null ||
    pair.actor.accumulateBackwardFromSoftmaxLogits == null
  ) {
    throw new Error('Separated actor requires Softmax training support')
  }
  const actorSoftmaxForward = pair.actor.forwardWithSoftmaxContext
  const actorSoftmaxBackward = pair.actor.accumulateBackwardFromSoftmaxLogits

  const forward = (inputs: number[] | Float64Array): Float64Array =>
    combineOutputs(pair.actor.forward(inputs), pair.critic.forward(inputs))

  const forwardWithSoftmaxContext = (
    inputs: number[] | Float64Array
  ): SoftmaxTrainingOutput => {
    const actor = actorSoftmaxForward(inputs)
    const critic = pair.critic.forward(inputs)
    const output = combineOutputs(actor.output, critic)
    const logProbabilities = new Float64Array(output.length)
    logProbabilities.fill(Number.NaN)
    logProbabilities.set(actor.logProbabilities, 0)
    return { output, logProbabilities }
  }

  const accumulateBackward = (errors: Float64Array): void => {
    const split = splitErrors(errors, actorOutputCount)
    pair.actor.accumulateBackward(split.actor)
    pair.critic.accumulateBackward(split.critic)
  }

  const accumulateBackwardFromSoftmaxLogits = (errors: Float64Array): void => {
    const split = splitErrors(errors, actorOutputCount)
    actorSoftmaxBackward(split.actor)
    pair.critic.accumulateBackward(split.critic)
  }

  const applyOwnedGradients = (
    gradients: readonly OwnedGradient[],
    learningRate: number
  ): void => {
    const actor: OwnedGradient[] = []
    const critic: OwnedGradient[] = []
    for (const gradient of gradients) {
      const key = ownedParameterKey(gradient.ownerId, gradient.parameterId)
      if (actorKeys.has(key)) actor.push(gradient)
      else if (criticKeys.has(key)) critic.push(gradient)
      else throw new Error(`Unknown actor-critic owned gradient ${key}`)
    }
    pair.actor.applyOwnedGradients(actor, learningRate)
    pair.critic.applyOwnedGradients(critic, learningRate)
  }

  const backward = (errors: Float64Array, learningRate: number): void => {
    pair.actor.zeroGradients()
    pair.critic.zeroGradients()
    accumulateBackward(errors)
    pair.actor.applyGradients(learningRate)
    pair.critic.applyGradients(learningRate)
  }

  const createSnapshot = (): StaticExecutor =>
    createCombinedStaticExecutor(
      pair.actor.createSnapshot(),
      pair.critic.createSnapshot()
    )

  const getGenomeUpdate = pair.actor.getGenomeUpdate
  const executor: TrainableExecutor = {
    forward,
    forwardWithSoftmaxContext,
    forwardBatch: (batch) => batch.map((inputs) => forward(inputs)),
    backward,
    accumulateBackward,
    accumulateBackwardFromSoftmaxLogits,
    applyGradients(learningRate) {
      pair.actor.applyGradients(learningRate)
      pair.critic.applyGradients(learningRate)
    },
    zeroGradients() {
      pair.actor.zeroGradients()
      pair.critic.zeroGradients()
    },
    getParameterActions: () => [
      ...pair.actor.getParameterActions(),
      ...pair.critic.getParameterActions(),
    ],
    getWeightGradients: () =>
      combineOutputs(
        pair.actor.getWeightGradients(),
        pair.critic.getWeightGradients()
      ),
    getOwnedParameters: () => [
      ...pair.actor.getOwnedParameters(),
      ...pair.critic.getOwnedParameters(),
    ],
    getOwnedGradients: () => [
      ...pair.actor.getOwnedGradients(),
      ...pair.critic.getOwnedGradients(),
    ],
    applyOwnedGradients,
    ...(getGenomeUpdate == null
      ? {}
      : { getGenomeUpdate: (): GenomeUpdate => getGenomeUpdate() }),
    // Only actor changes are inheritable and should schedule genome writeback.
    hasParameterChanges: () => pair.actor.hasParameterChanges?.() ?? true,
    createSnapshot,
    createRedevelopedCandidate() {
      const actor = pair.actor.createRedevelopedCandidate()
      return {
        id: actor.id,
        update: actor.update,
        executor: createCombinedStaticExecutor(
          actor.executor,
          pair.critic.createSnapshot()
        ),
      }
    },
    // Development telemetry intentionally describes the evolvable actor.
    getDevelopmentMetrics: (): DevelopmentEpochMetrics =>
      pair.actor.getDevelopmentMetrics(),
  }
  return executor
}

function appendDenseLayer(
  actions: PhenotypeAction[],
  fromStart: number,
  fromCount: number,
  toStart: number,
  toCount: number,
  activation: Activation,
  scale: number,
  gaussian: () => number
): void {
  for (let to = 0; to < toCount; to++) {
    const toNode = toStart + to
    for (let from = 0; from < fromCount; from++) {
      actions.push([
        PhenotypeActionType.Link,
        fromStart + from,
        toNode,
        gaussian() * scale,
      ])
    }
    actions.push([PhenotypeActionType.Activation, toNode, 0, activation])
  }
}

function ownedKeys(executor: TrainableExecutor): Set<string> {
  return new Set(
    executor
      .getOwnedParameters()
      .map(({ ownerId, parameterId }) =>
        ownedParameterKey(ownerId, parameterId)
      )
  )
}

function splitErrors(
  errors: Float64Array,
  actorOutputCount: number
): { actor: Float64Array; critic: Float64Array } {
  if (errors.length !== actorOutputCount + 1) {
    throw new Error(
      `Actor-critic gradient requires ${actorOutputCount + 1} outputs, received ${errors.length}`
    )
  }
  return {
    actor: errors.slice(0, actorOutputCount),
    critic: errors.slice(actorOutputCount),
  }
}

function combineOutputs(
  actor: number[] | Float64Array,
  critic: number[] | Float64Array
): Float64Array {
  const output = new Float64Array(actor.length + critic.length)
  output.set(actor, 0)
  output.set(critic, actor.length)
  return output
}

function createCombinedStaticExecutor(
  actor: StaticExecutor,
  critic: StaticExecutor
): StaticExecutor {
  const forward = (inputs: number[] | Float64Array): Float64Array =>
    combineOutputs(actor.forward(inputs), critic.forward(inputs))
  return {
    forward,
    forwardBatch: (batch) => batch.map((inputs) => forward(inputs)),
  }
}
