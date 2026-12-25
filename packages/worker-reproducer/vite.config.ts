import { defineConfig } from 'vite-plus'

import { libraryBuild, packTasks } from '../../pack.config.ts'

export default defineConfig({
  pack: libraryBuild(['src/index.ts', 'src/workerReproducerScript.ts']),
  run: packTasks('worker-reproducer'),
})
