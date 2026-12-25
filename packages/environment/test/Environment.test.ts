import type { StaticExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vite-plus/test'

import type { Environment, EnvironmentFactory } from '../src/index.ts'

const executor: StaticExecutor = {
  forward: ([x = 0]) => [x],
  forwardBatch: () => [],
}

const createEnvironment: EnvironmentFactory<{ target: number }> = (
  options
) => ({
  description: { inputs: 1, outputs: 1 },
  isAsync: false,
  evaluate: (network) => (network.forward([1])[0] ?? 0) * options.target,
  toFactoryOptions: () => options,
})

describe('Environment', () => {
  test('needs only a description, evaluate and its options', () => {
    const environment: Environment<{ target: number }> = createEnvironment({
      target: 3,
    })

    expect(environment.evaluate(executor)).toBe(3)
  })

  test('can be built again from its own options, as a worker does', () => {
    const copy = createEnvironment(
      structuredClone(createEnvironment({ target: 2 }).toFactoryOptions())
    )

    expect(copy.evaluate(executor)).toBe(2)
  })
})
