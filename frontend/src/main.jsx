import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles/theme.css'
import { initTheme } from './lib/theme'
import { initLang } from './i18n'

// before the first render, so the page never paints in the wrong one
initTheme()
initLang()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
