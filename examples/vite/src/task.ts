import type { Environment } from '@neat-evolution/environment'

export const cases = [
  { input: [0, 0], expected: 0 },
  { input: [0, 1], expected: 1 },
  { input: [1, 0], expected: 1 },
  { input: [1, 1], expected: 0 },
]

/** The task: learn XOR. The fitness of a perfect network is 1. */
export function createEnvironment(): Environment<null> {
  return {
    description: { inputs: 2, outputs: 1 },
    isAsync: false,
    toFactoryOptions: () => null,
    evaluate: (executor) => {
      let error = 0
      for (const { input, expected } of cases) {
        error += ((executor.forward(input)[0] ?? 0) - expected) ** 2
      }
      return 1 - error / cases.length
    },
  }
}
