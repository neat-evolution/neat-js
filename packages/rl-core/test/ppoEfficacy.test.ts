import {
  Activation,
  directPhenotypeParameterOwnership,
  type OutputActivationGroup,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import type { OptimizerConfig } from '@neat-evolution/optimizer'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import {
  createPPOEvaluationAgent,
  type DiscretePolicySpec,
  resolveDiscretePolicy,
} from '../src/features/policy/DiscretePolicy.js'
import {
  createPPOStepAgent,
  type PPOStepAgent,
  type PPOStepAgentConfig,
} from '../src/features/step-agent/ppo/createPPOStepAgent.js'

const SEEDS = Array.from({ length: 6 }, (_, index) => `ppo-efficacy-${index}`)

interface ArenaResult {
  frozen: number
  trained: number
}

function makeLinearPolicy(
  inputCount: number,
  policy: DiscretePolicySpec,
  seed: string
): Phenotype {
  const { factorSizes, policyOutputCount, totalOutputCount } =
    resolveDiscretePolicy(policy)
  const rng = createRNG(`${seed}:initial-parameters`)
  const actions: Phenotype['actions'] = []
  for (let outputIndex = 0; outputIndex < totalOutputCount; outputIndex++) {
    const node = inputCount + outputIndex
    for (let inputIndex = 0; inputIndex < inputCount; inputIndex++) {
      actions.push([
        PhenotypeActionType.Link,
        inputIndex,
        node,
        (rng.gen() * 2 - 1) * 0.05,
      ])
    }
    actions.push([
      PhenotypeActionType.Activation,
      node,
      0,
      outputIndex < policyOutputCount ? Activation.Softmax : Activation.Linear,
    ])
  }
  const outputActivationGroups: OutputActivationGroup[] = factorSizes.map(
    (size) => [size, Activation.Softmax]
  )
  outputActivationGroups.push([1, Activation.Linear])
  return {
    length: inputCount + totalOutputCount,
    inputs: Array.from({ length: inputCount }, (_, index) => index),
    outputs: Array.from(
      { length: totalOutputCount },
      (_, index) => inputCount + index
    ),
    actions,
    parameterOwnership: directPhenotypeParameterOwnership,
    outputActivationGroups,
    trainableBiases: true,
  }
}

function optimizer(kind: 'sgd' | 'adam', totalSteps: number): OptimizerConfig {
  return {
    kind,
    learningRate: {
      kind: 'linear',
      initialValue: kind === 'adam' ? 0.02 : 0.1,
      finalValue: kind === 'adam' ? 0.002 : 0.01,
      totalSteps,
    },
    clipGlobalNorm: 1,
  }
}

function agentConfig(
  policy: DiscretePolicySpec,
  kind: 'sgd' | 'adam',
  batchTransitions: number,
  totalSteps: number
): PPOStepAgentConfig {
  return {
    optimizer: optimizer(kind, totalSteps),
    policy,
    discountFactor: 0.99,
    clipRange: {
      kind: 'linear',
      initialValue: 0.2,
      finalValue: 0.05,
      totalSteps,
    },
    entropyCoefficient: 0.01,
    valueLossCoefficient: 0.5,
    targetKL: 0.2,
    gaeLambda: 0.95,
    normalizeAdvantages: true,
    minibatchSize: 32,
    epochs: 4,
    trajectoryConfig: {
      rolloutLength: 'episode',
      batchTransitions,
    },
  }
}

function selectedIndex(
  action: Float64Array,
  offset: number,
  size: number
): number {
  for (let index = 0; index < size; index++) {
    if (action[offset + index] === 1) return index
  }
  throw new Error('PPO efficacy action did not select a category')
}

function completeEpisode(
  agent: PPOStepAgent,
  episodeIndex: number,
  steps: readonly {
    observation: Float64Array
    reward: (action: Float64Array) => number
  }[]
): number {
  agent.startEpisode({ episodeIndex })
  let episodeReturn = 0
  for (let stepIndex = 0; stepIndex < steps.length; stepIndex++) {
    const step = steps[stepIndex]
    if (step == null) throw new Error('Missing PPO efficacy step')
    const action = agent.act(step.observation)
    const reward = step.reward(action)
    episodeReturn += reward
    const terminal = stepIndex === steps.length - 1
    const nextObservation =
      steps[Math.min(stepIndex + 1, steps.length - 1)]?.observation ??
      step.observation
    agent.completeStep({
      reward,
      nextState: nextObservation,
      terminated: terminal,
      truncated: false,
    })
  }
  agent.endEpisode({
    fitness: episodeReturn,
    episodeReturn,
    totalSteps: steps.length,
    terminated: true,
  })
  return episodeReturn
}

function contextualBandit(seed: string, kind: 'sgd' | 'adam'): ArenaResult {
  const policy = { kind: 'categorical', categories: 2 } as const
  const executor = createTrainableExecutor(makeLinearPolicy(2, policy, seed))
  const frozen = evaluateContextual(executor, policy)
  const agent = createPPOStepAgent(
    executor,
    agentConfig(policy, kind, 64, 32),
    createRNG(`${seed}:contextual-rollout`).gen
  )
  for (let episode = 0; episode < 256; episode++) {
    const cue = episode % 2 === 0 ? -1 : 1
    const expected = cue < 0 ? 0 : 1
    completeEpisode(agent, episode, [
      {
        observation: new Float64Array([cue, 1]),
        reward: (action) => (selectedIndex(action, 0, 2) === expected ? 1 : 0),
      },
    ])
  }
  agent.finalize()
  return { frozen, trained: evaluateContextual(executor, policy) }
}

function evaluateContextual(
  executor: ReturnType<typeof createTrainableExecutor>,
  policy: DiscretePolicySpec
): number {
  const agent = createPPOEvaluationAgent(executor, policy)
  let correct = 0
  for (let index = 0; index < 128; index++) {
    const cue = index % 2 === 0 ? -1 : 1
    const expected = cue < 0 ? 0 : 1
    if (
      selectedIndex(agent.act(new Float64Array([cue, 1])), 0, 2) === expected
    ) {
      correct++
    }
  }
  return correct / 128
}

function delayedControl(seed: string, kind: 'sgd' | 'adam'): ArenaResult {
  const policy = { kind: 'categorical', categories: 2 } as const
  const executor = createTrainableExecutor(makeLinearPolicy(3, policy, seed))
  const frozen = evaluateDelayed(executor, policy)
  const agent = createPPOStepAgent(
    executor,
    agentConfig(policy, kind, 128, 192),
    createRNG(`${seed}:delayed-rollout`).gen
  )
  for (let episode = 0; episode < 384; episode++) {
    const cue = episode % 2 === 0 ? -1 : 1
    const expected = cue < 0 ? 0 : 1
    let correct = 0
    completeEpisode(
      agent,
      episode,
      Array.from({ length: 4 }, (_, stepIndex) => ({
        observation: new Float64Array([cue, stepIndex / 3, 1]),
        reward: (action: Float64Array) => {
          if (selectedIndex(action, 0, 2) === expected) correct++
          return stepIndex === 3 ? correct / 4 : 0
        },
      }))
    )
  }
  agent.finalize()
  return { frozen, trained: evaluateDelayed(executor, policy) }
}

function evaluateDelayed(
  executor: ReturnType<typeof createTrainableExecutor>,
  policy: DiscretePolicySpec
): number {
  const agent = createPPOEvaluationAgent(executor, policy)
  let total = 0
  for (let episode = 0; episode < 64; episode++) {
    const cue = episode % 2 === 0 ? -1 : 1
    const expected = cue < 0 ? 0 : 1
    for (let step = 0; step < 4; step++) {
      if (
        selectedIndex(agent.act(new Float64Array([cue, step / 3, 1])), 0, 2) ===
        expected
      ) {
        total++
      }
    }
  }
  return total / (64 * 4)
}

function factoredAction(seed: string, kind: 'sgd' | 'adam'): ArenaResult {
  const factorSizes = [2, 2, 3] as const
  const policy = { kind: 'multi-categorical', factors: factorSizes } as const
  const executor = createTrainableExecutor(makeLinearPolicy(1, policy, seed))
  const frozen = evaluateFactored(executor, policy)
  const agent = createPPOStepAgent(
    executor,
    agentConfig(policy, kind, 128, 128),
    createRNG(`${seed}:factored-rollout`).gen
  )
  for (let episode = 0; episode < 1024; episode++) {
    completeEpisode(agent, episode, [
      {
        observation: new Float64Array([1]),
        reward: (action) => factoredSuccess(action),
      },
    ])
  }
  agent.finalize()
  return { frozen, trained: evaluateFactored(executor, policy) }
}

function factoredSuccess(action: Float64Array): number {
  return selectedIndex(action, 0, 2) === 1 &&
    selectedIndex(action, 2, 2) === 0 &&
    selectedIndex(action, 4, 3) === 2
    ? 1
    : 0
}

function evaluateFactored(
  executor: ReturnType<typeof createTrainableExecutor>,
  policy: DiscretePolicySpec
): number {
  const agent = createPPOEvaluationAgent(executor, policy)
  return factoredSuccess(agent.act(new Float64Array([1])))
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

describe('PPO multi-seed efficacy', () => {
  test.each([
    {
      name: 'contextual categorical bandit',
      train: contextualBandit,
      random: 0.5,
      minimumMean: 0.9,
      minimumSeed: 0.8,
    },
    {
      name: 'delayed four-step control',
      train: delayedControl,
      random: 0.5,
      minimumMean: 0.85,
      minimumSeed: 0.7,
    },
    {
      name: 'factored 2/2/3 exact action',
      train: factoredAction,
      random: 1 / 12,
      minimumMean: 0.8,
      minimumSeed: 0.6,
    },
  ])('$name beats frozen and random controls with SGD and Adam', ({
    train,
    random,
    minimumMean,
    minimumSeed,
  }) => {
    for (const kind of ['sgd', 'adam'] as const) {
      const results = SEEDS.map((seed) => train(seed, kind))
      const frozenMean = mean(results.map((result) => result.frozen))
      const trained = results.map((result) => result.trained)
      expect(mean(trained), `${kind} trained mean`).toBeGreaterThanOrEqual(
        minimumMean
      )
      expect(Math.min(...trained), `${kind} worst seed`).toBeGreaterThanOrEqual(
        minimumSeed
      )
      expect(
        mean(trained) - random,
        `${kind} versus random`
      ).toBeGreaterThanOrEqual(0.2)
      expect(
        mean(trained) - frozenMean,
        `${kind} versus frozen`
      ).toBeGreaterThanOrEqual(0.2)
    }
  }, 30_000)
})
