import type {
  AnyGenome,
  FitnessData,
  GenomeEntries,
} from '@neat-evolution/core'
import type {
  EvaluationSchedule,
  EvaluationSchedulerContext,
} from '@neat-evolution/evaluation-schedule'

import { drawMatches } from './drawMatches.ts'
import type { Match, Results } from './Match.ts'
import { pickChampion } from './pickChampion.ts'
import { pickReplays } from './pickReplays.ts'
import { shareCredit } from './shareCredit.ts'

/** The default share of a generation's matches that may be replayed from the previous one. */
const DEFAULT_REPLAY_SHARE = 1 / 2

/** The default number of earlier champions kept as opponents. */
const DEFAULT_MAX_CHAMPIONS = 100

/** Smoothing factor for per-champion coverage utility across generations. */
const UTILITY_ALPHA = 0.5

/** Share of archive slots reserved for the most recent champions so eviction keeps a recent + hard mix. */
const RECENT_RESERVE_SHARE = 0.25

const TIE_EPSILON = 1e-12

export interface ReplayTournamentOptions<G extends AnyGenome = AnyGenome> {
  /** Plays every match with every player. The context can do that in workers. */
  play: (
    players: readonly G[],
    matches: readonly Match<G>[],
    context: EvaluationSchedulerContext<G>
  ) => Results | Promise<Results>
  /** How many players a match has. */
  seats: number
  /** How many matches each player plays in a generation. More is steadier, and takes longer. */
  matches: number
  /** How many earlier champions are kept as opponents. Defaults to 100. */
  maxChampions?: number
  /** The share of a generation's matches that may be old ones. Defaults to 0.5. */
  replayShare?: number
}

interface SavedTournament {
  /** The champions, and after them opponents that only an old match still needs. */
  genomes: unknown[]
  champions: number
  /** Per-champion coverage utility (`null` while untested), aligned with the first `champions` genomes. */
  championUtility?: (number | null)[]
  /** An opponent is its place in `genomes`, or -1 for one that acts at random. */
  replays: { seed: string; seat: number; opponents: number[] }[]
}

/**
 * Scores a population by matches. Everybody plays the same ones, and those that the good players
 * lost come back in the next generation.
 *
 * It only needs to know how each match went. The fitness says how a player did among the others of
 * its generation, and 1 is average. So the fitness of two generations cannot be compared.
 *
 * Under shared credit, a brittle specialist that wins one rare match can outscore an all-rounder.
 * `getChampion()` nominates the `pickChampion(results, credit)` all-rounder so sessions record
 * it as `checkpoint.champion` instead of falling back to `argmax(fitness)`.
 */
export class ReplayTournament<
  G extends AnyGenome = AnyGenome,
> implements EvaluationSchedule<G> {
  private readonly options: ReplayTournamentOptions<G>
  private champions: G[] = []
  private championUtility: (number | undefined)[] = []
  private replays: Match<G>[] = []
  private lastChampion: G | undefined

  constructor(options: ReplayTournamentOptions<G>) {
    this.options = options
  }

  /**
   * Returns the all-rounder nominated by `pickChampion(results, credit)` from the most recent
   * `evaluate()` call, or `undefined` before the first evaluation or after a `restore()`.
   */
  getChampion(): G | undefined {
    return this.lastChampion
  }

  async *evaluate(
    context: EvaluationSchedulerContext<G>,
    genomeEntries: GenomeEntries<G>
  ): AsyncIterable<FitnessData> {
    const {
      play,
      seats,
      matches: count,
      maxChampions = DEFAULT_MAX_CHAMPIONS,
      replayShare = DEFAULT_REPLAY_SHARE,
    } = this.options
    const { champions, championUtility, replays } = this
    const entries = [...genomeEntries]
    const players = entries.map(([, , genome]) => genome)
    const matches = [
      ...replays,
      ...drawMatches(
        { count: count - replays.length, seats, champions },
        context.rng
      ),
    ]

    const results = await play(players, matches, context)
    const credit = shareCredit(results)
    const replayLimit = Math.max(
      0,
      Math.min(count, Math.floor(count * replayShare))
    )
    this.replays = pickReplays(results, credit, replayLimit).flatMap(
      (index) => matches[index] ?? []
    )

    updateChampionUtility(champions, championUtility, matches, results, credit)

    // Keep specialists thriving via `credit` fitness, while nominating and archiving the best all-rounder.
    const championIndex = pickChampion(results, credit)
    const champion = championIndex >= 0 ? players[championIndex] : undefined
    this.lastChampion = champion
    if (
      champion !== undefined &&
      maxChampions > 0 &&
      !champions.includes(champion)
    ) {
      champions.push(champion)
      championUtility.push(undefined)
    }
    const recentReserve = Math.floor(maxChampions * RECENT_RESERVE_SHARE)
    while (champions.length > maxChampions) {
      const evictIndex = pickEvictionIndex(championUtility, recentReserve)
      champions.splice(evictIndex, 1)
      championUtility.splice(evictIndex, 1)
    }

    for (const [index, [species, organism]] of entries.entries()) {
      yield [species, organism, credit[index] ?? 0]
    }
  }

  save(saveGenome: (genome: AnyGenome) => unknown): SavedTournament {
    const { champions, championUtility, replays } = this
    const genomes = [...new Set([...champions, ...replays.flatMap(needed)])]
    const place = new Map(genomes.map((genome, index) => [genome, index]))
    return {
      genomes: genomes.map(saveGenome),
      champions: champions.length,
      championUtility: championUtility.map((utility) => utility ?? null),
      replays: replays.map(({ opponents, ...match }) => ({
        ...match,
        opponents: opponents.map((genome) =>
          genome === undefined ? -1 : (place.get(genome) ?? -1)
        ),
      })),
    }
  }

  restore(
    saved: unknown,
    loadGenome: (savedGenome: unknown) => AnyGenome
  ): void {
    // The session hands back only what `save` gave it.
    const { champions, championUtility, replays, ...rest } =
      saved as SavedTournament
    const genomes = rest.genomes.map((genome) => loadGenome(genome) as G)
    this.champions = genomes.slice(0, champions)
    this.championUtility = Array.from(
      { length: this.champions.length },
      (_, i) => {
        const value = championUtility?.[i]
        return typeof value === 'number' ? value : undefined
      }
    )
    this.replays = replays.map(({ opponents, ...match }) => ({
      ...match,
      opponents: opponents.map((place) => genomes[place]),
    }))
    this.lastChampion = undefined
  }
}

