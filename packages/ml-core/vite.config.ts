import { defineConfig } from 'vite-plus'

import { libraryBuild, packTasks } from '../../pack.config.ts'

export default defineConfig({
  pack: libraryBuild([
    'src/activation/index.ts',
    'src/loss/index.ts',
    'src/metric/index.ts',
  ]),
  run: packTasks('ml-core'),
})
