import type {
  EvolutionPolicy,
  PolicyGenerationContext,
  PolicyMutationRates,
} from './types.ts'

export type SearchPhase = 'complexify' | 'simplify'

export interface PhasedSearchOptions {
  /** Switch to `'simplify'` when `meanLinks > baseline + complexityThreshold`. Default `10`. */
  complexityThreshold?: number
  /**
   * Consecutive generations without mean link reduction required in `'simplify'` before
   * updating `baseline` and returning to `'complexify'`. Default `10`.
   */
  plateauGenerations?: number
  /** Pruning rates applied while in `'simplify'` phase. */
  simplifyPruningRates?: {
    removeLinkProbability: number
    removeNodeProbability: number
  }
  /** Optional initial complexity baseline; captured from the first generation if omitted. */
  initialBaseline?: number
}

export interface PhasedSearchSnapshot {
  readonly phase: SearchPhase
  readonly baseline: number
  readonly plateauCount: number
}

export interface PhasedSearchPolicy extends EvolutionPolicy {
  readonly name: 'phased-search'
  getPhase(): SearchPhase
  getBaseline(): number
  getPlateauCount(): number
  /** Returns mutation rate overrides for the current phase. */
  getMutationOverrides(): Partial<PolicyMutationRates>
  onGeneration(context: PolicyGenerationContext): PhasedSearchSnapshot
}

const DEFAULT_COMPLEXITY_THRESHOLD = 10
const DEFAULT_PLATEAU_GENERATIONS = 10
const DEFAULT_SIMPLIFY_PRUNING_RATES = {
  removeLinkProbability: 0.1,
  removeNodeProbability: 0.05,
}

/**
 * Phased Search policy (Colin Green, 2004 / SharpNEAT).
 *
 * Alternates between `'complexify'` (normal structural growth) and `'simplify'` (growth disabled,
 * pruning elevated) to prevent long-term genome bloat. Switches to `'simplify'` when mean links
 * exceed `baseline + complexityThreshold`, and returns to `'complexify'` after mean links
 * stop decreasing for `plateauGenerations` consecutive generations.
 */
export function createPhasedSearchPolicy(
  options: PhasedSearchOptions = {}
): PhasedSearchPolicy {
  const complexityThreshold =
    options.complexityThreshold ?? DEFAULT_COMPLEXITY_THRESHOLD
  const plateauGenerations =
    options.plateauGenerations ?? DEFAULT_PLATEAU_GENERATIONS
  const simplifyPruningRates =
    options.simplifyPruningRates ?? DEFAULT_SIMPLIFY_PRUNING_RATES

  let phase: SearchPhase = 'complexify'
  let baseline: number | null = options.initialBaseline ?? null
  let minLinksInSimplify: number = Infinity
  let plateauCount = 0
  let savedComplexifyRates: PolicyMutationRates | null = null

  const getMutationOverrides = (): Partial<PolicyMutationRates> => {
    if (phase === 'simplify') {
      return {
        addLinkProbability: 0,
        addNodeProbability: 0,
        removeLinkProbability: simplifyPruningRates.removeLinkProbability,
        removeNodeProbability: simplifyPruningRates.removeNodeProbability,
      }
    }
    return savedComplexifyRates ? { ...savedComplexifyRates } : {}
  }

  const applyMutationRates = (
    mutationRates: PolicyMutationRates | undefined
  ): void => {
    if (mutationRates === undefined) return
    if (phase === 'simplify') {
      mutationRates.addLinkProbability = 0
      mutationRates.addNodeProbability = 0
      mutationRates.removeLinkProbability =
        simplifyPruningRates.removeLinkProbability
      mutationRates.removeNodeProbability =
        simplifyPruningRates.removeNodeProbability
    } else if (savedComplexifyRates !== null) {
      mutationRates.addLinkProbability = savedComplexifyRates.addLinkProbability
      mutationRates.addNodeProbability = savedComplexifyRates.addNodeProbability
      mutationRates.removeLinkProbability =
        savedComplexifyRates.removeLinkProbability
      mutationRates.removeNodeProbability =
        savedComplexifyRates.removeNodeProbability
    }
  }

  return {
    name: 'phased-search',
    getPhase: () => phase,
    getBaseline: () => baseline ?? 0,
    getPlateauCount: () => plateauCount,
    getMutationOverrides,
    onGeneration(context: PolicyGenerationContext): PhasedSearchSnapshot {
      const { meanLinks, mutationRates } = context
      if (baseline === null) {
        baseline = meanLinks
      }

      if (phase === 'complexify') {
        if (meanLinks > baseline + complexityThreshold) {
          if (mutationRates !== undefined && savedComplexifyRates === null) {
            savedComplexifyRates = { ...mutationRates }
          }
          phase = 'simplify'
          minLinksInSimplify = meanLinks
          plateauCount = 0
          applyMutationRates(mutationRates)
        }
      } else {
        if (meanLinks < minLinksInSimplify) {
          minLinksInSimplify = meanLinks
          plateauCount = 0
        } else {
          plateauCount++
          if (plateauCount >= plateauGenerations) {
            baseline = meanLinks
            phase = 'complexify'
            plateauCount = 0
            minLinksInSimplify = Infinity
            applyMutationRates(mutationRates)
          }
        }
      }

      return { phase, baseline, plateauCount }
    },
  }
}