const needed = <G>({ opponents }: Match<G>): G[] =>
  opponents.filter((genome) => genome !== undefined)

/**
 * Updates each champion's MaxSolve-style coverage utility from this generation's matches,
 * weighted by each population member's shared credit so challenging strong players counts most.
 *
 * A champion that beats or damages strong population members nobody else beats earns high utility;
 * an easy champion that everyone beats earns 0, and redundant champions that beat the exact same
 * subset of players split that coverage so duplicates are evicted first.
 */
function updateChampionUtility<G>(
  champions: readonly G[],
  utilities: (number | undefined)[],
  matches: readonly Match<G>[],
  results: Results,
  credit: readonly number[]
): void {
  const championCount = champions.length
  const playerCount = results[0]?.length ?? 0
  if (championCount === 0 || playerCount === 0 || results.length === 0) return

  const indicesByGenome = new Map<G, number[]>()
  for (let i = 0; i < championCount; i++) {
    const genome = champions[i]
    if (genome === undefined) continue
    const list = indicesByGenome.get(genome)
    if (list === undefined) indicesByGenome.set(genome, [i])
    else list.push(i)
  }

  const damageSum: Float64Array[] = Array.from(
    { length: championCount },
    () => new Float64Array(playerCount)
  )
  const matchCount = new Int32Array(championCount)

  for (let m = 0; m < matches.length; m++) {
    const match = matches[m]
    const row = results[m]
    if (match === undefined || row === undefined) continue

    const seen = new Set<number>()
    for (const opponent of match.opponents) {
      if (opponent === undefined) continue
      const indices = indicesByGenome.get(opponent)
      if (indices === undefined) continue
      for (const idx of indices) seen.add(idx)
    }
    if (seen.size === 0) continue

    for (const idx of seen) {
      const sum = damageSum[idx]
      if (sum === undefined) continue
      matchCount[idx] = (matchCount[idx] ?? 0) + 1
      for (let p = 0; p < playerCount; p++) {
        const score = Math.max(0, Math.min(1, row[p] ?? 0))
        sum[p] = (sum[p] ?? 0) + (1 - score)
      }
    }
  }

  const totalBeat = new Float64Array(playerCount)
  for (let c = 0; c < championCount; c++) {
    const count = matchCount[c] ?? 0
    if (count === 0) continue
    const sum = damageSum[c]
    if (sum === undefined) continue
    for (let p = 0; p < playerCount; p++) {
      const meanDamage = (sum[p] ?? 0) / count
      sum[p] = meanDamage
      totalBeat[p] = (totalBeat[p] ?? 0) + meanDamage
    }
  }

  let totalWeight = 0
  for (let p = 0; p < playerCount; p++) {
    totalWeight += Math.max(0, credit[p] ?? 0)
  }
  const useCreditWeights = totalWeight > 0

  for (let c = 0; c < championCount; c++) {
    if ((matchCount[c] ?? 0) === 0) continue
    const beat = damageSum[c]
    if (beat === undefined) continue
    let coverage = 0
    for (let p = 0; p < playerCount; p++) {
      const total = totalBeat[p] ?? 0
      if (total === 0) continue
      const b = beat[p] ?? 0
      const weight = useCreditWeights ? Math.max(0, credit[p] ?? 0) : 1
      coverage += weight * ((b * b) / total)
    }
    const genUtility = coverage / (useCreditWeights ? totalWeight : playerCount)
    const prev = utilities[c]
    utilities[c] =
      prev === undefined
        ? genUtility
        : (1 - UTILITY_ALPHA) * prev + UTILITY_ALPHA * genUtility
  }
}

/**
 * Picks the tested champion with the lowest coverage utility to evict, breaking ties by oldest.
 * Protects the most recent `recentReserve` slots and untested champions (`undefined`) until
 * observed, unless no eligible tested champion exists.
 */
function pickEvictionIndex(
  utilities: readonly (number | undefined)[],
  recentReserve: number
): number {
  const limit = Math.max(1, utilities.length - Math.max(0, recentReserve))
  let evict = -1
  let lowest = Infinity
  for (let i = 0; i < limit; i++) {
    const utility = utilities[i]
    if (utility === undefined) continue
    if (utility < lowest - TIE_EPSILON) {
      lowest = utility
      evict = i
    }
  }
  return evict >= 0 ? evict : 0
}
