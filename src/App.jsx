import { Routes, Route, Navigate } from 'react-router-dom'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Produccion from './pages/Produccion'
import Lotes from './pages/Inventario'
import Alimentacion from './pages/Alimentacion'
import Insumos from './pages/Insumos'
import Finanzas from './pages/Finanzas'
import Reportes from './pages/Reportes'
import Tareas from './pages/Tareas'
import Configuracion from './pages/Configuracion'
import Usuarios from './pages/Usuarios'
import Vacunacion from './pages/Vacunacion'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<Dashboard />} />
        <Route path="/lotes" element={<Lotes />} />
        <Route path="/alimentacion" element={<Alimentacion />} />
        <Route path="/produccion" element={<Produccion />} />
        <Route path="/inventario" element={<Insumos />} />
        <Route path="/insumos" element={<Insumos />} />
        <Route path="/finanzas" element={<Finanzas />} />
        <Route path="/vacunacion" element={<Vacunacion />} />
        <Route path="/reportes" element={<Reportes />} />
        <Route path="/tareas" element={<Tareas />} />
        <Route path="/configuracion" element={<Configuracion />} />
        <Route
          path="/usuarios"
          element={
            <ProtectedRoute roles={['admin']}>
              <Usuarios />
            </ProtectedRoute>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
