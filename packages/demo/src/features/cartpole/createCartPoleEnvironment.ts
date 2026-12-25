import type { EnvironmentFactory } from '@neat-evolution/environment'
import {
  CartPoleEnvironment,
  type CartPoleFactoryOptions,
} from './CartPoleEnvironment.js'

export const createEnvironment: EnvironmentFactory<CartPoleFactoryOptions> = (
  options
) => new CartPoleEnvironment(options)

export * from './CartPole.js'
export * from './CartPoleEnvironment.js'
export * from './cartPoleBaselines.js'
