import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startSyncLoop } from './sync'

if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js')
}
startSyncLoop()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
