import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  const apiUrl = env.VITE_API_URL || 'http://localhost:3001/api'
  const apiOrigin = new URL(apiUrl).origin
  const cspPlugin = {
    name: 'api-csp',
    transformIndexHtml: (html) => html.replace('http://localhost:3001', apiOrigin)
  }

  return {
    main: {
      plugins: [externalizeDepsPlugin()],
      define: {
        'process.env.GOOGLE_CLIENT_ID': JSON.stringify(env.GOOGLE_CLIENT_ID),
        'process.env.VITE_API_URL': JSON.stringify(apiUrl),
        'process.env.BACKEND_URL': JSON.stringify(apiOrigin),
        'process.env.VITE_APP_SECRET': JSON.stringify(env.VITE_APP_SECRET)
      },
      build: {
        sourcemap: false, // <--- ADD THIS LINE
        minify: 'esbuild' // Ensures code is minified
      }
    },
    preload: {
      plugins: [externalizeDepsPlugin({ exclude: ['@electron-toolkit/preload'] })],
      build: {
        sourcemap: false, // <--- ADD THIS LINE
        minify: 'esbuild' // Ensures code is minified
      }
    },
    renderer: {
      resolve: {
        alias: {
          '@renderer': resolve('src/renderer/src')
        },
        dedupe: ['react', 'react-dom']
      },
      optimizeDeps: {
        include: ['react', 'react-dom']
      },
      worker: {
        format: 'es'
      },
      build: {
        sourcemap: false, // <--- ADD THIS LINE
        minify: 'esbuild' // Ensures code is minified
      },

      plugins: [react(), tailwindcss(), cspPlugin]
    }
  }
})
