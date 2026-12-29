import type { Results } from './Match.ts'

/**
 * Gives every match the same worth, and divides it among the players by how well they did. A win
 * that only two players have is worth much more than one that everybody has.
 *
 * This keeps a player that can do what nobody else can, even if it is weak at the rest. Without it,
 * such a player dies out, and all that are left have the same blind spot.
 * @param results - Every player's result in every match
 * @returns The credit of each player. The average is 1 if every match had a winner.
 */
export function shareCredit(results: Results): number[] {
  const players = results[0]?.length ?? 0
  const credit = new Array<number>(players).fill(0)
  for (const match of results) {
    const sum = match.reduce((total, result) => total + result, 0)
    if (sum === 0) continue
    const worth = players / results.length / sum
    for (let player = 0; player < players; player++) {
      credit[player] = (credit[player] ?? 0) + (match[player] ?? 0) * worth
    }
  }
  return credit
}
