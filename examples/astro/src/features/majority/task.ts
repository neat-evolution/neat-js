import type { Environment } from '@neat-evolution/environment'

/** Three inputs: is more than half of them on? */
const cases = [0, 1, 2, 3, 4, 5, 6, 7].map((bits) => {
  const votes = [bits & 1, (bits >> 1) & 1, (bits >> 2) & 1]
  const expected = votes.filter(Boolean).length > 1 ? 1 : 0
  return { input: [...votes, 1], expected }
})

export function createEnvironment(): Environment<null> {
  return {
    description: { inputs: 4, outputs: 1 },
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
