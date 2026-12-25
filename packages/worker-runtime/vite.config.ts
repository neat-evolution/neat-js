import { defineConfig } from 'vite-plus'

import { libraryBuild, packTasks } from '../../pack.config.ts'

export default defineConfig({
  pack: libraryBuild(['src/node.ts', 'src/browser.ts', 'src/index.ts']),
  run: packTasks('worker-runtime'),
  test: {
    pool: 'threads',
  },
})
