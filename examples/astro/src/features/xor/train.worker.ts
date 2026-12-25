import { serveWorker } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { createEnvironment } from './task.ts'

serveWorker({ algorithms: [NEATAlgorithm], createEnvironment })
