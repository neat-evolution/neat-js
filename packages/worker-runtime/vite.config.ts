import { defineConfig } from 'vite-plus'

import { packConfig, packTasks } from '../../pack.config.ts'

export default defineConfig({
  pack: packConfig(['src/node.ts', 'src/browser.ts', 'src/index.ts']),
  run: packTasks('worker-runtime'),
  test: {
    pool: 'threads',
  },
})
