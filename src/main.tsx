import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './textSize'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary variant="page" label="App">
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
