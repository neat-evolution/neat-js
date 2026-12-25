import { defineConfig } from 'vite-plus'

import { packConfig } from '../../pack.config.ts'

export default defineConfig({
  pack: packConfig([
    'src/activation/index.ts',
    'src/loss/index.ts',
    'src/metric/index.ts',
  ]),
})
