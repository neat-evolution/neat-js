import type { Environment } from '@neat-evolution/environment'

const goals = {
  /** More than half of the inputs are on. */
  majority: (on: number) => on > 1,
  /** An odd number of inputs is on. */
  odd: (on: number) => on % 2 === 1,
  /** Exactly one input is on. */
  one: (on: number) => on === 1,
}

export interface LogicOptions {
  goal: keyof typeof goals
  /** Throw from this call of `evaluate` on. */
  throwAt?: number
  /** Close the worker at this call. */
  exitAt?: number
  /** Compute for this long in each call. */
  busyMs?: number
}

/** Three tasks with the same inputs. One worker file serves all of them. */
export function createEnvironment(
  options: LogicOptions
): Environment<LogicOptions> {
  let calls = 0
  const { goal, throwAt = Infinity, exitAt = Infinity, busyMs = 0 } = options
  return {
    description: { inputs: 3, outputs: 1 },
    isAsync: false,
    toFactoryOptions: () => options,
    evaluate: (executor) => {
      calls++
      if (calls >= throwAt) throw new RangeError(`${goal} broke`)
      if (calls >= exitAt) process.exit(3)
      const end = performance.now() + busyMs
      while (performance.now() < end);
      let error = 0
      for (let bits = 0; bits < 8; bits++) {
        const input = [bits & 1, (bits >> 1) & 1, (bits >> 2) & 1]
        const on = input.filter(Boolean).length
        const expected = goals[goal](on) ? 1 : 0
        error += ((executor.forward(input)[0] ?? 0) - expected) ** 2
      }
      return 1 - error / 8
    },
  }
}
