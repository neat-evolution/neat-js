import { readFileSync } from 'node:fs'

import { NEATAlgorithm } from '@neat-evolution/neat'
import { describe, expect, test } from 'vite-plus/test'

import { type AlgorithmName, algorithms } from '../src/algorithms.ts'
import { GENOME_VERSION } from '../src/champion.ts'
import { championExecutor, EvolutionSession } from '../src/index.ts'
import {
  championsFile,
  questions,
  type SavedChampions,
} from './fixtures/saveChampions.ts'
import { createEnvironment } from './fixtures/xor.ts'

const saved: SavedChampions = JSON.parse(readFileSync(championsFile, 'utf8'))
const names = Object.keys(algorithms) as AlgorithmName[]

const load = (name: AlgorithmName) => {
  const entry = saved[name]
  if (entry == null) throw new Error(`No saved champion of ${name}`)
  return structuredClone(entry)
}

describe('a champion from storage', () => {
  // When this fails, saved networks have changed. Raise GENOME_VERSION, or undo the change.
  test.each(names)('of %s answers as it did when it was saved', (name) => {
    const { champion, answers } = load(name)
    const network = championExecutor(algorithms[name], champion)

    for (const [index, question] of questions.entries()) {
      expect(network.forward(question)[0]).toBeCloseTo(
        answers[index] ?? Number.NaN,
        10
      )
    }
  })

  test('says which version saved it', async () => {
    const session = new EvolutionSession({
      algorithm: NEATAlgorithm,
      environment: createEnvironment(),
      population: { populationSize: 10 },
    })
    await session.evolve({ generations: 1 })

    const checkpoint = session.checkpoint
    expect(checkpoint?.champion.genome.version).toBe(GENOME_VERSION)
    expect(checkpoint?.best.genome.version).toBe(GENOME_VERSION)
  })

  test.each([
    ['a newer version', GENOME_VERSION + 1, `version ${GENOME_VERSION + 1}`],
    ['before versions existed', undefined, 'no version'],
  ])('is refused when it is from %s', (_from, version, found) => {
    const { champion } = load('NEAT')
    Object.assign(champion.genome, { version })

    // Through JSON, as in storage, so that `undefined` is really missing.
    expect(() =>
      championExecutor(NEATAlgorithm, JSON.parse(JSON.stringify(champion)))
    ).toThrow(
      `The saved genome has ${found}. This release reads version ${GENOME_VERSION}. Evolve a new one.`
    )
  })
})
