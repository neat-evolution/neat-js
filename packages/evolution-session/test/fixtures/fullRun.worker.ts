import { serveWorker } from '@neat-evolution/evolution-session'
import { algorithms } from '@neat-evolution/evolution-session/algorithms'

import { createEnvironment } from './fullRun.ts'

serveWorker({ algorithms: Object.values(algorithms), createEnvironment })
