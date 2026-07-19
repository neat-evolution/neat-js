import { createGenomeUpdate } from '@neat-evolution/core'
import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'
import type { StepAgent } from '@neat-evolution/rl-core'
import { createRNG, type RNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import {
  CART_POLE_V1_MAX_EPISODE_STEPS,
  CartPole,
  cartPoleFitnessReward,
  cartPoleTeacherAction,
} from '../src/features/cartpole/CartPole.js'
import { CartPoleEnvironment } from '../src/features/cartpole/CartPoleEnvironment.js'
import {
  CART_POLE_ACCEPTANCE_MINIMUM_RANDOM_MARGIN,
  summarizeCartPoleAcceptance,
} from '../src/features/cartpole/cartPoleAcceptance.js'
import { runCartPoleBaselines } from '../src/features/cartpole/cartPoleBaselines.js'
import {
  type CartPoleOracleCompletedResult,
  getCartPoleOracleSupport,
  listCartPoleOracleCases,
  runCartPoleOracleCase,
} from '../src/features/cartpole/cartPoleOracle.js'

function createZeroRNG(): RNG {
  const rng: RNG = {
    gen: () => 0.5,
    genIntRange: (min) => min,
    genBool: () => false,
    genGaussian: () => 0,
    derive: () => rng,
    deriveInt: () => rng,
    toSeed: () => '__rng:0',
  }
  return rng
}

describe('CartPole-v1 oracle environment', () => {
  test('matches the reference explicit-Euler dynamics from the zero state', () => {
    const cartPole = new CartPole()
    expect(Array.from(cartPole.reset(createZeroRNG()))).toEqual([0, 0, 0, 0])

    const result = cartPole.step(1)

    expect(Array.from(result.observation)[0]).toBe(0)
    expect(Array.from(result.observation)[1]).toBeCloseTo(
      0.1951219512195122,
      14
    )
    expect(Array.from(result.observation)[2]).toBe(0)
    expect(Array.from(result.observation)[3]).toBeCloseTo(
      -0.2926829268292683,
      14
    )
    expect(result).toMatchObject({
      reward: 1,
      terminated: false,
      truncated: false,
    })
  })

  test('truncates exactly at the configured time limit', () => {
    const cartPole = new CartPole(1)
    cartPole.reset(createZeroRNG())
    expect(cartPole.step(0)).toMatchObject({
      reward: 1,
      terminated: false,
      truncated: true,
    })
    expect(() => cartPole.step(0)).toThrow('reset')
  })

  test('keeps v1 reward unmodified and gives dense stability attribution', () => {
    const centered = new Float64Array([0, 0, 0, 0])
    const unstable = new Float64Array([2.4, 2, (12 * 2 * Math.PI) / 360, 2])

    expect(cartPoleFitnessReward(centered, 'v1')).toBe(1)
    expect(cartPoleFitnessReward(unstable, 'v1')).toBe(1)
    expect(cartPoleFitnessReward(centered, 'stability')).toBe(1)
    expect(cartPoleFitnessReward(unstable, 'stability')).toBeLessThan(0.1)
  })

  test('derives one reproducible start minibatch from the evaluation seed', () => {
    const environment = new CartPoleEnvironment({
      episodes: 8,
      maxEpisodeSteps: 64,
      outputCount: 2,
      seed: 'unused-when-evaluation-seeded',
      fitnessProfile: 'stability',
      startProfile: 'wide',
      startSource: 'evaluation',
    })
    const executor = {
      forward: () => new Float64Array([1, 0]),
      forwardBatch: () => [],
    } as StaticExecutor

    const first = environment.evaluate(executor, {
      rng: createRNG('generation-1'),
    })
    const repeated = environment.evaluate(executor, {
      rng: createRNG('generation-1'),
    })
    const nextGeneration = environment.evaluate(executor, {
      rng: createRNG('generation-2'),
    })

    expect(repeated).toBe(first)
    expect(nextGeneration).not.toBe(first)
  })

  test('runs the full StepAgent lifecycle and exposes teacher targets', () => {
    const environment = new CartPoleEnvironment({
      episodes: 3,
      maxEpisodeSteps: 32,
      outputCount: 2,
      seed: 'cartpole-lifecycle-test',
      teacherTargets: true,
    })
    const targetActions: number[] = []
    let starts = 0
    let ends = 0
    let finalizes = 0
    let releases = 0
    const actionValues = new Float64Array(2) as Float64Array & {
      release(): void
    }
    actionValues.release = () => {
      releases++
    }
    const telemetry = new Map<string, unknown>()
    const executor = {
      forward: () => new Float64Array([1, 0]),
      forwardBatch: () => [],
    } as StaticExecutor
    const context: PartialEvaluationContext = {
      rng: createZeroRNG(),
      recordTelemetry: (_executor, metric, value) => {
        telemetry.set(metric, value)
      },
    }
    const agent: StepAgent = {
      act(observation) {
        const target = cartPoleTeacherAction(observation)
        actionValues[0] = target === 0 ? 1 : 0
        actionValues[1] = target === 1 ? 1 : 0
        return actionValues
      },
      completeStep(outcome) {
        const info = outcome.info as { targetAction: number }
        targetActions.push(info.targetAction)
      },
      startEpisode() {
        starts++
      },
      endEpisode(result) {
        ends++
        expect(result.truncated).toBe(true)
      },
      finalize() {
        finalizes++
      },
    }

    expect(environment.evaluateStepAgent(agent, context, executor)).toBe(32)
    expect(starts).toBe(3)
    expect(ends).toBe(3)
    expect(finalizes).toBe(1)
    expect(releases).toBe(96)
    expect(targetActions).toHaveLength(96)
    expect(telemetry.get('cartpole.episodeReturns')).toEqual([32, 32, 32])
    expect(telemetry.get('cartpole.meanReturn')).toBe(32)
    expect(telemetry.get('cartpole.terminationRate')).toBe(0)
  })

  test('scores the frozen final learner instead of its adaptation trajectory', () => {
    const environment = new CartPoleEnvironment({
      episodes: 3,
      maxEpisodeSteps: 32,
      outputCount: 2,
      seed: 'cartpole-post-learning-score-test',
      startSource: 'evaluation',
      scoreAfterLearning: true,
    })
    const telemetry = new Map<string, unknown>()
    const startDerivations: string[] = []
    const zeroRng = createZeroRNG()
    const candidateUpdate = createGenomeUpdate({
      algorithm: 'cartpole-test',
      sourceRevision: 0,
      structuralSignature: 'cartpole-test',
      parameters: [],
    })
    const phaseScores: Array<{
      onlineAdaptationScore: number
      redevelopedFinalScore: number
    }> = []
    const frozenExecutor: StaticExecutor = {
      forward(observation) {
        const action = cartPoleTeacherAction(Float64Array.from(observation))
        return action === 0
          ? new Float64Array([1, 0])
          : new Float64Array([0, 1])
      },
      forwardBatch: () => [],
    }
    const context: PartialEvaluationContext = {
      rng: {
        ...zeroRng,
        derive(label) {
          startDerivations.push(label)
          return zeroRng
        },
      },
      recordTelemetry: (_executor, metric, value) => {
        telemetry.set(metric, value)
      },
      createRedevelopedCandidate: () => ({
        id: 'cartpole-candidate',
        executor: frozenExecutor,
        update: candidateUpdate,
      }),
      recordLearningPhaseScores: (_executor, scores) => {
        phaseScores.push(scores)
      },
    }
    const trainableExecutor = {
      forward: () => new Float64Array([1, 0]),
      forwardBatch: () => [],
      backward() {},
      getParameterActions: () => [],
      getOwnedParameters: () => [],
      getWeightGradients: () => new Float64Array(0),
      getOwnedGradients: () => [],
      applyOwnedGradients() {},
      accumulateBackward() {},
      applyGradients() {},
      zeroGradients() {},
      createSnapshot: () => frozenExecutor,
      createRedevelopedCandidate: () => ({
        id: 'cartpole-candidate',
        executor: frozenExecutor,
        update: candidateUpdate,
      }),
      getDevelopmentMetrics: () => ({
        numericRefreshCount: 0,
        fullRedevelopmentCount: 0,
        zeroGradientUpdateCount: 0,
        zeroDisplacementUpdateCount: 0,
      }),
    } as StaticExecutor
    const adaptingAgent: StepAgent = {
      act: () => new Float64Array([1, 0]),
      completeStep() {},
      startEpisode() {},
      endEpisode() {},
      finalize() {},
    }

    expect(
      environment.evaluateStepAgent(adaptingAgent, context, trainableExecutor)
    ).toBe(32)
    expect(telemetry.get('cartpole.adaptationMeanReturn')).toBeLessThan(32)
    expect(telemetry.get('cartpole.meanReturn')).toBe(32)
    expect(telemetry.get('cartpole.episodeReturns')).toEqual([32, 32, 32])
    expect(phaseScores).toEqual([
      {
        onlineAdaptationScore: telemetry.get('cartpole.adaptationMeanReturn'),
        redevelopedFinalScore: 32,
      },
    ])
    expect(startDerivations).toEqual([
      'cartpole-start:0',
      'cartpole-start:1',
      'cartpole-start:2',
      'cartpole-score-start:0',
      'cartpole-score-start:1',
      'cartpole-score-start:2',
    ])
  })

  test('pins useful random and teacher baselines', () => {
    const baselines = runCartPoleBaselines({
      episodes: 32,
      seed: 'cartpole-baseline-test',
    })
    expect(baselines.randomMeanReturn).toBeGreaterThan(10)
    expect(baselines.randomMeanReturn).toBeLessThan(100)
    expect(baselines.teacherMeanReturn).toBe(CART_POLE_V1_MAX_EPISODE_STEPS)
  })

  test('declares the complete five-family capability matrix', () => {
    const cases = listCartPoleOracleCases()
    expect(cases).toHaveLength(25)
    const unsupported = cases.filter(
      (oracleCase) => !getCartPoleOracleSupport(oracleCase).supported
    )
    expect(unsupported).toEqual([])
  })

  test('runs CPPN PPO with an explicit policy and value output schema', async () => {
    const result = await runCartPoleOracleCase({
      algorithm: 'CPPN',
      mode: 'ppo-lamarckian',
      seed: 'cartpole-cppn-ppo-schema',
      iterations: 0,
      populationSize: 1,
      initialMutations: 2,
      episodes: 1,
      testEpisodes: 1,
      maxEpisodeSteps: 8,
      threadCount: 1,
      taskCount: 1,
    })
    expect(result.status).toBe('completed')
    if (result.status !== 'completed') {
      throw new Error(result.reason)
    }
    expect(Number.isFinite(result.selectionFitness)).toBe(true)
  })

  test('runs direct PPO through ordinary multi-generation NEAT reproduction', async () => {
    const result = await runCartPoleOracleCase({
      algorithm: 'NEAT',
      mode: 'ppo-lamarckian',
      seed: 'project-27:ordinary-reproduction',
      iterations: 2,
      populationSize: 8,
      initialMutations: 20,
      episodes: 2,
      testEpisodes: 2,
      maxEpisodeSteps: 16,
      threadCount: 1,
      taskCount: 4,
      stopOnTarget: false,
    })

    expect(result.status).toBe('completed')
    if (result.status !== 'completed') {
      throw new Error(result.reason)
    }
    expect(result.generations.map(({ generation }) => generation)).toEqual([
      0, 1, 2,
    ])
    expect(
      result.generations.some(({ learnerUpdates }) => learnerUpdates > 0)
    ).toBe(true)
    expect(
      result.generations.reduce(
        (total, { learnerSamples }) => total + learnerSamples,
        0
      )
    ).toBeGreaterThan(0)
    expect(Number.isFinite(result.inheritedTestFitness)).toBe(true)
  }, 30_000)

  test('requires reliable multi-seed CartPole results above the random control', () => {
    const passing = Array.from({ length: 6 }, (_, index) =>
      createCompletedOracleResult(`passing-${index}`, index === 5 ? 0.7 : 0.95)
    )
    const passingSummary = summarizeCartPoleAcceptance(passing)
    expect(passingSummary.passed).toBe(true)
    expect(passingSummary.solvedRuns).toBe(5)
    expect(passingSummary.meanTestFitness).toBeCloseTo(0.9083, 3)
    expect(passingSummary.meanTestV1Return).toBe(1)

    const unreliable = passing.map((result, index) =>
      index === 0
        ? createCompletedOracleResult(
            'near-random',
            result.testRandomBaselineFitness +
              CART_POLE_ACCEPTANCE_MINIMUM_RANDOM_MARGIN -
              0.001
          )
        : result
    )
    expect(summarizeCartPoleAcceptance(unreliable).passed).toBe(false)
  })
})

function createCompletedOracleResult(
  seed: string,
  testFitness: number
): CartPoleOracleCompletedResult {
  const randomBaselineFitness = 0.02
  const testPolicySolved = testFitness >= 0.9
  return {
    algorithm: 'NEAT',
    mode: 'vanilla',
    seed,
    status: 'completed',
    populationSize: 100,
    initialMutations: 100,
    trainingEpisodes: 100,
    testEpisodes: 1_000,
    fitnessProfile: 'stability',
    startProfile: 'wide',
    targetFitness: 0.925,
    maxEpisodeSteps: 500,
    maxGenerations: 100,
    evaluatedGenerations: 1,
    evolvedGenerations: 0,
    firstTargetGeneration: 0,
    stopReason: 'target-reached',
    generations: [
      {
        generation: 0,
        selectionFitness: 0.95,
        targetReached: true,
        learnerUpdates: 0,
        learnerSamples: 0,
        elapsedMs: 1,
      },
    ],
    selectionFitness: 0.95,
    inheritedTestFitness: testFitness,
    testFitness,
    testSurvivalReturn: 1,
    testV1Return: 1,
    testRandomBaselineFitness: randomBaselineFitness,
    testSurvivalRandomBaselineReturn: randomBaselineFitness,
    testV1RandomBaselineReturn: randomBaselineFitness,
    testTeacherBaselineFitness: 0.96,
    testSurvivalTeacherBaselineReturn: 1,
    testV1TeacherBaselineReturn: 1,
    testPolicySolved,
    meetsModeObjective: true,
    timeToTargetMs: 1,
    elapsedMs: 1,
  }
}
