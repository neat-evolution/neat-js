import type { RNG } from '@neat-evolution/utils'

export const CART_POLE_INPUT_COUNT = 4
export const CART_POLE_ACTION_COUNT = 2
export const CART_POLE_V1_MAX_EPISODE_STEPS = 500
/** Historical Gym/Gymnasium v1 solve threshold retained as a stable oracle. */
export const CART_POLE_V1_SOLVED_RETURN = 475

export interface CartPoleStepResult {
  observation: Float64Array
  reward: number
  terminated: boolean
  truncated: boolean
}

/**
 * Dependency-free CartPole-v1 dynamics compatible with Gymnasium classic
 * control. Rendering and Gymnasium's wrapper API are intentionally omitted.
 */
export class CartPole {
  private static readonly gravity = 9.8
  private static readonly massPole = 0.1
  private static readonly totalMass = 1.1
  private static readonly halfPoleLength = 0.5
  private static readonly poleMassLength = 0.05
  private static readonly forceMagnitude = 10
  private static readonly tau = 0.02
  private static readonly thetaThresholdRadians = (12 * 2 * Math.PI) / 360
  private static readonly xThreshold = 2.4

  private readonly state = new Float64Array(CART_POLE_INPUT_COUNT)
  private readonly stepResult: CartPoleStepResult = {
    observation: this.state,
    reward: 1,
    terminated: false,
    truncated: false,
  }
  private elapsedSteps = 0
  private done = true

  constructor(
    public readonly maxEpisodeSteps = CART_POLE_V1_MAX_EPISODE_STEPS
  ) {
    if (!Number.isInteger(maxEpisodeSteps) || maxEpisodeSteps <= 0) {
      throw new Error('CartPole max episode steps must be a positive integer')
    }
  }

  reset(rng: RNG): Float64Array {
    for (let i = 0; i < this.state.length; i++) {
      this.state[i] = rng.gen() * 0.1 - 0.05
    }
    this.elapsedSteps = 0
    this.done = false
    return this.state
  }

  step(action: number): CartPoleStepResult {
    if (this.done) {
      throw new Error('CartPole must be reset before step()')
    }
    if (action !== 0 && action !== 1) {
      throw new Error('CartPole action must be 0 (left) or 1 (right)')
    }

    const x = this.state[0] as number
    const xVelocity = this.state[1] as number
    const theta = this.state[2] as number
    const thetaVelocity = this.state[3] as number
    const force =
      action === 1 ? CartPole.forceMagnitude : -CartPole.forceMagnitude
    const cosTheta = Math.cos(theta)
    const sinTheta = Math.sin(theta)
    const temp =
      (force +
        CartPole.poleMassLength * thetaVelocity * thetaVelocity * sinTheta) /
      CartPole.totalMass
    const thetaAcceleration =
      (CartPole.gravity * sinTheta - cosTheta * temp) /
      (CartPole.halfPoleLength *
        (4 / 3 -
          (CartPole.massPole * cosTheta * cosTheta) / CartPole.totalMass))
    const xAcceleration =
      temp -
      (CartPole.poleMassLength * thetaAcceleration * cosTheta) /
        CartPole.totalMass

    // Gymnasium's default CartPole integrator is explicit Euler.
    this.state[0] = x + CartPole.tau * xVelocity
    this.state[1] = xVelocity + CartPole.tau * xAcceleration
    this.state[2] = theta + CartPole.tau * thetaVelocity
    this.state[3] = thetaVelocity + CartPole.tau * thetaAcceleration
    this.elapsedSteps++

    const terminated =
      (this.state[0] as number) < -CartPole.xThreshold ||
      (this.state[0] as number) > CartPole.xThreshold ||
      (this.state[2] as number) < -CartPole.thetaThresholdRadians ||
      (this.state[2] as number) > CartPole.thetaThresholdRadians
    const truncated = !terminated && this.elapsedSteps >= this.maxEpisodeSteps
    this.done = terminated || truncated

    this.stepResult.terminated = terminated
    this.stepResult.truncated = truncated
    return this.stepResult
  }
}

/** Small deterministic expert used only by the supervised backprop baseline. */
export function cartPoleTeacherAction(observation: Float64Array): number {
  const theta = observation[2] as number
  const thetaVelocity = observation[3] as number
  return theta + 0.5 * thetaVelocity > 0 ? 1 : 0
}
