import {
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'

const parametersMatch = (a: number, b: number, tolerance: number): boolean =>
  Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b))

/** A generator proposal crossed a discrete phenotype-expression boundary. */
export class PhenotypeTopologyChangeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PhenotypeTopologyChangeError'
  }
}

/**
 * Verify that generator writeback rebuilds the exact live substrate. A
 * structural change is discrete and cannot be synchronized into an existing
 * executor, so it is reported explicitly instead of silently approximated.
 */
export const assertSynchronizedPhenotype = (
  liveActions: PhenotypeAction[],
  rebuilt: Phenotype,
  algorithmName: string,
  tolerance = 1e-12
): void => {
  if (rebuilt.actions.length !== liveActions.length) {
    throw new PhenotypeTopologyChangeError(
      `${algorithmName} generator training changed substrate topology ` +
        `(${liveActions.length} live actions, ${rebuilt.actions.length} rebuilt); ` +
        'the continuous update must remain inside the current topology'
    )
  }

  for (let i = 0; i < liveActions.length; i++) {
    const live = liveActions[i]
    const regenerated = rebuilt.actions[i]
    if (live == null || regenerated == null || live[0] !== regenerated[0]) {
      throw new PhenotypeTopologyChangeError(
        `${algorithmName} generator training changed substrate topology at action ${i}`
      )
    }
    if (live[0] === PhenotypeActionType.Link) {
      if (
        regenerated[0] !== PhenotypeActionType.Link ||
        live[1] !== regenerated[1] ||
        live[2] !== regenerated[2]
      ) {
        throw new PhenotypeTopologyChangeError(
          `${algorithmName} generator training changed substrate topology at link ${i}`
        )
      }
      if (!parametersMatch(live[3], regenerated[3], tolerance)) {
        throw new Error(
          `${algorithmName} rebuilt link ${i} does not match its live generated weight`
        )
      }
    } else {
      if (
        regenerated[0] !== PhenotypeActionType.Activation ||
        live[1] !== regenerated[1] ||
        live[3] !== regenerated[3]
      ) {
        throw new PhenotypeTopologyChangeError(
          `${algorithmName} generator training changed substrate topology at node ${i}`
        )
      }
      if (!parametersMatch(live[2], regenerated[2], tolerance)) {
        throw new Error(
          `${algorithmName} rebuilt node ${i} does not match its live generated bias`
        )
      }
    }
  }
}
