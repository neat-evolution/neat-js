export interface ExperimentMatrixCase<Algorithm, Mode> {
  algorithm: Algorithm
  mode: Mode
}

export interface ExperimentMatrixOptions<Algorithm, Mode, Result> {
  algorithms: readonly Algorithm[]
  modes: readonly Mode[]
  run: (experiment: ExperimentMatrixCase<Algorithm, Mode>) => Promise<Result>
  failure: (
    experiment: ExperimentMatrixCase<Algorithm, Mode>,
    error: string
  ) => Result
}

/** Run a deterministic algorithm-by-mode matrix and capture case failures. */
export async function runExperimentMatrix<Algorithm, Mode, Result>(
  options: ExperimentMatrixOptions<Algorithm, Mode, Result>
): Promise<Result[]> {
  const results: Result[] = []
  for (const algorithm of options.algorithms) {
    for (const mode of options.modes) {
      const experiment = { algorithm, mode }
      try {
        results.push(await options.run(experiment))
      } catch (error) {
        results.push(options.failure(experiment, toErrorMessage(error)))
      }
    }
  }
  return results
}

export function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
