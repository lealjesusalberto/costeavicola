import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './context/AuthContext'
import './styles.css'

// Si el usuario ingresa por una ruta directa sin hash (ej: /reportes), transferir a la ruta hash correspondiente
if (!window.location.hash && window.location.pathname) {
  const parts = window.location.pathname.split('/').filter(Boolean)
  const lastPart = parts[parts.length - 1]
  const knownRoutes = ['produccion', 'inventario', 'reportes', 'tareas', 'usuarios', 'login']
  if (lastPart && knownRoutes.includes(lastPart)) {
    window.location.hash = '#/' + lastPart
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </HashRouter>
  </React.StrictMode>
)

