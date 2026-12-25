import type { Environment } from '@neat-evolution/environment'

/** The third input is always on. A network needs it to answer anything but 0.5 to [0, 0]. */
export const cases = [
  { input: [0, 0, 1], expected: 0 },
  { input: [0, 1, 1], expected: 1 },
  { input: [1, 0, 1], expected: 1 },
  { input: [1, 1, 1], expected: 0 },
]

/** The task: learn XOR. The fitness of a perfect network is 1. */
export function createEnvironment(): Environment<null> {
  return {
    description: { inputs: 3, outputs: 1 },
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
