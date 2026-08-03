import {
  Activation,
  isCompositeGenomeUpdate,
  ownedParameterContentSignature,
  type ParameterId,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'
import { assessAsteroidsActorRepresentation } from '../src/features/asteroids/AsteroidsActorDiagnostics.js'
import { ASTEROIDS_ACTION_COUNT } from '../src/features/asteroids/AsteroidsEnvironment.js'
import {
  ASTEROIDS_SEPARATED_CRITIC_ARCHITECTURE,
  createSeparatedActorCriticExecutor,
  createSeparatedCriticPhenotype,
} from '../src/features/asteroids/SeparatedActorCriticExecutor.js'

describe('Project 41 separated actor-critic executor', () => {
  test('exposes one PPO view while retaining disjoint parameter owners', () => {
    const actor = createTrainableExecutor(createTestActorPhenotype())
    const critic = createTrainableExecutor(createSeparatedCriticPhenotype(2))
    const executor = createSeparatedActorCriticExecutor({ actor, critic })

    const context = executor.forwardWithSoftmaxContext?.(
      new Float64Array([0.25, -0.5])
    )
    expect(context).toBeDefined()
    expect(context?.output).toHaveLength(ASTEROIDS_ACTION_COUNT + 1)
    expect(
      Array.from(context?.output.slice(0, ASTEROIDS_ACTION_COUNT) ?? []).reduce(
        (sum, value) => sum + value,
        0
      )
    ).toBeCloseTo(1, 12)
    expect(context?.logProbabilities[ASTEROIDS_ACTION_COUNT]).toBeNaN()

    const owners = executor.getOwnedParameters().map(({ ownerId }) => ownerId)
    expect(owners).toContainEqual({ kind: 'direct-genome' })
    expect(owners).toContainEqual({
      kind: 'ephemeral-model',
      id: ASTEROIDS_SEPARATED_CRITIC_ARCHITECTURE,
    })
  })

  test('routes policy and value gradients to different graphs', () => {
    const actor = createTrainableExecutor(createTestActorPhenotype())
    const critic = createTrainableExecutor(createSeparatedCriticPhenotype(2))
    const executor = createSeparatedActorCriticExecutor({ actor, critic })
    const inputs = new Float64Array([0.25, -0.5])

    executor.forwardWithSoftmaxContext?.(inputs)
    const valueOnly = new Float64Array(ASTEROIDS_ACTION_COUNT + 1)
    valueOnly[ASTEROIDS_ACTION_COUNT] = 1
    executor.accumulateBackwardFromSoftmaxLogits?.(valueOnly)
    expect(actor.getOwnedGradients().every(({ value }) => value === 0)).toBe(
      true
    )
    expect(critic.getOwnedGradients().some(({ value }) => value !== 0)).toBe(
      true
    )
    expect(executor.hasParameterChanges?.()).toBe(false)

    executor.zeroGradients()
    executor.forwardWithSoftmaxContext?.(inputs)
    const policyOnly = new Float64Array(ASTEROIDS_ACTION_COUNT + 1)
    policyOnly[0] = 1
    policyOnly[1] = -1
    executor.accumulateBackwardFromSoftmaxLogits?.(policyOnly)
    expect(actor.getOwnedGradients().some(({ value }) => value !== 0)).toBe(
      true
    )
    expect(critic.getOwnedGradients().every(({ value }) => value === 0)).toBe(
      true
    )
  })

  test('reports actor viability from unadapted policy probes', () => {
    const actor = createTrainableExecutor(createTestActorPhenotype())

    const health = assessAsteroidsActorRepresentation(
      actor,
      [new Float64Array([0.25, -0.5]), new Float64Array([-0.75, 0.5])],
      ASTEROIDS_ACTION_COUNT
    )

    expect(health).toMatchObject({
      version: 1,
      probeCount: 2,
      actorOutputCount: ASTEROIDS_ACTION_COUNT,
      finite: true,
      normalized: true,
      connected: true,
      responsive: true,
      viable: true,
      reasonCodes: [],
    })
    expect(health.maximumProbabilitySpan).toBeGreaterThan(0)
  })

  test('reports a disconnected constant actor without dropping it', () => {
    const actor = createTrainableExecutor(createDisconnectedActorPhenotype())

    const health = assessAsteroidsActorRepresentation(
      actor,
      [new Float64Array([0.25, -0.5])],
      ASTEROIDS_ACTION_COUNT
    )

    expect(health).toMatchObject({
      finite: true,
      normalized: true,
      connected: false,
      responsive: false,
      viable: false,
      reasonCodes: ['disconnected-actor', 'constant-probe-policy'],
    })
  })

  test('reports actor and critic movement independently', () => {
    const actor = createTrainableExecutor(createTestActorPhenotype())
    const critic = createTrainableExecutor(createSeparatedCriticPhenotype(2))
    const executor = createSeparatedActorCriticExecutor({ actor, critic })
    const inputs = new Float64Array([0.25, -0.5])
    const errors = new Float64Array(ASTEROIDS_ACTION_COUNT + 1)
    errors[0] = 1
    errors[1] = -1
    errors[ASTEROIDS_ACTION_COUNT] = 1

    executor.forwardWithSoftmaxContext?.(inputs)
    executor.accumulateBackwardFromSoftmaxLogits?.(errors)
    executor.applyOwnedGradients(executor.getOwnedGradients(), 0.01)

    const metrics = executor.getActorCriticOptimizationMetrics()
    expect(metrics.actor.appliedUpdates).toBe(1)
    expect(metrics.critic.appliedUpdates).toBe(1)
    expect(metrics.actor.changedParameterCount).toBeGreaterThan(0)
    expect(metrics.critic.changedParameterCount).toBeGreaterThan(0)
    expect(metrics.actor.parameterDisplacementL2).toBeGreaterThan(0)
    expect(metrics.critic.parameterDisplacementL2).toBeGreaterThan(0)
  })

  test('keeps critic learning out of Lamarckian actor writeback', () => {
    const actor = createTrainableExecutor(createTestActorPhenotype())
    const critic = createTrainableExecutor(createSeparatedCriticPhenotype(2))
    const executor = createSeparatedActorCriticExecutor({ actor, critic })
    const actorBefore = ownedParameterContentSignature(
      actor.getOwnedParameters()
    )
    const errors = new Float64Array(ASTEROIDS_ACTION_COUNT + 1)
    errors[ASTEROIDS_ACTION_COUNT] = 1

    executor.forward(new Float64Array([0.25, -0.5]))
    executor.backward(errors, 0.01)

    expect(ownedParameterContentSignature(actor.getOwnedParameters())).toBe(
      actorBefore
    )
    expect(executor.hasParameterChanges?.()).toBe(false)
    const update = executor.getGenomeUpdate?.()
    expect(update).toBeDefined()
    expect(
      update?.parameters.every(
        ({ ownerId }) => ownerId.kind === 'direct-genome'
      )
    ).toBe(true)
    expect(
      update?.parameters.some(
        ({ ownerId }) =>
          ownerId.kind === 'ephemeral-model' &&
          ownerId.id === ASTEROIDS_SEPARATED_CRITIC_ARCHITECTURE
      )
    ).toBe(false)
  })

  test('namespaces and inherits both genomes for a composite organism', () => {
    const actor = createTrainableExecutor(createTestActorPhenotype())
    const critic = createTrainableExecutor(createTestCriticPhenotype())
    const executor = createSeparatedActorCriticExecutor(
      { actor, critic },
      {
        algorithmId: 'project-42-composite',
        schemaSignature: 'actor:es|critic:neat',
        revision: 0,
        actorKey: 'actor',
        criticKey: 'critic',
      }
    )

    const owners = executor.getOwnedParameters().map(({ ownerId }) => ownerId)
    expect(
      owners.some(
        (owner) =>
          owner.kind === 'composite-component' && owner.componentKey === 'actor'
      )
    ).toBe(true)
    expect(
      owners.some(
        (owner) =>
          owner.kind === 'composite-component' &&
          owner.componentKey === 'critic'
      )
    ).toBe(true)

    const candidate = executor.createRedevelopedCandidate()
    expect(isCompositeGenomeUpdate(candidate.update)).toBe(true)
    if (!isCompositeGenomeUpdate(candidate.update)) {
      throw new Error('Expected composite update')
    }
    expect(candidate.update.components.map(({ key }) => key)).toEqual([
      'actor',
      'critic',
    ])
  })
})

function createTestCriticPhenotype(): Phenotype {
  return {
    length: 3,
    inputs: [0, 1],
    outputs: [2],
    actions: [
      [PhenotypeActionType.Link, 0, 2, 0.1],
      [PhenotypeActionType.Link, 1, 2, -0.1],
      [PhenotypeActionType.Activation, 2, 0, Activation.Linear],
    ],
    parameterOwnership: {
      kind: 'direct',
      ownerId: { kind: 'direct-genome' },
      parameterIds: [
        { kind: 'link-weight', fromNodeKey: 0, toNodeKey: 2 },
        { kind: 'link-weight', fromNodeKey: 1, toNodeKey: 2 },
        { kind: 'node-bias', nodeKey: 2 },
      ],
      updateSource: { algorithm: 'project-42-test-critic', revision: 0 },
    },
    outputActivationGroups: [[1, Activation.Linear]],
    trainableBiases: true,
  }
}

function createDisconnectedActorPhenotype(): Phenotype {
  const inputCount = 2
  const outputs = Array.from(
    { length: ASTEROIDS_ACTION_COUNT },
    (_, index) => inputCount + index
  )
  return {
    length: inputCount + ASTEROIDS_ACTION_COUNT,
    inputs: [0, 1],
    outputs,
    actions: outputs.map(
      (output): PhenotypeAction => [
        PhenotypeActionType.Activation,
        output,
        0,
        Activation.Softmax,
      ]
    ),
    parameterOwnership: {
      kind: 'direct',
      ownerId: { kind: 'ephemeral-model', id: 'disconnected-test-actor' },
    },
    outputActivationGroups: [[ASTEROIDS_ACTION_COUNT, Activation.Softmax]],
    trainableBiases: true,
  }
}

function createTestActorPhenotype(): Phenotype {
  const inputCount = 2
  const outputStart = inputCount
  const actions: PhenotypeAction[] = []
  const parameterIds: Array<ParameterId | undefined> = []
  for (let output = 0; output < ASTEROIDS_ACTION_COUNT; output++) {
    const outputNode = outputStart + output
    for (let input = 0; input < inputCount; input++) {
      actions.push([
        PhenotypeActionType.Link,
        input,
        outputNode,
        0.01 * (output + 1) * (input + 1),
      ])
      parameterIds.push({
        kind: 'link-weight',
        fromNodeKey: input,
        toNodeKey: outputNode,
      })
    }
    actions.push([
      PhenotypeActionType.Activation,
      outputNode,
      0,
      Activation.Softmax,
    ])
    parameterIds.push({ kind: 'node-bias', nodeKey: outputNode })
  }
  return {
    length: outputStart + ASTEROIDS_ACTION_COUNT,
    inputs: [0, 1],
    outputs: Array.from(
      { length: ASTEROIDS_ACTION_COUNT },
      (_, index) => outputStart + index
    ),
    actions,
    parameterOwnership: {
      kind: 'direct',
      ownerId: { kind: 'direct-genome' },
      parameterIds,
      updateSource: { algorithm: 'project-41-test-actor', revision: 0 },
    },
    outputActivationGroups: [[ASTEROIDS_ACTION_COUNT, Activation.Softmax]],
    trainableBiases: true,
  }
}
