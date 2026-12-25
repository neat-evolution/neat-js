import { serveWorker } from '@neat-evolution/evolution-session'
import { HyperNEATAlgorithm } from '@neat-evolution/hyperneat'

import { createEnvironment } from './task.ts'

serveWorker({ algorithms: [HyperNEATAlgorithm], createEnvironment })
