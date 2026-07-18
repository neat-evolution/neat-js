import {
  Activation,
  defaultNEATConfigOptions,
  type OwnedParameterValue,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import {
  defaultBackpropNEATGenomeOptions,
  type NEATGenome,
} from '@neat-evolution/neat'
import { createOptimizer } from '@neat-evolution/optimizer'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import { createExperimentalNEATAlgorithm } from '../src/createExperimentalNEATAlgorithm.js'
import type { ExperimentalNEATGenomeFactoryOptions } from '../src/ExperimentalNEATContext.js'
import { getExperimentalPhenotypeOwner } from '../src/phenotypeBridge.js'
import type { ExperimentalPPOState } from '../src/types.js'

describe('experimental NEAT genome envelope', () => {
  test('commits learned parameters and staged PPO state together', async () => {
    const fixture = await createFixture()
    const sourceRevision = fixture.genome.revision
    const phenotype = fixture.algorithm.createPhenotype(fixture.genome)
    const owner = getExperimentalPhenotypeOwner(phenotype)
    const executor = createTrainableExecutor(phenotype)
    const sourceParameters = executor.getOwnedParameters()
    const state = stateForParameters(sourceParameters)
    owner.stageExperimentalPPOState(sourceParameters, state)
    const first = sourceParameters[0]
    if (first == null) throw new Error('Expected trainable parameter')
    executor.applyOwnedGradients(
      [{ ownerId: first.ownerId, parameterId: first.parameterId, value: 1 }],
      0.1
    )
    const update = executor.createRedevelopedCandidate().update

    fixture.algorithm.applyGenomeUpdate(fixture.genome, update)

    const successorOwner = getExperimentalPhenotypeOwner(
      fixture.algorithm.createPhenotype(fixture.genome)
    )
    expect(fixture.genome.revision).toBe(sourceRevision + 1)
    expect(successorOwner.getExperimentalPPOState()).toEqual(state)
  })

  test('rejects stale staged state before changing the wrapped genome', async () => {
    const fixture = await createFixture()
    const phenotype = fixture.algorithm.createPhenotype(fixture.genome)
    const owner = getExperimentalPhenotypeOwner(phenotype)
    const executor = createTrainableExecutor(phenotype)
    const sourceParameters = executor.getOwnedParameters()
    owner.stageExperimentalPPOState(
      sourceParameters,
      stateForParameters(sourceParameters)
    )
    const update = executor.createRedevelopedCandidate().update
    const stale = { ...update, sourceRevision: update.sourceRevision + 1 }
    const before = fixture.genome.toFactoryOptions()

    expect(() =>
      fixture.algorithm.applyGenomeUpdate(fixture.genome, stale)
    ).toThrow(/source revision mismatch/i)
    expect(fixture.genome.toFactoryOptions()).toEqual(before)
  })

  test('round-trips experimental state without changing base factory fields', async () => {
    const fixture = await createFixture()
    const phenotype = fixture.algorithm.createPhenotype(fixture.genome)
    const owner = getExperimentalPhenotypeOwner(phenotype)
    const executor = createTrainableExecutor(phenotype)
    const sourceParameters = executor.getOwnedParameters()
    const state = stateForParameters(sourceParameters)
    owner.stageExperimentalPPOState(sourceParameters, state)
    fixture.algorithm.applyGenomeUpdate(
      fixture.genome,
      executor.createRedevelopedCandidate().update
    )

    const factoryOptions =
      fixture.genome.toFactoryOptions() as ExperimentalNEATGenomeFactoryOptions
    const restored = fixture.algorithm.createGenome(
      fixture.genome.config,
      fixture.genome.state,
      fixture.genome.genomeOptions,
      fixture.genome.initConfig,
      factoryOptions
    )
    const restoredState = getExperimentalPhenotypeOwner(
      fixture.algorithm.createPhenotype(restored)
    ).getExperimentalPPOState()

    expect(factoryOptions.hiddenNodes).toBeDefined()
    expect(factoryOptions.links).toBeDefined()
    expect(factoryOptions.experimentalPPOState).toEqual(state)
    expect(restoredState).toEqual(state)
  })
})

async function createFixture(): Promise<{
  algorithm: ReturnType<typeof createExperimentalNEATAlgorithm>
  genome: NEATGenome
}> {
  const algorithm = createExperimentalNEATAlgorithm({
    reproduction: { optimizerMutation: 'retain' },
  })
  const genome = algorithm.createGenome(
    algorithm.createConfig({
      neat: {
        ...defaultNEATConfigOptions,
        addNodeProbability: 0,
        addLinkProbability: 1,
        removeNodeProbability: 0,
        removeLinkProbability: 0,
        mutateLinkWeightProbability: 0,
      },
    }),
    algorithm.createState(),
    {
      ...defaultBackpropNEATGenomeOptions,
      hiddenActivation: Activation.Tanh,
      outputActivation: [
        [2, Activation.Softmax],
        [1, Activation.Linear],
      ],
    },
    { inputs: 4, outputs: 3 }
  )
  await genome.mutate(createRNG('experimental-genome-fixture'))
  return { algorithm, genome }
}

function stateForParameters(
  parameters: readonly OwnedParameterValue[]
): ExperimentalPPOState {
  const optimizer = createOptimizer({
    kind: 'adam',
    learningRate: 0.01,
  }).toJSON()
  optimizer.parameterSetInitialized = true
  optimizer.slots = parameters.map((parameter) => ({
    ownerId: structuredClone(parameter.ownerId),
    parameterId: structuredClone(parameter.parameterId),
    updateStep: 0,
    accumulatedGradient: 0,
    firstMoment: 0,
    secondMoment: 0,
  }))
  return {
    version: 1,
    ppoConfigSignature: 'fixture/ppo-v1',
    taskInterfaceSignature: 'fixture/task-v1',
    optimizer,
  }
}
