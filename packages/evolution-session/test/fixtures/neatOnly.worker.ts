import { serveWorker } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { createEnvironment } from './xor.ts'

serveWorker({ algorithms: [NEATAlgorithm], createEnvironment })
