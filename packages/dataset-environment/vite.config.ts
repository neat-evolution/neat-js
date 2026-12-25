import { defineConfig } from 'vite-plus'

import { packConfig, packTasks } from '../../pack.config.ts'

export default defineConfig({
  pack: packConfig(['src/index.ts']),
  run: packTasks('dataset-environment'),
})
