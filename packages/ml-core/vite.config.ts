import { defineConfig } from 'vite-plus'

import { packConfig, packTasks } from '../../pack.config.ts'

export default defineConfig({
  pack: packConfig([
    'src/activation/index.ts',
    'src/loss/index.ts',
    'src/metric/index.ts',
  ]),
  run: packTasks('ml-core'),
})
