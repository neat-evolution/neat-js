import { Worker } from 'node:worker_threads'

export const createDatasetWorker = (): Worker =>
  new Worker(new URL('./dataset.worker.ts', import.meta.url))

export const createCartPoleWorker = (): Worker =>
  new Worker(new URL('./cartpole.worker.ts', import.meta.url))
