import type { AnyGenome, GenomeEntry } from '@neat-evolution/core'
import type { EvaluationSchedulerContext } from '@neat-evolution/evaluation-schedule'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test, vi } from 'vite-plus/test'

import type { Match } from '../src/Match.ts'
import {
  ReplayTournament,
  type ReplayTournamentOptions,
} from '../src/ReplayTournament.ts'

/** A genome that only has a name. */
const genome = (name: string) => ({ name }) as unknown as AnyGenome
const nameOf = (player: AnyGenome | undefined) =>
  (player as { name: string } | undefined)?.name

const entries = (...names: string[]): GenomeEntry<AnyGenome>[] =>
  names.map((name, index) => [index % 2, index >> 1, genome(name)])

const contextOf = (seed: string): EvaluationSchedulerContext<AnyGenome> => ({
  parallelism: 1,
  evaluateIndependent: vi.fn(),
  evaluateIndependentBatch: vi.fn(),
  evaluateGroup: vi.fn(),
  rng: createRNG(seed),
})

type Play = ReplayTournamentOptions['play']

/** Whoever comes first in the alphabet wins, but only "z" wins from seat 1. */
const play: Play = (players, matches) =>
  matches.map(({ seat }) =>
    players.map((player) => {
      const name = nameOf(player) ?? ''
      if (seat === 1) return name === 'z' ? 1 : 0
      return name === 'a' ? 1 : 0.2
    })
  )

const setup = (options: Partial<ReplayTournamentOptions> = {}) => {
  const watched = vi.fn(options.play ?? play)
  const tournament = new ReplayTournament({
    seats: 2,
    matches: 20,
    ...options,
    play: watched,
  })
  const run = async (seed: string, names = ['a', 'b', 'c', 'z']) => {
    const scores = []
    for await (const score of tournament.evaluate(
      contextOf(seed),
      entries(...names)
    )) {
      scores.push(score)
    }
    return scores
  }
  const played = (generation: number): readonly Match<AnyGenome>[] =>
    watched.mock.calls[generation]?.[1] ?? []
  return { tournament, run, played }
}

