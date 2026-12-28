import type { EvolutionSessionOptions } from './EvolutionSession.ts'

/** Reusable population and mutation settings for `new EvolutionSession({ ...preset, ... })`. */
export type SessionPreset = Pick<
  EvolutionSessionOptions,
  'population' | 'config'
>

/**
 * Low-dimensional supervised / tabular datasets (Iris, XOR, classification and regression).
 * Keeps four species for structural exploration with light pruning so small networks stay compact
 * without losing essential input links.
 */
export const TABULAR_PRESET: SessionPreset = {
  population: {
    populationSize: 100,
    speciesTarget: 4,
    dropoffAge: 25,
    interspeciesReproductionProbability: 0.05,
  },
  config: {
    neat: {
      addLinkProbability: 0.15,
      removeLinkProbability: 0.02,
      addNodeProbability: 0.03,
      removeNodeProbability: 0.006,
    },
  },
}

/**
 * Episodic control and RL benchmarks (CartPole, Gym-style continuous/discrete control,
 * short-to-medium evaluation budgets). Balances six species with gentle pruning so direct-link
 * policies climb quickly without bloating on longer runs.
 */
export const CONTROL_PRESET: SessionPreset = {
  population: {
    populationSize: 120,
    speciesTarget: 6,
    dropoffAge: 30,
    interspeciesReproductionProbability: 0.05,
  },
  config: {
    neat: {
      addLinkProbability: 0.15,
      removeLinkProbability: 0.02,
      addNodeProbability: 0.03,
      removeNodeProbability: 0.005,
    },
  },
}

/**
 * Open-ended games, competitive co-evolution, and multi-thousand-generation runs
 * (1,000 to 100,000+ generations). Classic NEAT eight-species niche protection (20 genomes / ~4 parents
 * per species) paired with near-symmetric link/node deletion to prevent long-term topology bloat.
 */
export const LONG_HORIZON_PRESET: SessionPreset = {
  population: {
    populationSize: 160,
    speciesTarget: 8,
    dropoffAge: 40,
    interspeciesReproductionProbability: 0.05,
  },
  config: {
    neat: {
      addLinkProbability: 0.1,
      removeLinkProbability: 0.08,
      addNodeProbability: 0.02,
      removeNodeProbability: 0.015,
    },
  },
}

/**
 * Single-species greedy search for short (< 300 generation) runs where rapid initial hill-climbing
 * matters more than structural diversity or long-term bloat control.
 */
export const FAST_CONVERGENCE_PRESET: SessionPreset = {
  population: {
    populationSize: 100,
    speciesTarget: 1,
    dropoffAge: 20,
    interspeciesReproductionProbability: 0.001,
  },
  config: {
    neat: {
      addLinkProbability: 0.2,
      removeLinkProbability: 0,
      addNodeProbability: 0.03,
      removeNodeProbability: 0,
    },
  },
}

/** Named presets keyed by workload type. Spread directly into `new EvolutionSession(...)`. */
export const PRESETS = {
  tabular: TABULAR_PRESET,
  control: CONTROL_PRESET,
  longHorizon: LONG_HORIZON_PRESET,
  fastConvergence: FAST_CONVERGENCE_PRESET,
} as const satisfies Record<string, SessionPreset>

export type PresetName = keyof typeof PRESETS
