import {
  type AppWorker,
  Dispatcher,
  type WorkerMessage,
  WorkerPool,
} from '@neat-evolution/worker-runtime'

import type {
  EvolveLimits,
  Generation,
  StopReason,
} from './EvolutionSession.ts'
import {
  evolvePopulation,
  reportGeneration,
  stopPopulation,
} from './populationMessages.ts'

export interface PopulationWorkerOptions<Name extends string = string> {
  /** Starts the worker whose file calls `servePopulations`. */
  createWorker: () => AppWorker
  /** Called with each generation. When this thread is busy, it gets only the newest one. */
  onGeneration?: (name: Name, generation: Generation) => void
}

/**
 * Sessions that run in a worker, seen from the page. The page stays free, because that worker holds
 * the populations and starts the workers that do the work.
 */
export class PopulationWorker<Name extends string = string> {
  private readonly pool: WorkerPool
  private readonly dispatcher: Dispatcher
  private closing = false

  constructor({ createWorker, onGeneration }: PopulationWorkerOptions<Name>) {
    this.pool = new WorkerPool({ createWorker, threadCount: 1 })
    this.dispatcher = new Dispatcher(this.pool)
    this.dispatcher.addMessageHandler(reportGeneration, ({ payload }) => {
      onGeneration?.(payload.name as Name, payload.generation)
      return null
    })
  }

  /** The same as `evolve()` of that session. */
  public async evolve(name: Name, limits?: EvolveLimits): Promise<StopReason> {
    try {
      return await this.call(evolvePopulation({ name, limits }))
    } catch (error) {
      if (this.closing) return 'stopped'
      throw error
    }
  }

  /** The same as `stop()` of that session. */
  public async stop(name: Name): Promise<void> {
    await this.call(stopPopulation({ name }))
  }

  /** Ends the worker, and with it all sessions and their workers. */
  public async close(): Promise<void> {
    this.closing = true
    await this.dispatcher.terminate()
  }

  /** Not `dispatcher.call`, which would let `stop()` wait for the end of `evolve()`. */
  private async call<R>(message: WorkerMessage<unknown, R>): Promise<R> {
    await this.pool.ready()
    const [worker] = this.pool.getWorkers()
    if (worker == null) throw new Error('The population worker did not start')
    return await this.dispatcher.callOnWorker(worker, message)
  }
}
