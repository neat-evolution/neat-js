import { type ResourceLimits, Worker } from 'node:worker_threads'

/** Without it, V8 lets each worker fill 128 MB with new objects before it cleans up. */
export const resourceLimits: ResourceLimits = { maxYoungGenerationSizeMb: 12 }

export const createDatasetWorker = (): Worker =>
  new Worker(new URL('./dataset.worker.ts', import.meta.url), {
    resourceLimits,
  })

export const createCartPoleWorker = (): Worker =>
  new Worker(new URL('./cartpole.worker.ts', import.meta.url), {
    resourceLimits,
  })
