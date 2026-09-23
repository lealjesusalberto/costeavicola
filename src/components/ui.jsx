import { X, CheckCircle2, AlertCircle } from 'lucide-react'

export function PageHeader({ title, subtitle, actions, bgImage, tag }) {
  if (bgImage) {
    return (
      <div
        className="page-header-banner"
        style={{
          backgroundImage: `linear-gradient(90deg, rgba(10, 38, 27, 0.95) 0%, rgba(21, 71, 52, 0.88) 55%, rgba(21, 71, 52, 0.35) 100%), url('${bgImage}')`
        }}
      >
        <div className="banner-content">
          {tag && (
            <div className="banner-tag">
              <span className="pulse-dot" /> {tag}
            </div>
          )}
          <h1 className="banner-title">{title}</h1>
          {subtitle && <p className="banner-subtitle">{subtitle}</p>}
        </div>
        {actions && <div className="banner-actions">{actions}</div>}
      </div>
    )
  }

  return (
    <div className="page-header">
      <div className="page-header-text">
        <div className="page-title-row">
          <span className="page-title-pill" />
          <h1>{title}</h1>
        </div>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  )
}

export function StatCard({ label, value, hint, tone = '', icon: Icon }) {
  return (
    <div className={`card stat ${tone ? 'stat-' + tone : ''}`}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {Icon && (
          <div className="stat-icon">
            <Icon size={16} />
          </div>
        )}
      </div>
      <span className="stat-value">{value}</span>
      {hint && <span className="stat-hint">{hint}</span>}
    </div>
  )
}

export function Badge({ tone = 'gray', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}

export function Modal({ title, onClose, children, width }) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal" style={width ? { maxWidth: width } : undefined}>
        {/* Barra superior de arrastre estilo Bottom Sheet móvil */}
        <div className="modal-handle-bar" />
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="btn-icon" onClick={onClose} aria-label="Cerrar">
            <X size={19} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export function Field({ label, children, hint, error }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
      {error && <small className="error-text">{error}</small>}
    </label>
  )
}

export function EmptyState({ children }) {
  return (
    <div className="empty-state-box">
      {children}
    </div>
  )
}

export function Toast({ message, type = 'success', onClose }) {
  if (!message) return null
  return (
    <div className={`app-toast toast-${type}`}>
      <div className="toast-content">
        {type === 'success' ? (
          <CheckCircle2 size={18} className="toast-icon" />
        ) : (
          <AlertCircle size={18} className="toast-icon" />
        )}
        <span>{message}</span>
      </div>
      {onClose && (
        <button className="toast-close" onClick={onClose}>
          <X size={14} />
        </button>
      )}
    </div>
  )
}
