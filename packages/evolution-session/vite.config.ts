import { defineConfig } from 'vite-plus'

import { libraryBuild, packTasks } from '../../pack.config.ts'

export default defineConfig({
  pack: libraryBuild(['src/index.ts', 'src/moduleWorker.ts', 'src/xorTask.ts']),
  run: packTasks('evolution-session'),
})
