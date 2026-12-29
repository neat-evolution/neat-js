import type { Results } from './Match.ts'

const DEFAULT_ANCHOR = 1500
const DEFAULT_SCALE = 400
const DEFAULT_PRIOR = 0.01
const DEFAULT_MAX_ITERATIONS = 5000
const DEFAULT_TOLERANCE = 1e-9

export interface RankPlayersOptions {
  /**
   * How to interpret the input matrix:
   * - `'matches'` (default): `results[match][player]` scores from shared matches.
   * - `'pairwise'`: `results[i][j]` wins (or win rate) of player `i` against player `j`.
   */
  mode?: 'matches' | 'pairwise'
  /** Mean rating on the Elo scale. Defaults to 1500. */
  anchor?: number
  /** Elo scale factor: a 10:1 strength ratio equals `scale` points. Defaults to 400. */
  scale?: number
  /**
   * Small symmetric prior per player (split across opponents) so 100% wins, 0% wins and
   * disconnected graphs remain finite and well-ordered. Defaults to 0.01.
   */
  prior?: number
  /** Maximum Bradley-Terry MM iterations. Defaults to 5000. */
  maxIterations?: number
  /** Convergence tolerance on log-strength. Defaults to 1e-9. */
  tolerance?: number
}

/**
 * Rates players on an Elo scale using iterative Bradley-Terry maximum likelihood estimation
 * (Hunter's MM algorithm), anchored so the mean rating equals `anchor` (1500 by default).
 *
 * Works with both shared-match `Results` (`results[match][player]`) and pairwise win/win-rate
 * matrices (`mode: 'pairwise'`), making it suitable for cross-generation and cross-population
 * comparisons.
 * @param results - Match-by-player scores or a pairwise win matrix
 * @param options - Rating scale and solver options
 * @returns Elo rating for each player, or `[]` when there are no players
 */
export function rankPlayers(
  results: Results,
  options: RankPlayersOptions = {}
): number[] {
  const {
    mode = 'matches',
    anchor = DEFAULT_ANCHOR,
    scale = DEFAULT_SCALE,
    prior = DEFAULT_PRIOR,
    maxIterations = DEFAULT_MAX_ITERATIONS,
    tolerance = DEFAULT_TOLERANCE,
  } = options

  const n = mode === 'pairwise' ? results.length : (results[0]?.length ?? 0)
  if (n === 0) return []
  if (n === 1) return [anchor]

  const wins = Array.from({ length: n }, () => new Float64Array(n))
  const games = Array.from({ length: n }, () => new Float64Array(n))

  if (mode === 'pairwise') {
    let pairCount = 0
    let totalWeight = 0
    for (let i = 0; i < n; i++) {
      const rowI = results[i]
      const winsI = wins[i]
      const gamesI = games[i]
      if (winsI === undefined || gamesI === undefined) continue
      for (let j = i + 1; j < n; j++) {
        const winsJ = wins[j]
        const gamesJ = games[j]
        if (winsJ === undefined || gamesJ === undefined) continue
        const wIJ = rowI?.[j]
        const wJI = results[j]?.[i]
        if (
          wIJ === undefined ||
          wJI === undefined ||
          Number.isNaN(wIJ) ||
          Number.isNaN(wJI)
        ) {
          continue
        }
        const pairGames = wIJ + wJI
        if (pairGames <= 0) continue
        winsI[j] = wIJ
        winsJ[i] = wJI
        gamesI[j] = pairGames
        gamesJ[i] = pairGames
        totalWeight += pairGames
        pairCount++
      }
    }
    // Scale-normalize so multiplying the whole pairwise matrix by a constant leaves ratings unchanged.
    if (pairCount > 0 && totalWeight > 0) {
      const meanWeight = totalWeight / pairCount
      for (let i = 0; i < n; i++) {
        const winsI = wins[i]
        const gamesI = games[i]
        if (winsI === undefined || gamesI === undefined) continue
        for (let j = 0; j < n; j++) {
          winsI[j] = (winsI[j] ?? 0) / meanWeight
          gamesI[j] = (gamesI[j] ?? 0) / meanWeight
        }
      }
    }
  } else {
    const matchCount = results.length
    if (matchCount > 0) {
      const step = 1 / matchCount
      const halfStep = 0.5 / matchCount
      for (const match of results) {
        for (let i = 0; i < n; i++) {
          const scoreI = match[i] ?? 0
          const winsI = wins[i]
          if (winsI === undefined) continue
          for (let j = i + 1; j < n; j++) {
            const scoreJ = match[j] ?? 0
            const winsJ = wins[j]
            if (winsJ === undefined) continue
            if (scoreI > scoreJ) {
              winsI[j] = (winsI[j] ?? 0) + step
            } else if (scoreJ > scoreI) {
              winsJ[i] = (winsJ[i] ?? 0) + step
            } else {
              winsI[j] = (winsI[j] ?? 0) + halfStep
              winsJ[i] = (winsJ[i] ?? 0) + halfStep
            }
          }
        }
      }
      for (let i = 0; i < n; i++) {
        const gamesI = games[i]
        if (gamesI === undefined) continue
        for (let j = 0; j < n; j++) {
          if (i !== j) gamesI[j] = 1
        }
      }
    }
  }

  // Symmetric prior spread across all opponents keeps extreme 0%/100% and sparse graphs finite.
  const pairPrior = Math.max(0, prior) / (n - 1)
  const totalWins = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const winsI = wins[i]
    const gamesI = games[i]
    if (winsI === undefined || gamesI === undefined) continue
    let sum = 0
    for (let j = 0; j < n; j++) {
      if (i === j) continue
      const w = (winsI[j] ?? 0) + pairPrior * 0.5
      const g = (gamesI[j] ?? 0) + pairPrior
      winsI[j] = w
      gamesI[j] = g
      sum += w
    }
    totalWins[i] = sum
  }

  const strength = new Float64Array(n).fill(1)
  const next = new Float64Array(n)

  for (let iter = 0; iter < maxIterations; iter++) {
    for (let i = 0; i < n; i++) {
      const gamesI = games[i]
      const sI = strength[i] ?? 1
      let denom = 0
      if (gamesI !== undefined) {
        for (let j = 0; j < n; j++) {
          if (i === j) continue
          const g = gamesI[j] ?? 0
          if (g > 0) denom += g / (sI + (strength[j] ?? 1))
        }
      }
      const wI = totalWins[i] ?? 0
      next[i] = denom > 0 && wI > 0 ? wI / denom : 1
    }

    let meanLog = 0
    for (let i = 0; i < n; i++) {
      meanLog += Math.log(next[i] ?? 1)
    }
    meanLog /= n
    const norm = Math.exp(-meanLog)

    let maxDiff = 0
    for (let i = 0; i < n; i++) {
      const updated = (next[i] ?? 1) * norm
      const diff = Math.abs(Math.log(updated) - Math.log(strength[i] ?? 1))
      if (diff > maxDiff) maxDiff = diff
      strength[i] = updated
    }

    if (maxDiff < tolerance) break
  }

  return Array.from(strength, (value) => anchor + scale * Math.log10(value))
}
