import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      sourcemap: false, // <--- ADD THIS LINE
      minify: 'esbuild' // Ensures code is minified
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      sourcemap: false, // <--- ADD THIS LINE
      minify: 'esbuild' // Ensures code is minified
    }
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    build: {
      sourcemap: false, // <--- ADD THIS LINE
      minify: 'esbuild' // Ensures code is minified
    },

    plugins: [react(), tailwindcss()]
  }
})
