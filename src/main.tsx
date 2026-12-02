import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

const root = document.getElementById('root')
if (!root) {
  throw new Error('Soly test console is missing its root element.')
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
