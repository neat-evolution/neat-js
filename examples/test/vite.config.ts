import { defineConfig } from 'vite-plus'

export default defineConfig({
  test: {
    root: import.meta.dirname,
    testTimeout: 120_000,
    hookTimeout: 600_000,
  },
})
