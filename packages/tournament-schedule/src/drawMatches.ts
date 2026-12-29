import type { RNG } from '@neat-evolution/utils'

import type { Match } from './Match.ts'

/** How often a seat goes to an earlier champion, and not to somebody who acts at random. */
const CHAMPION_CHANCE = 0.5

export interface DrawOptions<P> {
  /** How many matches. */
  count: number
  /** How many players a match has. */
  seats: number
  /** The players who may sit down as opponents. */
  champions: readonly P[]
}

/**
 * Draws new matches. Each one is played from every seat, with the same luck and opponents.
 * @param options - How many matches, and against whom
 * @param rng - The random numbers
 * @returns The matches
 */
export function drawMatches<P>(
  { count, seats, champions }: DrawOptions<P>,
  rng: RNG
): Match<P>[] {
  const drawOpponent = (): P | undefined =>
    champions.length > 0 && rng.gen() < CHAMPION_CHANCE
      ? champions[rng.genIntRange(0, champions.length)]
      : undefined

  const matches: Match<P>[] = []
  for (let game = 0; matches.length < count; game++) {
    const seed = rng.deriveInt(game).toSeed()
    const opponents = Array.from({ length: seats - 1 }, drawOpponent)
    for (let seat = 0; seat < seats && matches.length < count; seat++) {
      matches.push({ seed, seat, opponents })
    }
  }
  return matches
}
