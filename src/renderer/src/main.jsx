import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

// DEBUG: Trace context menu events
window.addEventListener('contextmenu', (e) => {
    console.log('[Renderer] Context Menu Click:', {
        target: e.target,
        defaultPrevented: e.defaultPrevented,
        path: e.path || (e.composedPath && e.composedPath())
    })
}, true) // Capture phase to see it even if stopped? No, bubbling is better to see if it was prevented. Let's use false but check defaultPrevented. wait, if stopPropagation is called, bubbling won't reach here? 
// Actually, let's use Capture to see it FIRST, then another on Bubble to see if it survived.

window.addEventListener('contextmenu', (e) => {
    console.log('[Renderer] Context Menu CAPTURED (Start):', e.target)
}, true)

window.addEventListener('contextmenu', (e) => {
    console.log('[Renderer] Context Menu BUBBLED (End):', {
        prevented: e.defaultPrevented,
        target: e.target
    })
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)
