import { describe, expect, test } from 'vitest'
import { parseDemoMatrixArgs } from '../src/features/harness/demoMatrix.js'

describe('demo matrix CLI', () => {
  test('uses NEAT and HyperNEAT across the task-supported smoke matrix', () => {
    const args = parseDemoMatrixArgs('iris', [])
    expect(args.algorithms).toEqual(['NEAT', 'HyperNEAT'])
    expect(args.modes).toEqual(['vanilla', 'backprop-lamarckian'])
    expect(args.full).toBe(false)
    expect(args.strict).toBe(true)
    expect(args.runCount).toBe(1)
  })

  test('requires an explicit option to allow supported-case failures', () => {
    expect(parseDemoMatrixArgs('asteroids', []).strict).toBe(true)
    expect(parseDemoMatrixArgs('asteroids', ['--allow-failures']).strict).toBe(
      false
    )
  })

  test('accepts ergonomic comma-separated methods and inheritance filters', () => {
    const args = parseDemoMatrixArgs('cartpole', [
      '--full',
      '--method',
      'neat,hyperneat',
      '--lamarckian',
      '--runs',
      '3',
    ])
    expect(args.algorithms).toEqual(['NEAT', 'HyperNEAT'])
    expect(args.modes).toEqual(['backprop-lamarckian', 'ppo-lamarckian'])
    expect(args.full).toBe(true)
    expect(args.runCount).toBe(3)
  })

  test('expands algorithm groups and rejects task-incoherent modes', () => {
    expect(
      parseDemoMatrixArgs('asteroids', ['--method', 'standard,indirect'])
        .algorithms
    ).toEqual(['NEAT', 'CPPN', 'HyperNEAT', 'ES-HyperNEAT', 'DES-HyperNEAT'])
    expect(() =>
      parseDemoMatrixArgs('iris', ['--mode', 'ppo-lamarckian'])
    ).toThrow('iris does not support')
  })

  test('accepts experiment profile and worker page controls', () => {
    const args = parseDemoMatrixArgs('iris', [
      '--profile',
      'paper-informed',
      '--page-size',
      '1',
      '--report',
      '.artifacts/iris.json',
    ])
    expect(args.algorithmProfile).toBe('paper-informed')
    expect(args.pageSize).toBe(1)
    expect(args.reportPath).toBe('.artifacts/iris.json')
  })

  test('accepts separate Asteroids selection, validation, and test workloads', () => {
    const args = parseDemoMatrixArgs('asteroids', [
      '--episodes',
      '4',
      '--validation-episodes',
      '8',
      '--test-episodes',
      '20',
      '--fitness',
      'development',
      '--calibrate',
    ])
    expect(args.episodes).toBe(4)
    expect(args.validationEpisodes).toBe(8)
    expect(args.testEpisodes).toBe(20)
    expect(args.fitnessProfile).toBe('development')
    expect(args.calibrate).toBe(true)
    expect(() => parseDemoMatrixArgs('iris', ['--calibrate'])).toThrow(
      'supported only by the Asteroids demo'
    )
  })

  test('selects the Asteroids PPO no-update control only without an inheritance filter', () => {
    expect(parseDemoMatrixArgs('asteroids', ['--ppo']).modes).toEqual([
      'ppo-no-update',
      'ppo-baldwinian',
      'ppo-lamarckian',
    ])
    expect(
      parseDemoMatrixArgs('asteroids', ['--ppo', '--lamarckian']).modes
    ).toEqual(['ppo-lamarckian'])
    expect(
      parseDemoMatrixArgs('asteroids', ['--mode', 'ppo-no-update']).modes
    ).toEqual(['ppo-no-update'])
    expect(() =>
      parseDemoMatrixArgs('cartpole', ['--mode', 'ppo-no-update'])
    ).toThrow('cartpole does not support')
  })

  test('parses explicit Asteroids PPO study controls', () => {
    const args = parseDemoMatrixArgs('asteroids', [
      '--study',
      'confirmation',
      '--bootstrap-samples',
      '5000',
    ])
    expect(args.studyPhase).toBe('confirmation')
    expect(args.bootstrapSamples).toBe(5_000)
    expect(() =>
      parseDemoMatrixArgs('cartpole', ['--study', 'development'])
    ).toThrow('supported only by the Asteroids demo')
  })

  test('parses Asteroids reproduction and critic ablations', () => {
    const args = parseDemoMatrixArgs('asteroids', [
      '--variation',
      'inheritance-only',
      '--value-loss-coefficient',
      '0.1',
      '--critic',
      'separate',
    ])
    expect(args.variationProfile).toBe('inheritance-only')
    expect(args.valueLossCoefficient).toBe(0.1)
    expect(args.criticArchitecture).toBe('separate-fixed-topology')
    expect(
      parseDemoMatrixArgs('asteroids', ['--critic', 'composite'])
        .criticArchitecture
    ).toBe('coevolved-composite')
    expect(() =>
      parseDemoMatrixArgs('asteroids', ['--variation', 'averaged'])
    ).toThrow('Unknown policy variation profile')
    expect(() =>
      parseDemoMatrixArgs('asteroids', ['--critic', 'paired-population'])
    ).toThrow('Asteroids critic must be shared, separate, or composite')
    expect(() =>
      parseDemoMatrixArgs('cartpole', ['--critic', 'separate'])
    ).toThrow('supported only by the Asteroids demo')
  })

  test('parses the Asteroids policy representation control', () => {
    expect(
      parseDemoMatrixArgs('asteroids', ['--observation', 'compare'])
        .observationProfile
    ).toBe('compare')
    expect(() =>
      parseDemoMatrixArgs('cartpole', ['--observation', 'complete'])
    ).toThrow('supported only by the Asteroids demo')
    expect(() =>
      parseDemoMatrixArgs('asteroids', ['--observation', 'difficulty-3'])
    ).toThrow('legacy, complete, or compare')
  })
})
