import {
  Activation,
  type ComponentParameterOwnerId,
  createCompositeGenomeUpdate,
  type GenomeUpdate,
  genomeUpdateIdentity,
  type OwnedGradient,
  type OwnedParameterValue,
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

import {
  ASTEROIDS_COMPONENT_OPTIMIZATION_VERSION,
  type AsteroidsActorCriticExecutor,
  type AsteroidsComponentOptimizationMetrics,
} from './AsteroidsActorDiagnostics.js'
import { ASTEROIDS_ACTION_COUNT } from './AsteroidsEnvironment.js'

export const ASTEROIDS_SEPARATED_CRITIC_HIDDEN_SIZE = 64
export const ASTEROIDS_SEPARATED_CRITIC_ARCHITECTURE =
  'asteroids-critic/v1:inputs-64-64-1'

interface ExecutorPair {
  actor: TrainableExecutor
  critic: TrainableExecutor
}

export interface CompositeActorCriticOptions {
  algorithmId: string
  schemaSignature: string
  revision: number
  actorKey: string
  criticKey: string
}

interface MutableComponentOptimizationMetrics {
  initialParameters: Map<string, number>
  appliedUpdates: number
  zeroAppliedUpdates: number
  appliedParameterUpdates: number
  appliedUpdateL2Sum: number
  maximumAppliedUpdateL2: number
}

/** Worker executor entrypoint paired with SeparatedActorESHyperNEATAlgorithm. */
export function createExecutor(
  actorPhenotype: Phenotype
): AsteroidsActorCriticExecutor {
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
  pair: ExecutorPair,
  composite?: CompositeActorCriticOptions
): AsteroidsActorCriticExecutor {
  const actorOutputCount = ASTEROIDS_ACTION_COUNT
  const actorOptimization = createComponentOptimizationMetrics(pair.actor)
  const criticOptimization = createComponentOptimizationMetrics(pair.critic)
  const actorKeys = ownedKeys(pair.actor, composite?.actorKey)
  const criticKeys = ownedKeys(pair.critic, composite?.criticKey)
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
      if (actorKeys.has(key))
        actor.push(unwrapGradient(gradient, composite?.actorKey))
      else if (criticKeys.has(key))
        critic.push(unwrapGradient(gradient, composite?.criticKey))
      else throw new Error(`Unknown actor-critic owned gradient ${key}`)
    }
    pair.actor.applyOwnedGradients(actor, learningRate)
    recordAppliedUpdate(actorOptimization, actor, learningRate)
    pair.critic.applyOwnedGradients(critic, learningRate)
    recordAppliedUpdate(criticOptimization, critic, learningRate)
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

  const getGenomeUpdate = (): GenomeUpdate => {
    if (composite == null) {
      const update = pair.actor.getGenomeUpdate?.()
      if (update == null) {
        throw new Error('Actor does not expose an inheritable genome update')
      }
      return update
    }
    return createCompositeUpdate(pair, composite)
  }
  const executor: AsteroidsActorCriticExecutor = {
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
      ...namespaceParameters(
        pair.actor.getOwnedParameters(),
        composite?.actorKey
      ),
      ...namespaceParameters(
        pair.critic.getOwnedParameters(),
        composite?.criticKey
      ),
    ],
    getOwnedGradients: () => [
      ...namespaceGradients(
        pair.actor.getOwnedGradients(),
        composite?.actorKey
      ),
      ...namespaceGradients(
        pair.critic.getOwnedGradients(),
        composite?.criticKey
      ),
    ],
    applyOwnedGradients,
    getGenomeUpdate,
    hasParameterChanges: () =>
      composite == null
        ? (pair.actor.hasParameterChanges?.() ?? true)
        : (pair.actor.hasParameterChanges?.() ?? true) ||
          (pair.critic.hasParameterChanges?.() ?? true),
    createSnapshot,
    createRedevelopedCandidate() {
      const actor = pair.actor.createRedevelopedCandidate()
      if (composite != null) {
        const critic = pair.critic.createRedevelopedCandidate()
        const update = createCompositeGenomeUpdate({
          algorithm: composite.algorithmId,
          sourceRevision: composite.revision,
          schemaSignature: composite.schemaSignature,
          components: [
            { key: composite.actorKey, update: actor.update },
            { key: composite.criticKey, update: critic.update },
          ],
        })
        return {
          id: genomeUpdateIdentity(update),
          update,
          executor: createCombinedStaticExecutor(
            actor.executor,
            critic.executor
          ),
        }
      }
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
    getActorCriticOptimizationMetrics: () => ({
      version: ASTEROIDS_COMPONENT_OPTIMIZATION_VERSION,
      actor: snapshotComponentOptimizationMetrics(
        actorOptimization,
        pair.actor
      ),
      critic: snapshotComponentOptimizationMetrics(
        criticOptimization,
        pair.critic
      ),
    }),
  }
  return executor
}

