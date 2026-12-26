import {
  type AppWorker,
  hardwareConcurrency,
  WorkerPool,
} from '@neat-evolution/worker-runtime'

export interface SharedWorkersOptions {
  /** Starts one worker whose file calls `serveWorker`. */
  createWorker: () => AppWorker
  /** How many workers to start. One less than the machine has cores by default. */
  threads?: number
}

/**
 * Workers for several sessions at once. A session gives each piece of work to a worker that is free.
 * The workers start here and live until `close()`, so making a session costs nothing.
 */
export class SharedWorkers {
  /** For the session. An app does not need it. */
  public readonly pool: WorkerPool

  constructor({ createWorker, threads }: SharedWorkersOptions) {
    this.pool = new WorkerPool({
      createWorker,
      threadCount: threads ?? Math.max(1, hardwareConcurrency - 1),
    })
  }

  /** Ends all workers. Stop the sessions first, because one that still runs fails. */
  public async close(): Promise<void> {
    await this.pool.terminate({ reason: new Error('the app closed them') })
  }
}
