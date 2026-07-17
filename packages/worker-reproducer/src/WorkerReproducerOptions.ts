import { hardwareConcurrency } from '@neat-evolution/worker-runtime'

export interface WorkerReproducerOptions {
  /** path to module that exports algorithm; Required on web for vite compatibility */
  algorithmModuleSpecifier?: string
  /** os.cpus() */
  threadCount: number
  /** Optional override for automatic population/thread-based page sizing. */
  mutationPageSize?: number
  /** @deprecated Reproduction randomness is supplied per reproduce call. */
  randomSeed?: string
  enableCustomState?: boolean
  /**
   * URL to the worker script. Required for Vite compatibility.
   * In Vite, import with: import workerUrl from '@neat-evolution/worker-reproducer/workerReproducerScript?worker&url'
   */
  workerScriptUrl?: URL | string
  /** Enable verbose logging */
  verbose?: boolean
  /** Finite deadline applied to worker RPC. Defaults to 60 seconds. */
  callTimeoutMs?: number
  /** Deadline for every worker to report ready. Defaults to 30 seconds. */
  startupTimeoutMs?: number
  /** Deadline for graceful shutdown before cancellation. Defaults to 30 seconds. */
  shutdownTimeoutMs?: number
  /** Cancels active reproduction and quarantines its worker. */
  signal?: AbortSignal
}

export type WorkerReproducerThreadOptions = Pick<
  WorkerReproducerOptions,
  'enableCustomState'
>

export const defaultWorkerReproducerOptions: WorkerReproducerOptions = {
  threadCount: Math.max(1, hardwareConcurrency - 1),
  enableCustomState: false,
}
