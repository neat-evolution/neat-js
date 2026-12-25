import type {
  PartialEvaluationContext,
  StepAgent,
} from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'
import { createRNG, type RNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'
import {
  CART_POLE_V1_MAX_EPISODE_STEPS,
  CartPole,
  cartPoleExpertAction,
  cartPoleFitnessReward,
} from '../src/features/cartpole/CartPole.ts'
import {
  CART_POLE_ACCEPTANCE_MAXIMUM_MEAN_GENERATION,
  CART_POLE_ACCEPTANCE_MINIMUM_RANDOM_MARGIN,
  summarizeCartPoleAcceptance,
} from '../src/features/cartpole/cartPoleAcceptance.ts'
import { runCartPoleBaselines } from '../src/features/cartpole/cartPoleBaselines.ts'
import { CartPoleEnvironment } from '../src/features/cartpole/CartPoleEnvironment.ts'
import {
  type CartPoleOracleCompletedResult,
  runCartPoleOracleCase,
} from '../src/features/cartpole/cartPoleOracle.ts'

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

  test('runs the full StepAgent lifecycle', () => {
    const environment = new CartPoleEnvironment({
      episodes: 3,
      maxEpisodeSteps: 32,
      seed: 'cartpole-lifecycle-test',
    })
    let steps = 0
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
        const action = cartPoleExpertAction(observation)
        actionValues[0] = action === 0 ? 1 : 0
        actionValues[1] = action === 1 ? 1 : 0
        return actionValues
      },
      completeStep() {
        steps++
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
    expect(steps).toBe(96)
    expect(telemetry.get('cartpole.episodeReturns')).toEqual([32, 32, 32])
    expect(telemetry.get('cartpole.meanReturn')).toBe(32)
    expect(telemetry.get('cartpole.terminationRate')).toBe(0)
  })

  test('gives networks the speeds through tanh, because they have no limit', () => {
    const simulator = new CartPole(1)
    const [position, speed, angle, angularSpeed] = simulator.reset(
      createRNG('large speeds:episode:0'),
      'wide'
    )
    const read: number[][] = []
    const executor = {
      forward: (inputs: Float64Array) => {
        read.push(Array.from(inputs))
        return new Float64Array([1, 0])
      },
      forwardBatch: () => [],
    } as StaticExecutor
    new CartPoleEnvironment({
      episodes: 1,
      maxEpisodeSteps: 1,
      seed: 'large speeds',
      startProfile: 'wide',
    }).evaluate(executor)
    expect(read).toEqual([
      [
        position,
        Math.tanh(speed ?? NaN),
        angle,
        Math.tanh(angularSpeed ?? NaN),
      ],
    ])
  })

  test('pins useful random and expert baselines', () => {
    const baselines = runCartPoleBaselines({
      episodes: 32,
      seed: 'cartpole-baseline-test',
    })
    expect(baselines.randomMeanReturn).toBeGreaterThan(10)
    expect(baselines.randomMeanReturn).toBeLessThan(100)
    expect(baselines.expertMeanReturn).toBe(CART_POLE_V1_MAX_EPISODE_STEPS)
  })

  test('runs ordinary multi-generation NEAT reproduction', async () => {
    const result = await runCartPoleOracleCase({
      algorithm: 'NEAT',
      seed: 'project-27:ordinary-reproduction',
      iterations: 2,
      populationSize: 8,
      episodes: 2,
      testEpisodes: 2,
      maxEpisodeSteps: 16,
      threadCount: 1,
      stopOnTarget: false,
    })

    expect(result.generations.map(({ generation }) => generation)).toEqual([
      0, 1, 2,
    ])
    expect(Number.isFinite(result.testFitness)).toBe(true)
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

    const slow = passing.map((result) => ({
      ...result,
      firstTargetGeneration: CART_POLE_ACCEPTANCE_MAXIMUM_MEAN_GENERATION + 1,
    }))
    expect(summarizeCartPoleAcceptance(slow).passed).toBe(false)
  })
})

function createCompletedOracleResult(
  seed: string,
  testFitness: number
): CartPoleOracleCompletedResult {
  const randomBaselineFitness = 0.02
  const testSolved = testFitness >= 0.9
  return {
    algorithm: 'NEAT',
    seed,
    status: 'completed',
    populationSize: 100,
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
        elapsedMs: 1,
      },
    ],
    selectionFitness: 0.95,
    testFitness,
    testSurvivalReturn: 1,
    testV1Return: 1,
    testRandomBaselineFitness: randomBaselineFitness,
    testSurvivalRandomBaselineReturn: randomBaselineFitness,
    testV1RandomBaselineReturn: randomBaselineFitness,
    testExpertBaselineFitness: 0.96,
    testSurvivalExpertBaselineReturn: 1,
    testV1ExpertBaselineReturn: 1,
    testSolved,
    reachedTarget: true,
    timeToTargetMs: 1,
    elapsedMs: 1,
  }
}
