import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { agentCatalog } from './agentCatalog'

const ENGINE = 'http://127.0.0.1:7870'

export default defineConfig({
  base: './',
  plugins: [vue(), agentCatalog()],
  resolve: { alias: { '@': '/src' } },
  worker: { format: 'es' },
  // The host stays as the browser sent it: the engine answers only a page of the very address that was asked.
  server: { proxy: { '/api': { target: ENGINE, changeOrigin: false }, '/models': { target: ENGINE, changeOrigin: false } } },
  test: { include: ['tests/**/*.test.ts'] },
})
