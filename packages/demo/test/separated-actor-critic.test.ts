import {
  Activation,
  ownedParameterContentSignature,
  type ParameterId,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'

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
})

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
