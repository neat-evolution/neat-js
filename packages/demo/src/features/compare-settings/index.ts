/**
 * Does a setting help? Trains with the defaults and with your settings, on the same seeds and with the
 * same number of evaluations, and scores the champions on examples that they did not learn from.
 *
 * Usage:
 *   yarn workspace @neat-evolution/demo compare-settings [xor|iris|sectors|sectors192|dodge] \
 *     '{"config":{"neat":{"addNodeProbability":0.2}}}' '{"population":{"populationSize":400}}' \
 *     [--seeds 12] [--evaluations 10000] [--threads 4]
 */

import { parseArgs } from 'node:util'
import { Worker } from 'node:worker_threads'

import { createRNG } from '@neat-evolution/utils'

import { resourceLimits } from '../../workers.ts'
import type { Job, JobResult, Settings } from './run.worker.ts'
import { type TaskName, tasks } from './tasks.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seeds: { type: 'string', default: '12' },
    evaluations: { type: 'string', default: '10000' },
    threads: { type: 'string', default: '4' },
  },
})
const isTask = (name: string): name is TaskName => name in tasks
const names = positionals.filter(isTask)
const chosen = positionals.filter((name) => !isTask(name))
const settings = [
  { name: 'the defaults', settings: {} },
  ...chosen.map((json) => ({ name: json, settings: JSON.parse(json) })),
] satisfies Array<{ name: string; settings: Settings }>

const runJob = (job: Job): Promise<JobResult> =>
  new Promise((resolve, reject) => {
    const file = new URL('./run.worker.ts', import.meta.url)
    const worker = new Worker(file, { workerData: job, resourceLimits })
    worker.once('message', resolve)
    worker.once('error', reject)
  })

const mean = (numbers: number[]): number =>
  numbers.reduce((sum, value) => sum + value, 0) / numbers.length

/** Where the mean would lie in 95 of 100 repeats, estimated by drawing the runs again. */
function range(numbers: number[]): [number, number] {
  const rng = createRNG('range')
  const means = Array.from({ length: 4000 }, () =>
    mean(numbers.map(() => numbers[rng.genIntRange(0, numbers.length)] ?? 0))
  ).sort((a, b) => a - b)
  return [means[100] ?? 0, means[3899] ?? 0]
}

const round = (value: number): string => value.toFixed(3)

for (const task of names.length > 0 ? names : (['xor'] as const)) {
  console.log(
    `\n${task}: ${values.seeds} seeds, ${values.evaluations} evaluations`
  )
  const results = settings.map(({ settings }) =>
    Array.from({ length: Number(values.seeds) }, (_, i) => ({
      job: {
        task,
        seed: `seed:${i + 1}`,
        settings,
        evaluations: Number(values.evaluations),
      },
      result: undefined as JobResult | undefined,
    }))
  )
  const waiting = results.flat()
  const work = async (): Promise<void> => {
    for (let next = waiting.shift(); next != null; next = waiting.shift()) {
      next.result = await runJob(next.job)
    }
  }
  await Promise.all(Array.from({ length: Number(values.threads) }, work))

  const scores = results.map((runs) =>
    runs.map((run) => run.result?.score ?? 0)
  )
  for (const [i, own] of scores.entries()) {
    const runs = results[i] ?? []
    const count = (key: 'links' | 'hiddenNodes') =>
      mean(runs.map(({ result }) => result?.[key] ?? 0)).toFixed(0)
    console.log(`\n  ${settings[i]?.name}`)
    console.log(
      `    score ${round(mean(own))}, from ${round(Math.min(...own))} to ${round(Math.max(...own))}` +
        `, with ${count('links')} links and ${count('hiddenNodes')} hidden nodes`
    )
    if (i === 0) continue
    const gains = own.map((score, run) => score - (scores[0]?.[run] ?? 0))
    const [low, high] = range(gains)
    const verdict =
      low > 0 ? 'better' : high < 0 ? 'worse' : 'no clear difference'
    console.log(
      `    ${verdict}: ${round(mean(gains))} (95% range ${round(low)} to ${round(high)})` +
        `, ahead on ${gains.filter((gain) => gain > 0).length} of ${gains.length} seeds`
    )
  }
}
