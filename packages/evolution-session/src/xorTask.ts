import type { Environment } from '@neat-evolution/environment'
import type {
  EnvironmentRuntimeOptions,
  PartialEvaluationContext,
} from '@neat-evolution/evaluation-runtime'
import {
  isTrainableExecutor,
  type StaticExecutor,
} from '@neat-evolution/executor'

export interface XOREnvironmentOptions {
  training: 'baldwinian' | 'lamarckian'
  learningRate?: number
}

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
  context?: PartialEvaluationContext,
  options?: XOREnvironmentOptions | null
): number {
  let totalError = 0
  for (const { input, expected } of testCases) {
    const output = executor.forward(input)
    const error = (output[0] ?? 0) - expected
    totalError += Math.abs(error)
  }
  if (options != null) {
    if (!isTrainableExecutor(executor)) {
      throw new Error('XOR training requires a trainable executor')
    }
    // This environment is also the transaction-routing fixture. A fixed,
    // non-zero probe gradient guarantees that every trainable algorithm emits
    // an observable writeback; symmetric XOR gradients can cancel exactly for
    // an unconnected initial genome.
    executor.backward(new Float64Array([1]), options.learningRate ?? 1e-3)
  }
  if (options?.training === 'lamarckian') {
    context?.scheduleWriteback?.(executor)
  }
  if (options != null) {
    context?.recordTelemetry?.(executor, 'xor.training', options.training)
  }
  return 1 - totalError / testCases.length
}

export function createEnvironment(
  factoryOptions: XOREnvironmentOptions | null,
  _runtimeOptions?: EnvironmentRuntimeOptions
): Environment<XOREnvironmentOptions | null> {
  return {
    description: { inputs: 2, outputs: 1 },
    isAsync: false,
    toFactoryOptions: () => factoryOptions,
    evaluate: (executor, context) =>
      evaluate(executor, context, factoryOptions),
    evaluateAsync: async (executor, context) =>
      evaluate(executor, context, factoryOptions),
    evaluateBatch: (executors, contexts) =>
      executors.map((executor, index) =>
        evaluate(executor, contexts?.[index], factoryOptions)
      ),
    evaluateBatchAsync: async (executors, contexts) =>
      executors.map((executor, index) =>
        evaluate(executor, contexts?.[index], factoryOptions)
      ),
    evaluateGroup: (executors, context) =>
      executors.map((executor) => evaluate(executor, context, factoryOptions)),
    evaluateGroupAsync: async (executors, context) =>
      executors.map((executor) => evaluate(executor, context, factoryOptions)),
  }
}