describe('ReplayTournament', () => {
  test('gives every genome a fitness, under its own species and place', async () => {
    const { run } = setup()
    const scores = await run('one')
    expect(scores.map(([species, organism]) => [species, organism])).toEqual([
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ])
    expect(scores.reduce((sum, [, , fitness]) => sum + fitness, 0)).toBeCloseTo(
      4
    )
  })

  test('brings back the matches that the best genome lost, and draws the rest', async () => {
    const { run, played } = setup()
    await run('one')
    await run('two')

    // "z" is the best, and it stays behind "a" from seat 0.
    const lost = played(0).filter(({ seat }) => seat === 0)
    expect(played(1)).toHaveLength(20)
    expect(played(1).slice(0, 10)).toEqual(lost)
    const old = new Set(played(0).map(({ seed }) => seed))
    expect(played(1).filter(({ seed }) => old.has(seed))).toHaveLength(10)
  })

  test('lets earlier champions sit down as opponents', async () => {
    const { run, played } = setup()
    await run('one')
    await run('two')
    const names = (generation: number) =>
      new Set(
        played(generation)
          .flatMap(({ opponents }) => opponents)
          .map(nameOf)
      )
    expect(names(0)).toEqual(new Set([undefined]))
    expect(names(1)).toEqual(new Set([undefined, 'z']))
  })

  test('works for a game without opponents', async () => {
    const { run, played } = setup({ seats: 1 })
    await run('one')
    expect(played(0).every(({ opponents }) => opponents.length === 0)).toBe(
      true
    )
  })

  test('goes on after a restore as if it had never stopped', async () => {
    const first = setup()
    for (const seed of ['one', 'two', 'three']) await first.run(seed)

    const saved = structuredClone(first.tournament.save(nameOf as never))
    const second = setup()
    second.tournament.restore(saved, (name) => genome(name as string))
    expect(second.tournament.getChampion()).toBeUndefined()

    expect(await second.run('four')).toEqual(await first.run('four'))
    expect(second.played(0)).toEqual(first.played(3))
  })

  test('restores legacy checkpoints without championUtility cleanly', async () => {
    const first = setup({ maxChampions: 3 })
    for (const seed of ['one', 'two', 'three']) await first.run(seed)

    const saved = structuredClone(first.tournament.save(nameOf as never))
    delete saved.championUtility

    const second = setup({ maxChampions: 3 })
    second.tournament.restore(saved, (name) => genome(name as string))
    const scores = await second.run('four')
    expect(scores).toHaveLength(4)
  })

  test('nominates and archives the all-rounder while giving a rare specialist high shared credit', async () => {
    const names = [
      'allrounder',
      'specialist',
      ...Array.from({ length: 18 }, (_, i) => `avg-${i}`),
    ]
    const specialistPlay: Play = (players, matches) =>
      matches.map((_match, matchIndex) =>
        players.map((player) => {
          const name = nameOf(player) ?? ''
          if (matchIndex < 2) return name === 'specialist' ? 1 : 0
          if (name === 'specialist') return 0
          return name === 'allrounder' ? 1 : 0.9
        })
      )

    const { tournament, run, played } = setup({
      matches: 10,
      play: specialistPlay,
    })
    expect(tournament.getChampion()).toBeUndefined()

    const scores = await run('gen0', names)
    const allrounderFitness = scores[0]?.[2] ?? 0
    const specialistFitness = scores[1]?.[2] ?? 0
    // Specialist thrives in population fitness via shareCredit
    expect(specialistFitness).toBeGreaterThan(allrounderFitness * 2)
    // Champion nomination hook returns the all-rounder, NOT the brittle specialist
    expect(nameOf(tournament.getChampion())).toBe('allrounder')

    // Next generation's HoF opponents must contain the all-rounder, NOT the brittle specialist
    await run('gen1', names)
    const hofOpponents = new Set(
      played(1)
        .flatMap(({ opponents }) => opponents)
        .map(nameOf)
        .filter((name): name is string => name !== undefined)
    )
    expect(hofOpponents.has('allrounder')).toBe(true)
    expect(hofOpponents.has('specialist')).toBe(false)
  })

  test('evicts easy and redundant champions while keeping unique hard champions', async () => {
    const hofNames = ['easy', 'dup-1', 'dup-2', 'unique-hard']
    let generation = 0

    const evictionPlay: Play = (players, matches) => {
      const gen = generation++
      return matches.map(({ opponents }) => {
        const opp = nameOf(opponents[0])
        return players.map((player) => {
          const name = nameOf(player) ?? ''
          if (gen < hofNames.length) {
            return name === hofNames[gen] ? 1 : 0.5
          }
          if (opp === 'easy') return 1
          if (opp === 'dup-1' || opp === 'dup-2') {
            return name === 'p0' ? 0 : 1
          }
          if (opp === 'unique-hard') {
            return name === 'p1' || name === 'p2' ? 0 : 1
          }
          return name === 'p0' ? 1 : 0.5
        })
      })
    }

    const { run, played } = setup({
      matches: 80,
      maxChampions: 4,
      replayShare: 0,
      play: evictionPlay,
    })

    for (let g = 0; g < hofNames.length; g++) {
      await run(`seed-${g}`, hofNames)
    }

    await run('eval-1', ['p0', 'p1', 'p2', 'p3'])
    await run('eval-2', ['p0', 'p1', 'p2', 'p3'])

    const gen5Opponents = new Set(
      played(5)
        .flatMap(({ opponents }) => opponents)
        .map(nameOf)
        .filter((name): name is string => name !== undefined)
    )
    expect(gen5Opponents.has('easy')).toBe(false)
    expect(gen5Opponents.has('unique-hard')).toBe(true)

    await run('eval-3', ['p0', 'p1', 'p2', 'p3'])
    const gen6Opponents = new Set(
      played(6)
        .flatMap(({ opponents }) => opponents)
        .map(nameOf)
        .filter((name): name is string => name !== undefined)
    )
    expect(gen6Opponents.has('unique-hard')).toBe(true)
    expect(gen6Opponents.has('dup-1') && gen6Opponents.has('dup-2')).toBe(false)
  })
})
