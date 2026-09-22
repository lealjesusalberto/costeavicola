import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Modal, Field } from '../components/ui'

export default function Login() {
  const { user, login, resetPassword, loading } = useAuth()
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Modal de recuperación de contraseña
  const [modalReset, setModalReset] = useState(false)
  const [resetEmail, setResetEmail] = useState('')
  const [resetStatus, setResetStatus] = useState({ error: '', ok: '' })

  if (loading) {
    return (
      <div className="login-wrap">
        <div style={{ color: '#fff', fontSize: '1.1rem', fontWeight: 600 }}>
          Iniciando sistema...
        </div>
      </div>
    )
  }

  if (user) return <Navigate to="/" replace />

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    const r = await login(email, pass)
    setSubmitting(false)
    if (!r.ok) setError(r.error)
  }

  async function handleResetPassword(e) {
    e.preventDefault()
    setResetStatus({ error: '', ok: '' })
    if (!resetEmail) {
      return setResetStatus({ error: 'Ingresa tu correo electrónico', ok: '' })
    }
    const r = await resetPassword(resetEmail)
    if (r.ok) {
      setResetStatus({
        error: '',
        ok: 'Se ha enviado un correo con instrucciones para restablecer tu contraseña.'
      })
    } else {
      setResetStatus({ error: r.error, ok: '' })
    }
  }

  function llenarAdmin() {
    setEmail('costeavicola@admin.com')
    setPass('coste123')
    setError('')
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        {/* Banner Fotográfico de la Granja */}
        <div className="login-header-banner">
          <div className="login-header-content">
            <div className="brand-logo">AC</div>
          </div>
        </div>

        <div className="login-body">
          <div className="login-brand">
            <h1>Avícola Coste</h1>
            <p className="muted">Acceso Administrativo</p>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <label className="field">
              <span>Correo de Administrador</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="costeavicola@admin.com"
                required
                autoComplete="email"
              />
            </label>

            <label className="field">
              <span>Contraseña</span>
              <input
                type="password"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                placeholder="••••••••"
                required
                autoComplete="current-password"
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '22px', marginTop: '6px' }}>
              <button
                type="button"
                className="btn-icon"
                style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: 0 }}
                onClick={llenarAdmin}
              >
                👑 Cargar credenciales
              </button>
              <button
                type="button"
                className="btn-icon"
                style={{ fontSize: '0.78rem', color: 'var(--primary)', padding: 0 }}
                onClick={() => {
                  setResetEmail(email)
                  setResetStatus({ error: '', ok: '' })
                  setModalReset(true)
                }}
              >
                ¿Olvidaste tu contraseña?
              </button>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={submitting}
              style={{ height: '46px', fontSize: '0.95rem', fontWeight: 600 }}
            >
              {submitting ? 'Iniciando sesión...' : 'Iniciar Sesión'}
            </button>
          </form>
        </div>
      </div>

      {modalReset && (
        <Modal title="Restablecer Contraseña" onClose={() => setModalReset(false)}>
          <form onSubmit={handleResetPassword}>
            <p className="muted" style={{ marginBottom: '14px' }}>
              Ingresa el correo del administrador. Te enviaremos un enlace oficial de Firebase para restablecer tu contraseña.
            </p>
            {resetStatus.error && (
              <div className="alert alert-error">{resetStatus.error}</div>
            )}
            {resetStatus.ok && (
              <div className="alert alert-success">{resetStatus.ok}</div>
            )}
            <Field label="Correo electrónico">
              <input
                type="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="costeavicola@admin.com"
                required
              />
            </Field>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setModalReset(false)}
              >
                Cerrar
              </button>
              <button type="submit" className="btn btn-primary">
                Enviar enlace
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
