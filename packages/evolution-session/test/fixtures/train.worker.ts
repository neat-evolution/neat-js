import { serveWorker } from '@neat-evolution/evolution-session'
import { algorithms } from '@neat-evolution/evolution-session/algorithms'

import { createEnvironment } from './xor.ts'

serveWorker({ algorithms: Object.values(algorithms), createEnvironment })
