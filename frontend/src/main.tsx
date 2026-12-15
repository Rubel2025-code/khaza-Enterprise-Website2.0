import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
 
import App from './App.tsx'
import ConfigError from './components/ConfigError.tsx'
import { apiConfig } from './config/env.ts'

if (apiConfig.error) console.error(apiConfig.error)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {apiConfig.error ? <ConfigError message={apiConfig.error} /> : <App />}
  </StrictMode>,
)
