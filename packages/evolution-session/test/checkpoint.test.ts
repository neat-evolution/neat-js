import { readFileSync } from 'node:fs'

import { Activation } from '@neat-evolution/core'
import { HyperNEATAlgorithm } from '@neat-evolution/hyperneat'
import { NEATAlgorithm } from '@neat-evolution/neat'
import { afterEach, describe, expect, test, vi } from 'vite-plus/test'

import { sealCheckpoint } from '../src/checkpoint.ts'
import { type EvolutionCheckpoint, EvolutionSession } from '../src/index.ts'
import { createEnvironment } from './fixtures/xor.ts'

const settings = {
  environment: createEnvironment(),
  population: { populationSize: 10 },
  seed: 'test',
}

const createSession = (checkpoint: unknown) =>
  new EvolutionSession({ ...settings, algorithm: NEATAlgorithm, checkpoint })

/** A checkpoint of the second generation, as it comes back from storage. */
async function createCheckpoint(): Promise<EvolutionCheckpoint> {
  const session = createSession(undefined)
  await session.evolve({ generations: 2 })
  return JSON.parse(JSON.stringify(session.checkpoint))
}

/** The session must start again from generation 1, as if nothing had been stored. */
async function expectFreshRun(session: EvolutionSession<never>) {
  expect(session.checkpoint).toBeUndefined()
  await session.evolve({ generations: 1 })
  const fresh = createSession(undefined)
  await fresh.evolve({ generations: 1 })
  expect(session.checkpoint).toEqual(fresh.checkpoint)
}

describe('a stored checkpoint', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

  afterEach(() => {
    warn.mockClear()
  })

  test('is used when it is complete', async () => {
    const session = createSession(await createCheckpoint())

    expect(session.ignoredCheckpoint).toBeUndefined()
    expect(session.checkpoint?.generation).toBe(2)
  })

  test.each([null, undefined])('may be missing: %s', async (nothing) => {
    const session = createSession(nothing)

    expect(session.ignoredCheckpoint).toBeUndefined()
    await expectFreshRun(session as never)
  })

  test('of version 1 is ignored', async () => {
    const old: unknown = JSON.parse(
      readFileSync(
        new URL('./fixtures/checkpoint-v1.json', import.meta.url),
        'utf8'
      )
    )
    const session = createSession(old)

    expect(session.ignoredCheckpoint).toEqual({
      reason: 'version',
      message: 'The checkpoint has version 1. This release reads version 3.',
    })
    expect(warn).not.toHaveBeenCalled()
    await expectFreshRun(session as never)
  })

  test('of a release without heroes goes on, and gets heroes', async () => {
    const old: unknown = JSON.parse(
      readFileSync(
        new URL('./fixtures/checkpoint-before-heroes.json', import.meta.url),
        'utf8'
      )
    )
    const session = new EvolutionSession({
      algorithm: NEATAlgorithm,
      environment: createEnvironment(),
      population: { populationSize: 10, heroes: 2 },
      checkpoint: old,
    })
    expect(session.ignoredCheckpoint).toBeUndefined()

    await session.evolve({ generations: 2 })
    expect(session.checkpoint?.generation).toBe(4)
    // XOR has no luck, so only the best network is copied.
    expect(session.checkpoint?.heroes).toHaveLength(1)
    const { populationOptions } = session.checkpoint?.population ?? {}
    expect(populationOptions).toMatchObject({ populationSize: 6, heroes: 2 })
  })

  test('with genomes of another version is ignored', async () => {
    const old = await createCheckpoint()
    old.champion.genome.version = 0
    const session = createSession(sealCheckpoint(old))

    expect(session.ignoredCheckpoint).toEqual({
      reason: 'version',
      message: 'The saved genome has version 0. This release reads version 1.',
    })
    expect(warn).not.toHaveBeenCalled()
    await expectFreshRun(session as never)
  })

  test.each<[string, (checkpoint: EvolutionCheckpoint) => unknown]>([
    ['a string', (checkpoint) => JSON.stringify(checkpoint)],
    ['a number', () => 7],
    ['an empty object', () => ({})],
    ['a list', () => [1, 2]],
    ['an object with only a version', () => ({ version: 3 })],
    [
      'a truncated object',
      ({ version, algorithm, environment, checksum }) => ({
        version,
        algorithm,
        environment,
        checksum,
      }),
    ],
    [
      'one with a population that lost its species',
      (checkpoint) => {
        checkpoint.population.factoryOptions.species.length = 0
        return checkpoint
      },
    ],
    [
      'one with a loop',
      (checkpoint) => ({ ...checkpoint, population: globalThis }),
    ],
  ])('that is damaged is ignored: %s', async (_, damage) => {
    const session = createSession(damage(await createCheckpoint()))

    expect(session.ignoredCheckpoint?.reason).toBe('damaged')
    expect(warn).not.toHaveBeenCalled()
    await expectFreshRun(session as never)
  })

  test('of another algorithm is ignored with a warning', async () => {
    const other = new EvolutionSession({
      ...settings,
      algorithm: HyperNEATAlgorithm,
      genomeOptions: { outputActivation: Activation.Sigmoid },
    })
    await other.evolve({ generations: 1 })
    const session = createSession(other.checkpoint)

    expect(session.ignoredCheckpoint?.reason).toBe('algorithm')
    expect(session.ignoredCheckpoint?.message).toContain(
      'made by hyperneat, but this session uses neat'
    )
    expect(warn).toHaveBeenCalledTimes(1)
    await expectFreshRun(session as never)
  })

  test('of an environment with another size is ignored', async () => {
    const checkpoint = await createCheckpoint()
    const session = new EvolutionSession({
      ...settings,
      algorithm: NEATAlgorithm,
      environment: {
        ...settings.environment,
        description: { inputs: 3, outputs: 1 },
      },
      checkpoint,
    })

    expect(session.ignoredCheckpoint).toEqual({
      reason: 'environment',
      message:
        'The checkpoint was made for 2 inputs and 1 outputs. This environment has 3 and 1.',
    })
  })
})
