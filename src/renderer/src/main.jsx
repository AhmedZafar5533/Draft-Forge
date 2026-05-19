import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

import ErrorBoundary from './components/error/ErrorBoundary'

// Renderer-side periodic Garbage Collection to keep memory footprint extremely compact
if (typeof window.gc === 'function') {
  setInterval(() => {
    try {
      window.gc();
      console.log('[Renderer] Periodic Garbage collection triggered successfully');
    } catch (e) {
      console.error('[Renderer] Periodic GC failed:', e);
    }
  }, 60000);
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
)
