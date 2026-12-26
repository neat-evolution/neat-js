import { algorithms } from '../../src/algorithms.ts'
import { serveWorker } from '../../src/index.ts'
import { createEnvironment } from './logic.ts'

serveWorker({ algorithms: Object.values(algorithms), createEnvironment })
