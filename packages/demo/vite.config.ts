import { defineConfig } from 'vite-plus'

import { packConfig, packTasks } from '../../pack.config.ts'

export default defineConfig({
  pack: packConfig(['src/**/*.ts']),
  run: packTasks('demo'),
  test: {
    globalSetup: ['./scripts/iris.js'],
  },
})
