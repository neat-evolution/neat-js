import { createRNG } from '@neat-evolution/utils'
import {
  CART_POLE_V1_MAX_EPISODE_STEPS,
  CartPole,
  type CartPoleFitnessProfile,
  type CartPoleStartProfile,
  cartPoleFitnessReward,
  cartPoleTeacherAction,
} from './CartPole.js'

export interface CartPoleBaselineOptions {
  episodes?: number
  maxEpisodeSteps?: number
  seed?: string
  fitnessProfile?: CartPoleFitnessProfile
  startProfile?: CartPoleStartProfile
}

export interface CartPoleBaselineResult {
  randomMeanReturn: number
  teacherMeanReturn: number
}

export function runCartPoleBaselines(
  options: CartPoleBaselineOptions = {}
): CartPoleBaselineResult {
  const episodes = options.episodes ?? 100
  const maxEpisodeSteps =
    options.maxEpisodeSteps ?? CART_POLE_V1_MAX_EPISODE_STEPS
  const seed = options.seed ?? 'project-05a-cartpole-v1'
  const fitnessProfile = options.fitnessProfile ?? 'v1'
  const startProfile = options.startProfile ?? 'v1'
  if (!Number.isInteger(episodes) || episodes <= 0) {
    throw new Error('CartPole baseline episodes must be a positive integer')
  }

  return {
    randomMeanReturn: evaluatePolicy(
      episodes,
      maxEpisodeSteps,
      seed,
      fitnessProfile,
      startProfile,
      (_observation, actionRng) => actionRng.genIntRange(0, 2)
    ),
    teacherMeanReturn: evaluatePolicy(
      episodes,
      maxEpisodeSteps,
      seed,
      fitnessProfile,
      startProfile,
      (observation) => cartPoleTeacherAction(observation)
    ),
  }
}

function evaluatePolicy(
  episodes: number,
  maxEpisodeSteps: number,
  seed: string,
  fitnessProfile: CartPoleFitnessProfile,
  startProfile: CartPoleStartProfile,
  policy: (
    observation: Float64Array,
    actionRng: ReturnType<typeof createRNG>
  ) => 0 | 1 | number
): number {
  const simulator = new CartPole(maxEpisodeSteps)
  const actionRng = createRNG(`${seed}:baseline-actions`)
  let totalReturn = 0

  for (let episodeIndex = 0; episodeIndex < episodes; episodeIndex++) {
    let observation = simulator.reset(
      createRNG(`${seed}:episode:${episodeIndex}`),
      startProfile
    )
    for (let step = 0; step < maxEpisodeSteps; step++) {
      const outcome = simulator.step(policy(observation, actionRng))
      totalReturn += cartPoleFitnessReward(outcome.observation, fitnessProfile)
      observation = outcome.observation
      if (outcome.terminated || outcome.truncated) break
    }
  }

  return totalReturn / episodes
}
