import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'
import type { StepAgent } from '@neat-evolution/rl-core'
import type { RNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import {
  CART_POLE_V1_MAX_EPISODE_STEPS,
  CartPole,
  cartPoleTeacherAction,
} from '../src/features/cartpole/CartPole.js'
import { CartPoleEnvironment } from '../src/features/cartpole/CartPoleEnvironment.js'
import { runCartPoleBaselines } from '../src/features/cartpole/cartPoleBaselines.js'
import {
  getCartPoleOracleSupport,
  listCartPoleOracleCases,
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
    expect(unsupported).toEqual([
      { algorithm: 'CPPN', mode: 'ppo-baldwinian' },
      { algorithm: 'CPPN', mode: 'ppo-lamarckian' },
    ])
  })
})
