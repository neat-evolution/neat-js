import { Worker } from 'node:worker_threads'

import { expect, test } from 'vite-plus/test'

import { describeRun, fullRuns } from './fixtures/fullRun.ts'

/**
 * Whole runs with fixed seeds, compared with stored results. A failure means that a seeded run now
 * gives other networks: any change to a mutation, a default, a random draw or the calculation does it.
 *
 * - You did not expect that: the change has a bug.
 * - You did: store the new results with `yarn vp test --run -u full-runs`, and say in the change file
 *   that seeded runs differ.
 */
test.each(fullRuns)(
  '%s with %s gives the stored run, with and without workers',
  async (name, which) => {
    const [local, workers] = await Promise.all([
      describeRun(name, which),
      describeRun(name, which, {
        createWorker: () =>
          new Worker(new URL('./fixtures/fullRun.worker.ts', import.meta.url)),
        threads: 2,
      }),
    ])
    expect(local).toMatchSnapshot()
    expect(workers).toEqual(local)
  },
  60_000
)
