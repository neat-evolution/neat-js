import { defineConfig } from 'vite-plus'

import { packConfig } from '../../pack.config.ts'
import { workerTestFlags } from '../../test.config.ts'

export default defineConfig({
  pack: packConfig(['src/index.ts', 'src/algorithms.ts']),
  test: { execArgv: workerTestFlags },
})
