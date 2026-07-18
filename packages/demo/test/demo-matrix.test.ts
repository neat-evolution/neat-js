import { describe, expect, test } from 'vitest'
import {
  DEMO_TASK_MODES,
  parseDemoMatrixArgs,
} from '../src/features/harness/demoMatrix.js'

describe('demo matrix CLI', () => {
  test('uses NEAT and HyperNEAT across the task-supported smoke matrix', () => {
    const args = parseDemoMatrixArgs('iris', [])
    expect(args.algorithms).toEqual(['NEAT', 'HyperNEAT'])
    expect(args.modes).toEqual(DEMO_TASK_MODES.iris)
    expect(args.full).toBe(false)
    expect(args.strict).toBe(true)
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
    ])
    expect(args.algorithms).toEqual(['NEAT', 'HyperNEAT'])
    expect(args.modes).toEqual(['backprop-lamarckian', 'ppo-lamarckian'])
    expect(args.full).toBe(true)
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
})
