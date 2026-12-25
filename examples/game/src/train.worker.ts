import { serveWorker } from '@neat-evolution/evolution-session'

import { pilots } from './pilots.ts'
import { createEnvironment } from './task.ts'

serveWorker({
  algorithms: Object.values(pilots).map(({ algorithm }) => algorithm),
  createEnvironment,
})
