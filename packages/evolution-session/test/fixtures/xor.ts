import type { Environment } from '@neat-evolution/environment'

const cases = [
  { input: [0, 0], expected: 0 },
  { input: [0, 1], expected: 1 },
  { input: [1, 0], expected: 1 },
  { input: [1, 1], expected: 0 },
]

export interface XorOptions {
  /** Throw from this call of `evaluate` on. */
  throwAt?: number
}

/** XOR: two inputs, one output, and a fitness of 1 for a perfect network. */
export function createEnvironment(
  options: XorOptions = {}
): Environment<XorOptions> {
  let calls = 0
  const environment: Environment<XorOptions> = {
    description: { inputs: 2, outputs: 1 },
    isAsync: false,
    toFactoryOptions: () => options,
    evaluate: (executor, context) => {
      calls++
      if (options.throwAt != null && calls >= options.throwAt) {
        throw new RangeError('the task broke')
      }
      let error = 0
      for (const { input, expected } of cases) {
        error += Math.abs((executor.forward(input)[0] ?? 0) - expected)
      }
      const fitness = 1 - error / cases.length
      context?.recordTelemetry?.(executor, 'xor.fitness', fitness)
      context?.telemetry?.record('xor.fitness', fitness)
      return fitness
    },
    evaluateGroup: (executors, context) =>
      executors.map((executor) => environment.evaluate(executor, context)),
  }
  return environment
}
