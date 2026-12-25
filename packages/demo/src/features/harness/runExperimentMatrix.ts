export interface ExperimentMatrixOptions<Algorithm, Result> {
  algorithms: readonly Algorithm[]
  run: (algorithm: Algorithm) => Promise<Result>
  failure: (algorithm: Algorithm, error: string) => Result
}

/** Run one case per algorithm, in order, and capture case failures. */
export async function runExperimentMatrix<Algorithm, Result>(
  options: ExperimentMatrixOptions<Algorithm, Result>
): Promise<Result[]> {
  const results: Result[] = []
  for (const algorithm of options.algorithms) {
    try {
      results.push(await options.run(algorithm))
    } catch (error) {
      results.push(options.failure(algorithm, toErrorMessage(error)))
    }
  }
  return results
}

export function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
