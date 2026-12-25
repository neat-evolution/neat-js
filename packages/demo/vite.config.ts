import { defineConfig } from 'vite-plus'

export default defineConfig({
  test: {
    globalSetup: ['./scripts/iris.js'],
  },
})