function createComponentOptimizationMetrics(
  executor: TrainableExecutor
): MutableComponentOptimizationMetrics {
  return {
    initialParameters: new Map(
      executor
        .getOwnedParameters()
        .map(({ ownerId, parameterId, value }) => [
          ownedParameterKey(ownerId, parameterId),
          value,
        ])
    ),
    appliedUpdates: 0,
    zeroAppliedUpdates: 0,
    appliedParameterUpdates: 0,
    appliedUpdateL2Sum: 0,
    maximumAppliedUpdateL2: 0,
  }
}

function recordAppliedUpdate(
  metrics: MutableComponentOptimizationMetrics,
  gradients: readonly OwnedGradient[],
  scale: number
): void {
  metrics.appliedUpdates++
  let squaredNorm = 0
  let updatedParameters = 0
  for (const gradient of gradients) {
    const applied = gradient.value * scale
    if (applied === 0) continue
    updatedParameters++
    squaredNorm += applied * applied
  }
  if (updatedParameters === 0) metrics.zeroAppliedUpdates++
  metrics.appliedParameterUpdates += updatedParameters
  const norm = Math.sqrt(squaredNorm)
  metrics.appliedUpdateL2Sum += norm
  metrics.maximumAppliedUpdateL2 = Math.max(
    metrics.maximumAppliedUpdateL2,
    norm
  )
}

function snapshotComponentOptimizationMetrics(
  metrics: MutableComponentOptimizationMetrics,
  executor: TrainableExecutor
): AsteroidsComponentOptimizationMetrics {
  let changedParameterCount = 0
  let squaredDisplacement = 0
  let maximumParameterDisplacement = 0
  const parameters = executor.getOwnedParameters()
  for (const parameter of parameters) {
    const key = ownedParameterKey(parameter.ownerId, parameter.parameterId)
    const initial = metrics.initialParameters.get(key)
    if (initial == null) continue
    const displacement = parameter.value - initial
    if (displacement !== 0) changedParameterCount++
    squaredDisplacement += displacement * displacement
    maximumParameterDisplacement = Math.max(
      maximumParameterDisplacement,
      Math.abs(displacement)
    )
  }
  return {
    parameterCount: parameters.length,
    changedParameterCount,
    parameterDisplacementL2: Math.sqrt(squaredDisplacement),
    maximumParameterDisplacement,
    appliedUpdates: metrics.appliedUpdates,
    zeroAppliedUpdates: metrics.zeroAppliedUpdates,
    appliedParameterUpdates: metrics.appliedParameterUpdates,
    meanAppliedUpdateL2:
      metrics.appliedUpdates === 0
        ? 0
        : metrics.appliedUpdateL2Sum / metrics.appliedUpdates,
    maximumAppliedUpdateL2: metrics.maximumAppliedUpdateL2,
  }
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

function ownedKeys(
  executor: TrainableExecutor,
  componentKey?: string
): Set<string> {
  return new Set(
    namespaceParameters(executor.getOwnedParameters(), componentKey).map(
      ({ ownerId, parameterId }) => ownedParameterKey(ownerId, parameterId)
    )
  )
}

function namespaceParameters(
  parameters: readonly OwnedParameterValue[],
  componentKey?: string
): OwnedParameterValue[] {
  if (componentKey == null) return [...parameters]
  return parameters.map((parameter) => ({
    ...parameter,
    ownerId: {
      kind: 'composite-component',
      componentKey,
      ownerId: parameter.ownerId as ComponentParameterOwnerId,
    },
  }))
}

function namespaceGradients(
  gradients: readonly OwnedGradient[],
  componentKey?: string
): OwnedGradient[] {
  if (componentKey == null) return [...gradients]
  return gradients.map((gradient) => ({
    ...gradient,
    ownerId: {
      kind: 'composite-component',
      componentKey,
      ownerId: gradient.ownerId as ComponentParameterOwnerId,
    },
  }))
}

function unwrapGradient(
  gradient: OwnedGradient,
  componentKey?: string
): OwnedGradient {
  if (componentKey == null) return gradient
  if (
    gradient.ownerId.kind !== 'composite-component' ||
    gradient.ownerId.componentKey !== componentKey
  ) {
    throw new Error(`Expected gradient for composite component ${componentKey}`)
  }
  return { ...gradient, ownerId: gradient.ownerId.ownerId }
}

function createCompositeUpdate(
  pair: ExecutorPair,
  composite: CompositeActorCriticOptions
): GenomeUpdate {
  const actor = pair.actor.getGenomeUpdate?.()
  const critic = pair.critic.getGenomeUpdate?.()
  if (actor == null || critic == null) {
    throw new Error('Composite actor and critic must expose genome updates')
  }
  return createCompositeGenomeUpdate({
    algorithm: composite.algorithmId,
    sourceRevision: composite.revision,
    schemaSignature: composite.schemaSignature,
    components: [
      { key: composite.actorKey, update: actor },
      { key: composite.criticKey, update: critic },
    ],
  })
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
