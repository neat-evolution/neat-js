import { defineConfig } from 'vite-plus'

import { packConfig } from '../../pack.config.ts'

export default defineConfig({
  pack: packConfig(['src/node.ts', 'src/browser.ts']),
  test: {
    pool: 'threads',
  },
})
