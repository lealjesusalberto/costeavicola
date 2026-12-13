import { useState, useEffect } from 'react'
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
  AlertCircle,
  Smartphone,
  Syringe,
  Wheat,
  Package,
  DollarSign,
  Settings
} from 'lucide-react'

const NAV_ITEMS = [
  { to: '/', label: 'Inicio', icon: Home },
  { to: '/lotes', label: 'Lotes de aves', icon: Bird },
  { to: '/alimentacion', label: 'Alimentación', icon: Wheat },
  { to: '/produccion', label: 'Producción de huevos', icon: Egg },
  { to: '/inventario', label: 'Inventario', icon: Package },
  { to: '/finanzas', label: 'Ingresos y gastos', icon: DollarSign },
  { to: '/reportes', label: 'Reportes', icon: BarChart3 },
  { to: '/tareas', label: 'Alertas y tareas', icon: CheckSquare },
  { to: '/configuracion', label: 'Configuración', icon: Settings, desktopOnly: true }
]

export default function Layout() {
  const { user, esAdmin, isFirebaseConfigured, logout } = useAuth()
  const nav = useNavigate()
  const [deferredPrompt, setDeferredPrompt] = useState(null)

  useEffect(() => {
    const handleBeforeInstall = (e) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }
    const handleAppInstalled = () => {
      setDeferredPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleAppInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  const handleInstallPWA = async () => {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === 'accepted') {
      setDeferredPrompt(null)
    }
  }

  const userRol = user?.rol || 'trabajador'
  const allowedNav = NAV_ITEMS.filter((i) => !i.roles || i.roles.includes(userRol))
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
          {deferredPrompt && (
            <button
              className="btn btn-outline"
              onClick={handleInstallPWA}
              style={{
                width: '100%',
                justifyContent: 'center',
                marginBottom: '10px',
                fontSize: '0.8rem',
                padding: '8px 12px',
                borderColor: 'var(--accent-gold)',
                color: 'var(--accent-gold)',
                background: 'rgba(245, 158, 11, 0.1)'
              }}
            >
              <Smartphone size={15} /> Instalar App PWA
            </button>
          )}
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
        {/* Barra superior estilo App Nativa (Inspirada en Guía de Referencia) */}
        <header className="app-topbar">
          <div className="topbar-user-profile">
            <div className="topbar-avatar">
              {user?.nombre ? user.nombre.slice(0, 2).toUpperCase() : 'AC'}
            </div>
            <div className="topbar-user-info">
              <span className="topbar-greeting">Avícola Coste</span>
              <strong className="topbar-username">
                {user?.nombre?.split(' ')[0] || 'Administrador'}
              </strong>
            </div>
          </div>

          <div className="topbar-actions">
            {deferredPrompt && (
              <button
                className="topbar-circle-btn install-btn"
                onClick={handleInstallPWA}
                title="Instalar App Avícola Coste"
              >
                <Smartphone size={16} />
                <span className="install-label">Instalar</span>
              </button>
            )}

            <button
              className="topbar-circle-btn"
              title="Configuración"
              onClick={() => nav('/configuracion')}
            >
              <Settings size={16} />
            </button>

            <button
              className="topbar-circle-btn"
              title="Cerrar sesión"
              onClick={async () => {
                await logout()
                nav('/login')
              }}
            >
              <LogOut size={16} />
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
