import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    // Keep the preview usable alongside large Electron/server watch processes.
    watch: { usePolling: true, interval: 500 }
  }
})
