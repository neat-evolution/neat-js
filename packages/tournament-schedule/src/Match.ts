/** A match that can be played again exactly. */
export interface Match<P> {
  /** Decides all the luck in the match: the same seed always gives the same match. */
  seed: string
  /** The seat of the player that is scored, from 0. */
  seat: number
  /** Who sits in the other seats, in order. `undefined` is somebody who acts at random. */
  opponents: readonly (P | undefined)[]
}

/** How each player did in each match, from 0 (lost) to 1 (won): `results[match][player]`. */
export type Results = readonly (readonly number[])[]
