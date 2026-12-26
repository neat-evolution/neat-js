import { Handler } from '@neat-evolution/worker-runtime'

import type { EvolutionSession, Generation } from './EvolutionSession.ts'
import {
  evolvePopulation,
  reportGeneration,
  stopPopulation,
} from './populationMessages.ts'

/** Any session, whatever its algorithm. */
type ServedSession = Pick<EvolutionSession, 'evolve' | 'stop' | 'onGeneration'>

/**
 * The last line of the file of a population worker. It lets a `PopulationWorker` on the page run these
 * sessions by name.
 */
export function servePopulations(
  sessions: Readonly<Record<string, ServedSession>>
): void {
  const handler = new Handler()
  const served = new Map(
    Object.entries(sessions).map(([name, session]) => {
      const send = (generation: Generation) =>
        handler.call(reportGeneration({ name, generation }))
      return [name, { session, reports: reportTo(send, session) }]
    })
  )
  const find = (name: string) => {
    const found = served.get(name)
    if (found != null) return found
    const names = [...served.keys()].join(', ')
    throw new Error(
      `The population worker has no session ${name}. It has: ${names}.`
    )
  }
  handler.register(evolvePopulation, async ({ name, limits }) => {
    const { session, reports } = find(name)
    try {
      return await session.evolve(limits)
    } finally {
      await reports.done()
    }
  })
  handler.register(stopPopulation, async ({ name }) => {
    await find(name).session.stop()
    return null
  })
  handler.ready()
}

/**
 * Sends each generation. While the page is busy with one, only the newest of the next ones is kept, so
 * a slow page neither slows the evolution down nor gets a long queue. An error of the page ends the run.
 */
function reportTo(
  send: (generation: Generation) => Promise<unknown>,
  session: ServedSession
) {
  let next: Generation | undefined
  let sending: Promise<void> | undefined
  let failure: { error: unknown } | undefined
  const sendAll = async () => {
    try {
      while (next != null) {
        const generation = next
        next = undefined
        await send(generation)
      }
    } catch (error) {
      failure = { error }
      void session.stop()
    }
    sending = undefined
  }
  const own = session.onGeneration
  session.onGeneration = async (generation) => {
    await own?.(generation)
    next = generation
    sending ??= sendAll()
  }
  return {
    done: async () => {
      await sending
      const failed = failure
      failure = undefined
      if (failed != null) throw failed.error
    },
  }
}
