import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { Activation } from '@neat-evolution/core'

import { algorithms } from '../../src/algorithms.ts'
import { GENOME_VERSION } from '../../src/champion.ts'
import {
  type Champion,
  championExecutor,
  EvolutionSession,
} from '../../src/index.ts'
import { createEnvironment } from './xor.ts'

/** What the champion of each algorithm answered when it was saved. */
export type SavedChampions = Record<
  string,
  { champion: Champion; answers: number[] }
>

/** Also one between the cases of XOR, where a small change of a curve shows. */
export const questions = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
  [0.3, -0.7],
]

export const championsFile = fileURLToPath(
  new URL(`./champions-v${GENOME_VERSION}.json`, import.meta.url)
)

// Run this file after raising GENOME_VERSION, and delete the champions of the old version.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const saved: SavedChampions = {}
  for (const [name, algorithm] of Object.entries(algorithms)) {
    const session = new EvolutionSession({
      algorithm,
      environment: createEnvironment(),
      genomeOptions: { outputActivation: Activation.Sigmoid },
      population: { populationSize: 20 },
      seed: 'champion',
    })
    await session.evolve({ generations: 5 })
    const champion = session.checkpoint?.best
    if (champion == null) throw new Error('No champion')
    const network = championExecutor(algorithm, champion)
    const answers = questions.map((question) => network.forward(question)[0])
    saved[name] = { champion, answers: answers.map(Number) }
  }
  writeFileSync(championsFile, `${JSON.stringify(saved, null, 2)}\n`)
}
