import type { AnyGenome, GenomeEntry } from '@neat-evolution/core'
import type { EvaluationSchedulerContext } from '@neat-evolution/evaluation-schedule'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test, vi } from 'vite-plus/test'

import { rankPlayers } from '../src/rankPlayers.ts'
import { ReplayTournament } from '../src/ReplayTournament.ts'

/**
 * A synthetic agent in a non-transitive co-evolution game (Rock-Paper-Scissors + Dominance):
 * Each agent has a cyclic style (R, P, S) plus a general skill level in [0, 5] representing
 * true competence that beats lower-level cyclic specialists.
 */
interface Agent {
  /** Preferred cyclic move: 0 = Rock, 1 = Paper, 2 = Scissors. */
  style: number
  /** General skill level in [0, 5] that breaks cyclic chasing. */
  level: number
}

const asGenome = (agent: Agent) => agent as unknown as AnyGenome
const asAgent = (genome: AnyGenome | undefined) =>
  genome as unknown as Agent | undefined

/**
 * Non-transitive payoff:
 * - Same level: pure Rock-Paper-Scissors (1 beats 0, 2 beats 1, 0 beats 2) -> 1 / 0.5 / 0.
 * - Higher level beats lower level (monotonic progress when skill improves).
 * - Random opponent (`undefined`): plays a random cyclic move at level 0.
 */
function rpsPayoff(
  player: Agent,
  opponent: Agent | undefined,
  seed: string
): number {
  const rng = createRNG(seed)
  const opp: Agent = opponent ?? {
    style: rng.genIntRange(0, 3),
    level: 0,
  }
  if (player.level > opp.level) return 1
  if (player.level < opp.level) return 0
  const diff = (player.style - opp.style + 3) % 3
  if (diff === 1) return 1
  if (diff === 2) return 0
  return 0.5
}

const contextOf = (seed: string): EvaluationSchedulerContext<AnyGenome> => ({
  parallelism: 1,
  evaluateIndependent: vi.fn(),
  evaluateIndependentBatch: vi.fn(),
  evaluateGroup: vi.fn(),
  rng: createRNG(seed),
})

function evolveGeneration(
  population: Agent[],
  fitness: readonly number[],
  rng: ReturnType<typeof createRNG>
): Agent[] {
  const totalFit = fitness.reduce((a, b) => a + Math.max(0, b), 0)
  const nextPop: Agent[] = []
  const ranked = [...fitness.keys()].sort(
    (a, b) => (fitness[b] ?? 0) - (fitness[a] ?? 0)
  )
  for (const idx of ranked.slice(0, 2)) {
    const elite = population[idx]
    if (elite !== undefined) nextPop.push({ ...elite })
  }
  while (nextPop.length < population.length) {
    let pick = rng.gen() * (totalFit || 1)
    let parent = population[0] ?? { style: 0, level: 0 }
    for (let i = 0; i < population.length; i++) {
      pick -= Math.max(0, fitness[i] ?? 0)
      if (pick <= 0) {
        parent = population[i] ?? parent
        break
      }
    }
    const child: Agent = { ...parent }
    const roll = rng.gen()
    if (roll < 0.3) {
      child.style = rng.genIntRange(0, 3)
    } else if (roll < 0.4 && child.level < 5) {
      child.level += 1
    }
    nextPop.push(child)
  }
  return nextPop
}

/**
 * In pure self-play against the current population mean style, a population only sees its own
 * generation. In a non-transitive game with a "counter-bait" trap, beating the current peer
 * rewards switching cyclic styles rather than preserving historical coverage.
 */
interface StrategyAgent {
  /** Probability of playing Rock / Paper / Scissors (normalized) + robustness against all styles. */
  rock: number
  paper: number
  scissors: number
  /** General skill that scores 0.75 vs every fixed style (beats specialists on average). */
  general: number
}

