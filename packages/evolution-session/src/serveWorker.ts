import type { AnyErasedAlgorithm } from '@neat-evolution/core'
import type { EnvironmentFactory } from '@neat-evolution/environment'
import { Handler } from '@neat-evolution/worker-runtime'

import { registerWorker } from './startWorker.ts'

export interface WorkerParts<EFO> {
  /** The algorithms that sessions may use with this worker file. */
  algorithms: readonly AnyErasedAlgorithm[]
  /** Makes the environment again from what its `toFactoryOptions()` returned. */
  createEnvironment: EnvironmentFactory<EFO>
}

/** The whole body of an app's worker file. */
export function serveWorker<EFO>(parts: WorkerParts<EFO>): void {
  const handler = new Handler()
  registerWorker(handler, parts.algorithms, (options) =>
    parts.createEnvironment(options as EFO)
  )
  handler.ready()
}
