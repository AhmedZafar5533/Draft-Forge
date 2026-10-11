import { defineConfig } from 'vite'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  build: {
    outDir: resolve(__dirname, '../dist/landing'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        terms: resolve(__dirname, 'terms.html'),
        privacy: resolve(__dirname, 'privacy.html'),
        pricing: resolve(__dirname, 'pricing.html'),
        support: resolve(__dirname, 'support.html')
      }
    }
  },
  server: {
    // Keep the preview usable alongside large Electron/server watch processes.
    watch: { usePolling: true, interval: 500 }
  }
})

