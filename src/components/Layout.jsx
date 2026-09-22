import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import {
  Home,
  Egg,
  Bird,
  BarChart3,
  CheckSquare,
  Users,
  LogOut,
  CheckCircle2,
  AlertCircle
} from 'lucide-react'

const NAV_ITEMS = [
  { to: '/', label: 'Inicio', icon: Home },
  { to: '/produccion', label: 'Huevos', icon: Egg },
  { to: '/inventario', label: 'Aves & Bajas', icon: Bird },
  { to: '/reportes', label: 'Reportes', icon: BarChart3 },
  { to: '/tareas', label: 'Tareas', icon: CheckSquare },
  { to: '/usuarios', label: 'Usuarios', icon: Users, roles: ['admin'], desktopOnly: true }
]

export default function Layout() {
  const { user, esAdmin, isFirebaseConfigured, logout } = useAuth()
  const nav = useNavigate()

  const allowedNav = NAV_ITEMS.filter((i) => !i.roles || i.roles.includes(user.rol))
  const mobileNav = allowedNav.filter((i) => !i.desktopOnly)

  return (
    <div className="app-container">
      {/* Sidebar para pantallas de escritorio */}
      <aside className="desktop-sidebar">
        <div className="brand">
          <div className="brand-logo" style={{ width: '40px', height: '40px', borderRadius: '12px' }}>
            AC
          </div>
          <div>
            <strong style={{ fontSize: '1.05rem', color: '#fff' }}>Avícola Coste</strong>
            <small style={{ color: '#a7f3d0' }}>Control Avícola Integral</small>
          </div>
        </div>

        <nav>
          {allowedNav.map((i) => {
            const Icon = i.icon
            return (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.to === '/'}
                className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}
              >
                <Icon size={18} />
                <span>{i.label}</span>
              </NavLink>
            )
          })}
        </nav>

        <div className="sidebar-foot">
          {isFirebaseConfigured ? (
            <span className="firebase-badge connected">
              <CheckCircle2 size={12} /> Firebase Auth Activo
            </span>
          ) : (
            <span className="firebase-badge demo">
              <AlertCircle size={12} /> Modo Local
            </span>
          )}
          <span style={{ opacity: 0.75, fontSize: '0.72rem' }}>
            Versión Móvil App 2.0
          </span>
        </div>
      </aside>

      {/* Contenedor Principal (Móvil First) */}
      <div className="app-content-wrapper">
        {/* Barra superior estilo App Nativa */}
        <header className="app-topbar">
          <div className="topbar-brand-mobile">
            <div className="brand-icon-mini">AC</div>
            <div className="topbar-title-wrap">
              <strong>Avícola Coste</strong>
              <small>{esAdmin ? 'Panel Administrador' : 'Panel de Campo'}</small>
            </div>
          </div>

          <div className="topbar-actions">
            <div className="user-badge-pill">
              <div className="user-avatar-circle">
                {user?.nombre ? user.nombre.slice(0, 2).toUpperCase() : 'AC'}
              </div>
              <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                {user?.nombre?.split(' ')[0] || 'Admin'}
              </span>
            </div>

            <button
              className="btn-icon"
              title="Cerrar sesión"
              style={{ color: 'var(--text-secondary)' }}
              onClick={async () => {
                await logout()
                nav('/login')
              }}
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>

        {/* Pantalla Activa */}
        <main className="app-screen">
          <Outlet />
        </main>

        {/* Barra Inferior Nativa en Móvil (Bottom Navigation) */}
        <nav className="bottom-nav">
          {mobileNav.map((i) => {
            const Icon = i.icon
            return (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.to === '/'}
                className={({ isActive }) => 'bottom-nav-item' + (isActive ? ' active' : '')}
              >
                <Icon />
                <span>{i.label}</span>
              </NavLink>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
