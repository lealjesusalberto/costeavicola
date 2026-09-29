import { X, CheckCircle2, AlertCircle, Calendar, RotateCcw } from 'lucide-react'
import { hoyISO, ayerISO, isoRelativo, inicioMesISO, formatFecha } from '../utils/format'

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

export function DateRangeFilter({
  fechaDesde,
  setFechaDesde,
  fechaHasta,
  setFechaHasta,
  onReset,
  totalMatches,
  label = 'Filtro por Rango de Fechas',
  children
}) {
  const activo = Boolean(fechaDesde || fechaHasta)
  const hoy = hoyISO()
  const ayer = ayerISO()

  const setHoy = () => {
    setFechaDesde(hoy)
    setFechaHasta(hoy)
  }

  const setAyer = () => {
    setFechaDesde(ayer)
    setFechaHasta(ayer)
  }

  const setUltimos7 = () => {
    setFechaDesde(isoRelativo(7))
    setFechaHasta(hoy)
  }

  const setEsteMes = () => {
    setFechaDesde(inicioMesISO())
    setFechaHasta(hoy)
  }

  const handleLimpiar = () => {
    setFechaDesde('')
    setFechaHasta('')
    if (onReset) onReset()
  }

  return (
    <div className="card date-range-card" style={{ marginBottom: '16px', padding: '14px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.86rem' }}>
          <Calendar size={16} style={{ color: 'var(--primary-accent)' }} />
          <span>{label}</span>
          {typeof totalMatches === 'number' && (
            <span className="badge badge-gray" style={{ fontSize: '0.72rem', padding: '2px 7px' }}>
              {totalMatches} {totalMatches === 1 ? 'resultado' : 'resultados'}
            </span>
          )}
        </div>

        {/* Botones de selección rápida (Presets) */}
        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${fechaDesde === hoy && fechaHasta === hoy ? 'btn-primary' : 'btn-outline'}`}
            style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '99px' }}
            onClick={setHoy}
          >
            Hoy
          </button>
          <button
            type="button"
            className={`btn btn-sm ${fechaDesde === ayer && fechaHasta === ayer ? 'btn-primary' : 'btn-outline'}`}
            style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '99px' }}
            onClick={setAyer}
          >
            Ayer
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '99px' }}
            onClick={setUltimos7}
          >
            7 Días
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '99px' }}
            onClick={setEsteMes}
          >
            Este Mes
          </button>
          {activo && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '99px', color: 'var(--accent-red)', borderColor: 'rgba(239, 68, 68, 0.4)' }}
              onClick={handleLimpiar}
              title="Restablecer fechas"
            >
              <RotateCcw size={12} /> Limpiar
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 150px' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', minWidth: '42px' }}>Desde:</span>
          <input
            type="date"
            value={fechaDesde || ''}
            max={fechaHasta || hoy}
            onChange={(e) => setFechaDesde(e.target.value)}
            style={{ flex: 1, padding: '7px 10px', fontSize: '0.84rem' }}
            title="Fecha inicial del rango"
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 150px' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', minWidth: '42px' }}>Hasta:</span>
          <input
            type="date"
            value={fechaHasta || ''}
            min={fechaDesde || undefined}
            max={hoy}
            onChange={(e) => setFechaHasta(e.target.value)}
            style={{ flex: 1, padding: '7px 10px', fontSize: '0.84rem' }}
            title="Fecha final del rango"
          />
        </div>

        {children}
      </div>

      {activo && (
        <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed var(--border)', fontSize: '0.77rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
          <span>
            Filtrando desde <strong>{fechaDesde ? formatFecha(fechaDesde) : 'El inicio'}</strong> hasta <strong>{fechaHasta ? formatFecha(fechaHasta) : 'Hoy'}</strong>
          </span>
        </div>
      )}
    </div>
  )
}
