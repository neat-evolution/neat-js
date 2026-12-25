import { defineConfig } from 'vite-plus'

import { esmBuild, packTasks } from '../../pack.config.ts'

export default defineConfig({
  pack: esmBuild(['src/**/*.ts']),
  run: packTasks('demo'),
  test: {
    globalSetup: ['./scripts/iris.js'],
  },
})
