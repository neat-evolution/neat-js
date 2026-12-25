import { Handler } from '@neat-evolution/worker-runtime'

import { registerTestReproducer } from './parts.ts'

const handler = new Handler()
registerTestReproducer(handler)
handler.ready()
