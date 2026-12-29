import type { Results } from './Match.ts'

/** The share of the players that counts as good. */
const GOOD = 1 / 4

/** A result counts as lost when it is less than this share of the best result in the match. */
const LOST = 1 / 2

/**
 * Picks the matches that are worth playing again: those that most of the good players lost, while
 * somebody did not. A match that nobody can do better in is never picked. Neither is one where the
 * good players are only a little behind: such matches crowd out the lost ones.
 * @param results - Every player's result in every match
 * @param credit - How good each player is
 * @param limit - The most matches to pick
 * @returns The matches, hardest first
 */
export function pickReplays(
  results: Results,
  credit: readonly number[],
  limit: number
): number[] {
  const good = [...credit.keys()]
    .sort((a, b) => (credit[b] ?? 0) - (credit[a] ?? 0))
    .slice(0, Math.ceil(credit.length * GOOD))

  return results
    .map((match, index) => {
      const best = Math.max(...match)
      const isLost = (player: number) => (match[player] ?? 0) < best * LOST
      return { index, losses: good.filter(isLost).length }
    })
    .filter(({ losses }) => losses > 0)
    .sort((a, b) => b.losses - a.losses)
    .slice(0, limit)
    .map(({ index }) => index)
}
