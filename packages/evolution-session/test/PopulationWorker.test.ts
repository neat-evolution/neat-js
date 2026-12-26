import { Worker } from 'node:worker_threads'

import { Activation } from '@neat-evolution/core'
import { afterEach, describe, expect, test } from 'vite-plus/test'

import { algorithms } from '../src/algorithms.ts'
import {
  championExecutor,
  EvolutionSession,
  type Generation,
  PopulationWorker,
} from '../src/index.ts'
import { createEnvironment } from './fixtures/logic.ts'

let populations: PopulationWorker | undefined

function start(
  onGeneration?: (name: string, generation: Generation) => void
): PopulationWorker {
  populations = new PopulationWorker({
    createWorker: () =>
      new Worker(new URL('./fixtures/population.worker.ts', import.meta.url)),
    ...(onGeneration != null ? { onGeneration } : {}),
  })
  return populations
}

afterEach(async () => {
  await populations?.close()
  populations = undefined
})

describe('PopulationWorker', () => {
  test('gives the page the same networks as a session of its own', async () => {
    const last = new Map<string, Generation>()
    const page = start((name, generation) => last.set(name, generation))
    const names = ['hyperneat', 'neat', 'cppn']
    const reasons = await Promise.all(
      names.map((name) => page.evolve(name, { generations: 4 }))
    )
    expect(reasons).toEqual(['finished', 'finished', 'finished'])
    expect([...last.keys()].toSorted()).toEqual(names.toSorted())

    const alone = new EvolutionSession({
      algorithm: algorithms.NEAT,
      environment: createEnvironment({ goal: 'odd' }),
      genomeOptions: { outputActivation: Activation.Sigmoid },
      population: { populationSize: 20 },
      seed: 'NEAT odd',
    })
    await alone.evolve({ generations: 4 })
    const { number, champion, best } = last.get('neat') ?? {}
    expect(number).toBe(4)
    expect(champion).toEqual(alone.checkpoint?.champion)
    if (best == null) throw new Error('No network')
    expect(
      createEnvironment({ goal: 'odd' }).evaluate(
        championExecutor(algorithms.NEAT, best)
      )
    ).toBe(best.fitness)
  })

  test('stops one session while another runs, and goes on', async () => {
    const seen: number[] = []
    const third = Promise.withResolvers<void>()
    const page = start((name, { number }) => {
      if (name !== 'neat') return
      seen.push(number)
      if (seen.length === 3) third.resolve()
    })
    const neat = page.evolve('neat')
    const cppn = page.evolve('cppn')
    await third.promise
    await page.stop('neat')
    await expect(neat).resolves.toBe('stopped')

    const stoppedAt = seen.at(-1) ?? 0
    await expect(page.evolve('neat', { generations: 2 })).resolves.toBe(
      'finished'
    )
    expect(seen.at(-1)).toBe(stoppedAt + 2)
    await page.stop('cppn')
    await expect(cppn).resolves.toBe('stopped')
  })

  test('skips generations while the page is busy, but not the last one', async () => {
    const seen: number[] = []
    const page = start((_, { number }) => {
      seen.push(number)
      const end = performance.now() + 100
      while (performance.now() < end);
    })
    await page.evolve('neat', { generations: 60 })
    expect(seen[0]).toBe(1)
    expect(seen.length).toBeLessThan(60)
    expect(seen.at(-1)).toBe(60)
    expect(seen).toEqual(seen.toSorted((a, b) => a - b))
  })

  test('passes errors on, of a task and of the page', async () => {
    const page = start((name) => {
      if (name === 'cppn') throw new TypeError('the page broke')
    })
    await expect(page.evolve('broken')).rejects.toMatchObject({
      name: 'RangeError',
      message: 'one broke',
    })
    await expect(page.evolve('cppn')).rejects.toMatchObject({
      name: 'TypeError',
      message: 'the page broke',
    })
    await expect(page.evolve('nobody')).rejects.toThrow(
      'no session nobody. It has: hyperneat, neat, cppn, broken.'
    )
    await expect(page.evolve('neat', { generations: 1 })).resolves.toBe(
      'finished'
    )
  })

  test('close() ends a run without an error', async () => {
    const page = start()
    const run = page.evolve('neat')
    await page.close()
    await expect(run).resolves.toBe('stopped')
  })
})
