import { createEnvironment } from '@neat-evolution/dataset-environment'
import { serveWorker } from '@neat-evolution/evolution-session'
import { algorithms } from '@neat-evolution/evolution-session/algorithms'

serveWorker({ algorithms: Object.values(algorithms), createEnvironment })
