import solid from '@astrojs/solid-js'
import { defineConfig } from 'astro/config'

// Nothing here is for the workers. Keep it that way: the browser test proves that an app needs no
// settings for them.
export default defineConfig({
  integrations: [solid()],
  devToolbar: { enabled: false },
})
