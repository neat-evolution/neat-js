import { describe, expect, test } from 'vite-plus/test'
import { parseDemoMatrixArgs } from '../src/features/harness/demoMatrix.ts'

describe('demo matrix CLI', () => {
  test('uses NEAT and HyperNEAT for the smoke matrix', () => {
    const args = parseDemoMatrixArgs('iris', [])
    expect(args.algorithms).toEqual(['NEAT', 'HyperNEAT'])
    expect(args.full).toBe(false)
    expect(args.strict).toBe(true)
    expect(args.runCount).toBe(1)
  })

  test('requires an explicit option to allow case failures', () => {
    expect(parseDemoMatrixArgs('cartpole', []).strict).toBe(true)
    expect(parseDemoMatrixArgs('cartpole', ['--allow-failures']).strict).toBe(
      false
    )
  })

  test('accepts ergonomic comma-separated methods', () => {
    const args = parseDemoMatrixArgs('cartpole', [
      '--full',
      '--method',
      'neat,hyperneat',
      '--runs',
      '3',
    ])
    expect(args.algorithms).toEqual(['NEAT', 'HyperNEAT'])
    expect(args.full).toBe(true)
    expect(args.runCount).toBe(3)
  })

  test('expands algorithm groups and rejects unknown options', () => {
    expect(
      parseDemoMatrixArgs('cartpole', ['--method', 'standard,indirect'])
        .algorithms
    ).toEqual(['NEAT', 'CPPN', 'HyperNEAT', 'ES-HyperNEAT', 'DES-HyperNEAT'])
    expect(() => parseDemoMatrixArgs('iris', ['--method', 'sgd'])).toThrow(
      'Unknown demo method: sgd'
    )
    expect(() => parseDemoMatrixArgs('iris', ['--mode', 'vanilla'])).toThrow(
      'Unknown iris option: --mode'
    )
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

  test('accepts CartPole workload controls', () => {
    const args = parseDemoMatrixArgs('cartpole', [
      '--episodes',
      '4',
      '--test-episodes',
      '20',
      '--fitness',
      'stability',
      '--starts',
      'wide',
    ])
    expect(args.episodes).toBe(4)
    expect(args.testEpisodes).toBe(20)
    expect(args.fitnessProfile).toBe('stability')
    expect(args.startProfile).toBe('wide')
  })
})
