import { Worker } from 'node:worker_threads'

import { Activation } from '@neat-evolution/core'
import { afterEach, describe, expect, test } from 'vite-plus/test'

import { type AlgorithmName, algorithms } from '../src/algorithms.ts'
import {
  EvolutionSession,
  type EvolutionSessionOptions,
  SharedWorkers,
} from '../src/index.ts'
import { createEnvironment, type LogicOptions } from './fixtures/logic.ts'

let workers: SharedWorkers | undefined

function share(threads: number): SharedWorkers {
  workers = new SharedWorkers({
    createWorker: () =>
      new Worker(new URL('./fixtures/logic.worker.ts', import.meta.url)),
    threads,
  })
  return workers
}

afterEach(async () => {
  await workers?.close()
  workers = undefined
})

type Settings = [AlgorithmName, LogicOptions, Partial<EvolutionSessionOptions>?]

const createSession = ([algorithm, task, options]: Settings) =>
  new EvolutionSession({
    algorithm: algorithms[algorithm],
    environment: createEnvironment(task),
    genomeOptions: { outputActivation: Activation.Sigmoid },
    population: { populationSize: 20 },
    seed: `${algorithm} ${task.goal}`,
    ...options,
  })

const three: Settings[] = [
  ['HyperNEAT', { goal: 'majority' }],
  ['NEAT', { goal: 'odd' }],
  ['CPPN', { goal: 'one' }],
]

/** These two are slow. */
const small: Partial<EvolutionSessionOptions> = {
  config: { neat: { initialMutations: 10 } } as never,
  population: { populationSize: 8 },
}

/** What a session makes on its own, in this thread. */
async function runAlone(settings: Settings, generations: number) {
  const session = createSession(settings)
  await session.evolve({ generations })
  return session.checkpoint
}

describe('sessions that share workers', () => {
  // DES-HyperNEAT asks the calling thread for things while it breeds.
  test.each([
    ['three workers', 3, three],
    ['one worker', 1, three],
    [
      'the same algorithm twice',
      2,
      [
        ['DES-HyperNEAT', { goal: 'majority' }, small],
        ['DES-HyperNEAT', { goal: 'odd' }, small],
        ['ES-HyperNEAT', { goal: 'odd' }, small],
      ],
    ],
  ] satisfies Array<[string, number, Settings[]]>)(
    'make the networks that each makes alone, on %s',
    async (_, threads, all) => {
      const shared = share(threads)
      const sessions = all.map(([name, task, options]) =>
        createSession([name, task, { ...options, workers: shared }])
      )
      await Promise.all(
        sessions.map((session) => session.evolve({ generations: 5 }))
      )
      for (const [index, settings] of all.entries()) {
        const alone = await runAlone(settings, 5)
        expect(sessions[index]?.checkpoint).toEqual(alone)
      }
    },
    60_000
  )

  test('stops one in the middle of a generation, and lets it go on later', async () => {
    const shared = share(2)
    const [stopped, ...others] = three.map(([name, task]) =>
      createSession([name, { ...task, busyMs: 1 }, { workers: shared }])
    )
    if (stopped == null) throw new Error('No session')
    const runs = others.map((session) => session.evolve({ generations: 12 }))
    const run = stopped.evolve()
    // The workers have to start first, which takes a while on a busy machine.
    await expect
      .poll(() => stopped.checkpoint?.generation, { timeout: 30_000 })
      .toBeGreaterThan(1)
    await stopped.stop()
    await expect(run).resolves.toBe('stopped')

    const done = stopped.checkpoint?.generation ?? 0
    await stopped.evolve({ generations: 3 })
    await expect(Promise.all(runs)).resolves.toEqual(['finished', 'finished'])

    const lengths = [done + 3, 12, 12]
    for (const [index, session] of [stopped, ...others].entries()) {
      const [name, task] = three[index] ?? ['NEAT', { goal: 'one' }]
      const alone = await runAlone(
        [name, { ...task, busyMs: 1 }],
        lengths[index] ?? 0
      )
      expect(session.checkpoint).toEqual(alone)
    }
  }, 60_000)

  test('an error in one task leaves the others alone', async () => {
    const shared = share(2)
    const good = createSession(['NEAT', { goal: 'odd' }, { workers: shared }])
    const bad = createSession([
      'CPPN',
      { goal: 'one', throwAt: 25 },
      { workers: shared },
    ])
    const run = good.evolve({ generations: 10 })
    await expect(bad.evolve()).rejects.toMatchObject({
      name: 'RangeError',
      message: 'one broke',
    })
    await expect(run).resolves.toBe('finished')
    expect(good.checkpoint).toEqual(
      await runAlone(['NEAT', { goal: 'odd' }], 10)
    )
  })

  test('a worker that dies ends all of them, and says so', async () => {
    const shared = share(2)
    const good = createSession(['NEAT', { goal: 'odd' }, { workers: shared }])
    const deadly = createSession([
      'NEAT',
      { goal: 'one', exitAt: 25 },
      { workers: shared },
    ])
    const runs = await Promise.allSettled([good.evolve(), deadly.evolve()])
    for (const run of runs) {
      expect(run).toMatchObject({
        status: 'rejected',
        reason: {
          name: 'WorkerFailedError',
          message: expect.stringMatching(
            /^Worker \d failed: it exited with code 3$/
          ),
        },
      })
    }
    await expect(good.evolve()).rejects.toThrow('exited with code 3')
  })

  test('sessions come and go while others run', async () => {
    const shared = share(2)
    const long = createSession(['NEAT', { goal: 'odd' }, { workers: shared }])
    const run = long.evolve()
    for (const [name, task] of [...three, ...three]) {
      const visitor = createSession([name, task, { workers: shared }])
      await visitor.evolve({ generations: 2 })
      expect(visitor.checkpoint).toEqual(await runAlone([name, task], 2))
    }
    await long.stop()
    await expect(run).resolves.toBe('stopped')
    await expect
      .poll(() => shared.pool.getAvailableWorkers(), { timeout: 4000 })
      .toHaveLength(2)
  })

  test('closing the workers fails a session that still runs', async () => {
    const shared = share(1)
    const run = createSession([
      'NEAT',
      { goal: 'odd' },
      { workers: shared },
    ]).evolve()
    const failure = run.catch((error: unknown) => String(error))
    await shared.close()
    expect(await failure).toContain('the app closed them')
  })

  test('takes either shared workers or its own', () => {
    expect(() =>
      createSession([
        'NEAT',
        { goal: 'odd' },
        {
          workers: share(1),
          createWorker: () => {
            throw new Error('not used')
          },
        },
      ])
    ).toThrow('either `workers` or `createWorker`')
  })
})
