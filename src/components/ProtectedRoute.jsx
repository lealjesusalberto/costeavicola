import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="app-splash-screen">
        <div className="app-splash-card">
          <div className="app-splash-logo">AC</div>
          <div className="app-splash-title">Avícola Coste</div>
          <div className="app-splash-subtitle">Cargando sistema...</div>
          <div className="app-splash-spinner" />
        </div>
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />
  if (roles && !roles.includes(user.rol)) return <Navigate to="/" replace />
  return children
}
