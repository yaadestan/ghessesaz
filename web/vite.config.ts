import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

const ENGINE = 'http://127.0.0.1:7870'

export default defineConfig({
  base: './',
  plugins: [vue()],
  resolve: { alias: { '@': '/src' } },
  worker: { format: 'es' },
  server: { proxy: { '/api': ENGINE, '/models': ENGINE } },
  test: { include: ['tests/**/*.test.ts'] },
})
