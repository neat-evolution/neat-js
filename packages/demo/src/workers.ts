import { Worker } from 'node:worker_threads'

// The tests run this source file, but a worker needs the built one. The package name leads to it.

export const createDatasetWorker = (): Worker =>
  new Worker(
    new URL(import.meta.resolve('@neat-evolution/demo/dataset-worker'))
  )

export const createCartPoleWorker = (): Worker =>
  new Worker(
    new URL(import.meta.resolve('@neat-evolution/demo/cartpole-worker'))
  )
