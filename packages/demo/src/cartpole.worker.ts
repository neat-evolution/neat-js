import { serveWorker } from '@neat-evolution/evolution-session'
import { algorithms } from '@neat-evolution/evolution-session/algorithms'

import {
  CartPoleEnvironment,
  type CartPoleFactoryOptions,
} from './features/cartpole/CartPoleEnvironment.ts'

serveWorker({
  algorithms: Object.values(algorithms),
  createEnvironment: (options: CartPoleFactoryOptions) =>
    new CartPoleEnvironment(options),
})
