import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import App from './shell/App.tsx'

async function start() {
  // In a normal browser tab there is no Electron, so an in-memory stand-in is loaded for the preview. It is only part of the development server, never the build.
  if (import.meta.env.DEV && !window.aekumi) await import('./preview/webShim')

  // A file dropped where nothing takes it would replace the app with the file, so the window takes it and does nothing.
  const ignoreFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') && e.preventDefault()
  window.addEventListener('dragover', ignoreFiles)
  window.addEventListener('drop', ignoreFiles)

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

start()
