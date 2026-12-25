import type { Environment } from '@neat-evolution/environment'
import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'

/**
 * Minimal XOR environment for testing.
 * 2 inputs, 1 output. Fitness = 1 - average absolute error.
 */
const testCases = [
  { input: [0, 0], expected: 0 },
  { input: [0, 1], expected: 1 },
  { input: [1, 0], expected: 1 },
  { input: [1, 1], expected: 0 },
]

function evaluate(
  executor: StaticExecutor,
  context?: PartialEvaluationContext
): number {
  let totalError = 0
  for (const { input, expected } of testCases) {
    const output = executor.forward(input)
    totalError += Math.abs((output[0] ?? 0) - expected)
  }
  const fitness = 1 - totalError / testCases.length
  context?.recordTelemetry?.(executor, 'xor.fitness', fitness)
  return fitness
}

export function createEnvironment(): Environment<null> {
  return {
    description: { inputs: 2, outputs: 1 },
    isAsync: false,
    toFactoryOptions: () => null,
    evaluate,
    evaluateAsync: async (executor, context) => evaluate(executor, context),
    evaluateBatch: (executors, contexts) =>
      executors.map((executor, index) => evaluate(executor, contexts?.[index])),
    evaluateBatchAsync: async (executors, contexts) =>
      executors.map((executor, index) => evaluate(executor, contexts?.[index])),
    evaluateGroup: (executors, context) =>
      executors.map((executor) => evaluate(executor, context)),
    evaluateGroupAsync: async (executors, context) =>
      executors.map((executor) => evaluate(executor, context)),
  }
}