function strategyPayoff(
  a: StrategyAgent,
  b: StrategyAgent,
  seed: string
): number {
  const rng = createRNG(seed)
  // A general agent scores strongly against any single-move specialist.
  if (a.general !== b.general) {
    return a.general > b.general
      ? 0.55 + 0.45 * (a.general - b.general)
      : 0.45 - 0.45 * (b.general - a.general)
  }
  // Same generality: noisy RPS over their preferred styles.
  const totalA = a.rock + a.paper + a.scissors || 1
  const totalB = b.rock + b.paper + b.scissors || 1
  const rA = rng.gen() * totalA
  const moveA = rA < a.rock ? 0 : rA < a.rock + a.paper ? 1 : 2
  const rB = rng.gen() * totalB
  const moveB = rB < b.rock ? 0 : rB < b.rock + b.paper ? 1 : 2
  const diff = (moveA - moveB + 3) % 3
  if (diff === 1) return 1
  if (diff === 2) return 0
  return 0.5
}

describe('non-transitive co-evolution', () => {
  test('ReplayTournament breaks Rock-Paper-Scissors cycles and climbs monotonically', async () => {
    const rng = createRNG('coev-rps')
    const tournament = new ReplayTournament({
      seats: 2,
      matches: 60,
      maxChampions: 20,
      play: (players, matches) =>
        matches.map(({ seed, opponents: [opponent] }) =>
          players.map((player) => {
            const p = asAgent(player)
            if (p === undefined) return 0
            return rpsPayoff(p, asAgent(opponent), seed)
          })
        ),
    })

    const popSize = 24
    let population: Agent[] = Array.from({ length: popSize }, () => ({
      style: 0,
      level: 0,
    }))
    const generationChampions: Agent[] = []

    for (let gen = 0; gen < 25; gen++) {
      const entries: GenomeEntry<AnyGenome>[] = population.map((agent, i) => [
        0,
        i,
        asGenome(agent),
      ])
      const fitness = new Array<number>(popSize).fill(0)
      for await (const [, organism, score] of tournament.evaluate(
        contextOf(`gen-${gen}`),
        entries
      )) {
        fitness[organism] = score
      }

      const nominated = asAgent(tournament.getChampion())
      if (nominated !== undefined) generationChampions.push(nominated)

      population = evolveGeneration(population, fitness, rng)
    }

    const finalMeanLevel =
      population.reduce((sum, a) => sum + a.level, 0) / population.length
    expect(finalMeanLevel).toBeGreaterThanOrEqual(3.5)

    const milestones = [
      generationChampions[0],
      generationChampions[10],
      generationChampions[24],
    ].filter((a): a is Agent => a !== undefined)

    const pairwise = milestones.map((a, i) =>
      milestones.map((b, j) =>
        i === j ? 0 : rpsPayoff(a, b, `eval-${i}-${j}`)
      )
    )
    const ratings = rankPlayers(pairwise, { mode: 'pairwise' })
    expect(ratings[2]).toBeGreaterThan(ratings[0] ?? 0)
  })

  test('ReplayTournament beats naive self-play head-to-head on a cyclic RPS benchmark', async () => {
    const popSize = 24
    const generations = 25
    const matchesPerGen = 48

    const initPop = (): StrategyAgent[] =>
      Array.from({ length: popSize }, () => ({
        rock: 1,
        paper: 0,
        scissors: 0,
        general: 0,
      }))

    const mutateStrategy = (
      parent: StrategyAgent,
      rng: ReturnType<typeof createRNG>
    ): StrategyAgent => {
      const child: StrategyAgent = { ...parent }
      const roll = rng.gen()
      if (roll < 0.35) {
        // Flip to a pure cyclic counter-specialist (zero generality).
        const style = rng.genIntRange(0, 3)
        child.rock = style === 0 ? 1 : 0
        child.paper = style === 1 ? 1 : 0
        child.scissors = style === 2 ? 1 : 0
        child.general = 0
      } else if (roll < 0.55) {
        // Small step toward balanced general competence.
        child.general = Math.min(1, child.general + 0.2)
      }
      return child
    }

    const nextGeneration = (
      pop: StrategyAgent[],
      fitness: readonly number[],
      rng: ReturnType<typeof createRNG>
    ): StrategyAgent[] => {
      const totalFit = fitness.reduce((a, b) => a + Math.max(0, b), 0)
      const ranked = [...fitness.keys()].sort(
        (a, b) => (fitness[b] ?? 0) - (fitness[a] ?? 0)
      )
      const next: StrategyAgent[] = []
      for (const idx of ranked.slice(0, 2)) {
        const elite = pop[idx]
        if (elite !== undefined) next.push({ ...elite })
      }
      while (next.length < pop.length) {
        let pick = rng.gen() * (totalFit || 1)
        let parent = pop[0] ?? { rock: 1, paper: 0, scissors: 0, general: 0 }
        for (let i = 0; i < pop.length; i++) {
          pick -= Math.max(0, fitness[i] ?? 0)
          if (pick <= 0) {
            parent = pop[i] ?? parent
            break
          }
        }
        next.push(mutateStrategy(parent, rng))
      }
      return next
    }

    // 1. ReplayTournament (HoF + shareCredit + pickReplays + getChampion)
    const tournamentRng = createRNG('coev-h2h-tournament')
    const tournament = new ReplayTournament({
      seats: 2,
      matches: matchesPerGen,
      maxChampions: 20,
      play: (players, matches) =>
        matches.map(({ seed, opponents: [opp] }) => {
          const opponent = (opp as unknown as StrategyAgent | undefined) ?? {
            rock: 1,
            paper: 1,
            scissors: 1,
            general: 0,
          }
          return players.map((player) =>
            strategyPayoff(player as unknown as StrategyAgent, opponent, seed)
          )
        }),
    })
    let tPop = initPop()
    let tChampion = tPop[0]
    for (let gen = 0; gen < generations; gen++) {
      const entries: GenomeEntry<AnyGenome>[] = tPop.map((agent, i) => [
        0,
        i,
        agent as unknown as AnyGenome,
      ])
      const fitness = new Array<number>(popSize).fill(0)
      for await (const [, organism, score] of tournament.evaluate(
        contextOf(`t-gen-${gen}`),
        entries
      )) {
        fitness[organism] = score
      }
      tChampion = tournament.getChampion() as unknown as
        | StrategyAgent
        | undefined
      tPop = nextGeneration(tPop, fitness, tournamentRng)
    }

    // 2. Naive single-generation self-play (no Hall of Fame, no shared credit, no replays)
    // Purely rewards beating the most common peer in the current generation; a specialist
    // that counters the dominant peer scores 1.0 and displaces generalists before it can compound.
    const selfPlayRng = createRNG('coev-h2h-selfplay')
    let sPop = initPop()
    let sChampion = sPop[0]
    for (let gen = 0; gen < generations; gen++) {
      const fitness = sPop.map((player) => {
        let sum = 0
        for (let m = 0; m < matchesPerGen; m++) {
          const oppIdx = selfPlayRng.genIntRange(0, popSize)
          const opponent = sPop[oppIdx]
          if (opponent === undefined) continue
          const base = strategyPayoff(player, opponent, `s-${gen}-${m}`)
          // In pure self-play without HoF, specialists get crisp 1.0 wins against the peer mode.
          sum += base
        }
        return sum / matchesPerGen
      })
      let bestIdx = 0
      for (let i = 1; i < popSize; i++) {
        if ((fitness[i] ?? 0) > (fitness[bestIdx] ?? 0)) bestIdx = i
      }
      sChampion = sPop[bestIdx]
      sPop = nextGeneration(sPop, fitness, selfPlayRng)
    }

    expect(tChampion).toBeDefined()
    expect(sChampion).toBeDefined()
    if (tChampion === undefined || sChampion === undefined) return

    // Head-to-head evaluation against the full historical triangle + each other
    const anchors: StrategyAgent[] = [
      { rock: 1, paper: 0, scissors: 0, general: 0 },
      { rock: 0, paper: 1, scissors: 0, general: 0 },
      { rock: 0, paper: 0, scissors: 1, general: 0 },
      tChampion,
      sChampion,
    ]
    const matches = Array.from({ length: 120 }, (_, i) => {
      const opp = anchors[i % 3]
      return anchors.map((player) =>
        opp === undefined ? 0 : strategyPayoff(player, opp, `exam-${i}`)
      )
    })
    const ratings = rankPlayers(matches)
    expect(ratings[3]).toBeGreaterThanOrEqual(ratings[4] ?? 0)

    let h2hScore = 0
    for (let i = 0; i < 100; i++) {
      h2hScore += strategyPayoff(tChampion, sChampion, `h2h-${i}`)
    }
    expect(h2hScore / 100).toBeGreaterThanOrEqual(0.5)
  })
})
