import type { Results } from './Match.ts'

const TIE_EPSILON = 1e-12

/**
 * Picks the best all-rounder: the player that lost the fewest matches, among those the one with
 * the highest total raw score, and among those (when given) the highest tiebreaker value such as
 * shared credit. A brittle specialist that wins one rare match while losing most others is not
 * picked.
 *
 * When evaluating candidates after training, the matches should be new ones: in the matches they
 * trained on, all of them look good.
 * @param results - Every player's result in every match
 * @param tiebreaker - Optional per-player score used to break exact ties
 * @returns The champion, or -1 without matches
 */
export function pickChampion(
  results: Results,
  tiebreaker?: readonly number[]
): number {
  const players = results[0]?.length ?? 0
  let champion = -1
  let fewest = Infinity
  let most = -Infinity
  let bestTie = -Infinity
  for (let player = 0; player < players; player++) {
    let losses = 0
    let sum = 0
    for (const match of results) {
      const result = match[player] ?? 0
      if (result === 0) losses++
      sum += result
    }
    const tie = tiebreaker?.[player] ?? 0
    const betterLosses = losses < fewest
    const sameLosses = losses === fewest
    const betterSum = sameLosses && sum > most + TIE_EPSILON
    const sameSum = sameLosses && Math.abs(sum - most) <= TIE_EPSILON
    const betterTie = sameSum && tie > bestTie + TIE_EPSILON
    if (betterLosses || betterSum || betterTie) {
      champion = player
      fewest = losses
      most = sum
      bestTie = tie
    }
  }
  return champion
}
