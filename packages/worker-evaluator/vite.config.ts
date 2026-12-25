import { defineConfig } from 'vite-plus'

import { libraryBuild, packTasks } from '../../pack.config.ts'

export default defineConfig({
  pack: libraryBuild([
    'src/index.ts',
    'src/workerEvaluatorScript.ts',
    'src/worker/index.ts',
  ]),
  run: packTasks('worker-evaluator'),
  test: {
    setupFiles: ['@vitest/web-worker'],
  },
})
