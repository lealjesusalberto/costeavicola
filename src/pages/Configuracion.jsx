import { useMemo, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getDb, getConfig, insert, update } from '../services/db'
import { obtenerTasasDesdeApi, getTasaActiva } from '../services/tasas'
import { useAuth } from '../context/AuthContext'
import { PageHeader, Modal, Field, Badge, EmptyState, Toast } from '../components/ui'
import { formatFechaHora } from '../utils/format'
import { Settings, Bell, Warehouse, Users, History, Plus, Edit2, RefreshCw } from 'lucide-react'

export default function Configuracion() {
  const { esAdmin } = useAuth()
  const [version, setVersion] = useState(0)
  const data = useMemo(() => getDb(), [version])
  const config = getConfig()

  const [tab, setTab] = useState('general')
  const [modalGalpon, setModalGalpon] = useState(null)
  const [cargandoTasa, setCargandoTasa] = useState(false)
  const [errorForm, setErrorForm] = useState('')
  const [toastMsg, setToastMsg] = useState('')

  const bump = () => setVersion((v) => v + 1)

  async function actualizarTasas() {
    setCargandoTasa(true)
    setErrorForm('')
    try {
      await obtenerTasasDesdeApi()
      setToastMsg('✓ Tasas actualizadas desde API')
      bump()
      setTimeout(() => setToastMsg(''), 3000)
    } catch (err) {
      setErrorForm(err.message || 'No se pudo consultar la API de tasas.')
    } finally {
      setCargandoTasa(false)
    }
  }

  useEffect(() => {
    const handleSync = () => bump()
    window.addEventListener('avicola_db_synced', handleSync)
    window.addEventListener('storage', handleSync)
    return () => {
      window.removeEventListener('avicola_db_synced', handleSync)
      window.removeEventListener('storage', handleSync)
    }
  }, [])

  const usuarioById = Object.fromEntries((data.usuarios || []).map((u) => [u.id, u]))
  const auditoria = [...(data.auditoria || [])].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))

  function guardarGeneral(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    const pctEng = Number(f.dist_general_engorde_pct) || 0
    const pctPon = Number(f.dist_general_ponedoras_pct) || 0
    if (pctEng + pctPon !== 100) {
      return setErrorForm('Los porcentajes de distribución para Engorde y Ponedoras deben sumar 100%.')
    }
    setErrorForm('')
    update('configuracion', 'config_general', {
      moneda_principal: f.moneda_principal || 'USD',
      tasa_fuente_activa: f.tasa_fuente_activa || 'bcv',
      tasa_manual: f.tasa_manual ? Number(f.tasa_manual) : (config.tasa_manual || 0),
      dist_general_engorde_pct: pctEng,
      dist_general_ponedoras_pct: pctPon,
      control_existencias_huevos: f.control_existencias_huevos === 'on'
    })
    setToastMsg('✓ Configuración general guardada')
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

  function guardarAlertas(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    update('configuracion', 'config_general', {
      dias_aviso_alimento: Number(f.dias_aviso_alimento) || 2,
      dias_aviso_beneficio: Number(f.dias_aviso_beneficio) || 5,
      dias_sin_pesaje: Number(f.dias_sin_pesaje) || 7,
      dias_sin_produccion: Number(f.dias_sin_produccion) || 2,
      dias_sin_movimientos: Number(f.dias_sin_movimientos) || 7
    })
    setToastMsg('✓ Umbrales de alertas actualizados')
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

  function guardarGalpon(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    if (!f.nombre.trim() || !f.codigo.trim()) return setErrorForm('Nombre y código son obligatorios.')
    const datos = {
      codigo: f.codigo.trim(),
      nombre: f.nombre.trim(),
      capacidad: Number(f.capacidad) || 0,
      activo: true
    }
    if (modalGalpon?.id) {
      update('galpones', modalGalpon.id, datos)
      setToastMsg('✓ Galpón actualizado')
    } else {
      insert('galpones', datos)
      setToastMsg('✓ Galpón creado')
    }
    setModalGalpon(null)
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

  return (
    <>
      <Toast message={toastMsg} onClose={() => setToastMsg('')} />
      <PageHeader
        title="Configuración"
        subtitle="Moneda, distribución de gastos generales, umbrales de alertas, galpones y auditoría"
        tag="Parámetros del Sistema"
        bgImage="./images/header_galpones.jpg"
        actions={
          esAdmin && (
            <Link to="/usuarios" className="btn btn-primary btn-sm">
              <Users size={15} /> Gestionar Usuarios
            </Link>
          )
        }
      />

      <div className="tabs">
        <button className={`tab-btn ${tab === 'general' ? 'active' : ''}`} onClick={() => setTab('general')}>
          <Settings size={15} /> General y Moneda
        </button>
        <button className={`tab-btn ${tab === 'alertas' ? 'active' : ''}`} onClick={() => setTab('alertas')}>
          <Bell size={15} /> Umbrales de Alertas
        </button>
        <button className={`tab-btn ${tab === 'galpones' ? 'active' : ''}`} onClick={() => setTab('galpones')}>
          <Warehouse size={15} /> Galpones ({(data.galpones || []).length})
        </button>
        <button className={`tab-btn ${tab === 'auditoria' ? 'active' : ''}`} onClick={() => setTab('auditoria')}>
          <History size={15} /> Historial ({auditoria.length})
        </button>
      </div>

      {tab === 'general' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '640px' }}>
          <div className="card" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
              <h2>Tasas de Cambio desde API (USD / Bs)</h2>
              <button type="button" className="btn btn-outline btn-sm" onClick={actualizarTasas} disabled={cargandoTasa}>
                <RefreshCw size={14} /> {cargandoTasa ? 'Consultando…' : 'Actualizar desde API'}
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', fontSize: '0.84rem' }}>
              <div className="card" style={{ padding: '10px 12px', background: 'var(--surface-secondary)' }}>
                <div className="muted">BCV Oficial</div>
                <strong style={{ fontSize: '1.05rem', color: '#047857' }}>
                  {config.tasa_bcv ? `Bs ${Number(config.tasa_bcv).toLocaleString('es-VE', { minimumFractionDigits: 2 })}` : 'Sin consultar'}
                </strong>
              </div>
              <div className="card" style={{ padding: '10px 12px', background: 'var(--surface-secondary)' }}>
                <div className="muted">USDT Binance (P2P)</div>
                <strong style={{ fontSize: '1.05rem', color: '#2563eb' }}>
                  {(config.tasa_usdt_binance || config.tasa_paralelo)
                    ? `Bs ${Number(config.tasa_usdt_binance || config.tasa_paralelo).toLocaleString('es-VE', { minimumFractionDigits: 2 })}`
                    : 'Sin consultar'}
                </strong>
                {config.tasa_usdt_compra > 0 && config.tasa_usdt_venta > 0 && (
                  <div className="muted" style={{ fontSize: '0.7rem' }}>
                    Compra: {config.tasa_usdt_compra} · Venta: {config.tasa_usdt_venta}
                  </div>
                )}
              </div>
              <div className="card" style={{ padding: '10px 12px', background: 'var(--surface-secondary)' }}>
                <div className="muted">Tasa Activa</div>
                <strong>
                  {getTasaActiva(config).valor > 0
                    ? `Bs ${getTasaActiva(config).valor.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`
                    : 'Sin tasa'}
                </strong>
                <div className="muted" style={{ fontSize: '0.72rem' }}>{getTasaActiva(config).fuente}</div>
              </div>
            </div>
            {config.tasa_actualizada_at && (
              <div className="muted" style={{ fontSize: '0.75rem', marginTop: '8px' }}>
                Última actualización: {formatFechaHora(config.tasa_actualizada_at)} ({config.tasa_origen || 'API'})
              </div>
            )}
          </div>

          <form onSubmit={guardarGeneral} className="card" style={{ padding: '16px' }}>
            <h2 style={{ marginBottom: '12px' }}>Moneda y Finanzas</h2>
            <div className="form-row">
              <Field label="Moneda principal por defecto" hint="USD y Bs se guardan por separado.">
                <select name="moneda_principal" defaultValue={config.moneda_principal || 'USD'}>
                  <option value="USD">Dólares (USD)</option>
                  <option value="Bs">Bolívares (Bs)</option>
                </select>
              </Field>
              <Field label="Tasa de referencia activa">
                <select name="tasa_fuente_activa" defaultValue={config.tasa_fuente_activa || 'bcv'}>
                  <option value="bcv">BCV Oficial (API)</option>
                  <option value="usdt">USDT Binance P2P (API)</option>
                  <option value="manual">Manual</option>
                </select>
              </Field>
              <Field label="Tasa manual (opcional)" hint="Solo si eliges Manual">
                <input type="number" step="0.01" min="0" name="tasa_manual" defaultValue={config.tasa_manual || ''} placeholder="Ej.: 940.00" />
              </Field>
            </div>

            <div className="form-row">
              <Field label="% Gastos Generales → Engorde">
                <input type="number" min="0" max="100" name="dist_general_engorde_pct" defaultValue={config.dist_general_engorde_pct ?? 50} required />
              </Field>
              <Field label="% Gastos Generales → Ponedoras">
                <input type="number" min="0" max="100" name="dist_general_ponedoras_pct" defaultValue={config.dist_general_ponedoras_pct ?? 50} required />
              </Field>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.86rem', margin: '10px 0 14px' }}>
              <input type="checkbox" name="control_existencias_huevos" defaultChecked={config.control_existencias_huevos !== false} />
              Habilitar control de inventario/existencias de huevos (ventas y salidas)
            </label>

            {errorForm && <div className="alert alert-error">{errorForm}</div>}
            <button type="submit" className="btn btn-primary">Guardar Configuración</button>
          </form>
        </div>
      )}

      {tab === 'alertas' && (
        <form onSubmit={guardarAlertas} className="card" style={{ padding: '16px', maxWidth: '640px' }}>
          <h2 style={{ marginBottom: '12px' }}>Umbrales de Alertas Automáticas</h2>
          <div className="form-row">
            <Field label="Días previos aviso cambio alimento">
              <input type="number" min="0" name="dias_aviso_alimento" defaultValue={config.dias_aviso_alimento ?? 2} />
            </Field>
            <Field label="Días previos aviso beneficio">
              <input type="number" min="0" name="dias_aviso_beneficio" defaultValue={config.dias_aviso_beneficio ?? 5} />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Días sin pesaje para alertar (Engorde)">
              <input type="number" min="1" name="dias_sin_pesaje" defaultValue={config.dias_sin_pesaje ?? 7} />
            </Field>
            <Field label="Días sin registro de huevos (Ponedoras)">
              <input type="number" min="1" name="dias_sin_produccion" defaultValue={config.dias_sin_produccion ?? 2} />
            </Field>
          </div>
          <Field label="Días de lote activo sin movimientos">
            <input type="number" min="1" name="dias_sin_movimientos" defaultValue={config.dias_sin_movimientos ?? 7} />
          </Field>
          <button type="submit" className="btn btn-primary" style={{ marginTop: '10px' }}>Guardar Umbrales</button>
        </form>
      )}

      {tab === 'galpones' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {esAdmin && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-primary btn-sm" onClick={() => { setErrorForm(''); setModalGalpon({}) }}>
                <Plus size={14} /> Nuevo Galpón
              </button>
            </div>
          )}
          {(data.galpones || []).map((g) => (
            <div key={g.id} className="card" style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong>{g.codigo} · {g.nombre}</strong>
                <div className="muted" style={{ fontSize: '0.8rem' }}>Capacidad: {Number(g.capacidad).toLocaleString('es-CO')} aves</div>
              </div>
              {esAdmin && (
                <button className="btn btn-outline btn-sm" onClick={() => { setErrorForm(''); setModalGalpon(g) }}>
                  <Edit2 size={13} /> Editar
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'auditoria' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {auditoria.length === 0 ? (
            <EmptyState>No hay cambios registrados en el historial de auditoría aún.</EmptyState>
          ) : (
            auditoria.slice(0, 50).map((a) => (
              <div key={a.id} className="card" style={{ padding: '10px 14px', fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                  <div>
                    <Badge tone="blue">{a.entidad}</Badge>{' '}
                    <Badge tone="gray">{a.accion}</Badge>{' '}
                    <strong>{a.detalle}</strong>
                  </div>
                  <span className="muted">{formatFechaHora(a.fecha)} · {usuarioById[a.usuario_id]?.nombre || 'Usuario'}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {modalGalpon && (
        <Modal title={modalGalpon.id ? `Editar ${modalGalpon.nombre}` : 'Nuevo Galpón'} onClose={() => setModalGalpon(null)}>
          <form onSubmit={guardarGalpon}>
            <div className="form-row">
              <Field label="Código">
                <input name="codigo" defaultValue={modalGalpon.codigo || ''} placeholder="GP-4" required />
              </Field>
              <Field label="Nombre">
                <input name="nombre" defaultValue={modalGalpon.nombre || ''} placeholder="Galpón 4" required />
              </Field>
            </div>
            <Field label="Capacidad (aves)">
              <input type="number" min="1" name="capacidad" defaultValue={modalGalpon.capacidad ?? 2500} required />
            </Field>
            {errorForm && <div className="alert alert-error">{errorForm}</div>}
            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => setModalGalpon(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Guardar Galpón</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
