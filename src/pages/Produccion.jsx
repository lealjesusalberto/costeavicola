import { useMemo, useState, useEffect } from 'react'
import { getDb, insert, update, remove } from '../services/db'
import { useAuth } from '../context/AuthContext'
import { PageHeader, Modal, Field, Badge, EmptyState, StatCard, Toast, DateRangeFilter } from '../components/ui'
import { hoyISO, formatFecha } from '../utils/format'
import { Egg, Layers, CheckCircle, AlertTriangle, Plus, Filter, Trash2, Edit2, Clock, Calendar } from 'lucide-react'

const FORM_VACIO = {
  lote_id: '',
  fecha: hoyISO(),
  turno: 'jornada',
  total_huevos: '',
  aptos: '',
  rotos: '',
  sucios: '',
  observaciones: ''
}

export default function Produccion() {
  const { user, esAdmin, misGalpones: authGalpones } = useAuth()
  const misGalpones = authGalpones || user?.galpones || ['g1', 'g2', 'g3']
  const [version, setVersion] = useState(0)
  const data = useMemo(() => getDb(), [version])

  const [fFechaDesde, setFFechaDesde] = useState('')
  const [fFechaHasta, setFFechaHasta] = useState('')
  const [fLote, setFLote] = useState('')
  const [modalAbierto, setModalAbierto] = useState(false)
  const [editandoId, setEditandoId] = useState(null)
  const [form, setForm] = useState(FORM_VACIO)
  const [errorForm, setErrorForm] = useState('')
  const [toastMsg, setToastMsg] = useState('')

  const bump = () => setVersion((v) => v + 1)
  const set = (campo) => (e) => setForm({ ...form, [campo]: e.target.value })

  // Escuchar sincronización en tiempo real desde Firestore y localStorage
  useEffect(() => {
    const handleSync = () => bump()
    window.addEventListener('avicola_db_synced', handleSync)
    window.addEventListener('storage', handleSync)
    return () => {
      window.removeEventListener('avicola_db_synced', handleSync)
      window.removeEventListener('storage', handleSync)
    }
  }, [])

  const galponById = Object.fromEntries(data.galpones.map((g) => [g.id, g]))
  const usuarioById = Object.fromEntries(data.usuarios.map((u) => [u.id, u]))
  const loteById = Object.fromEntries(data.lotes.map((l) => [l.id, l]))

  // Permitir acceso a todos los lotes de gallinas ponedoras para registrar o ver postura
  const lotesPermitidos = data.lotes.filter(
    (l) => l.tipo_ave === 'ponedora' && l.estado === 'activo'
  )

  const registros = [...data.produccion]
    .filter((p) => {
      if (fFechaDesde && p.fecha < fFechaDesde) return false
      if (fFechaHasta && p.fecha > fFechaHasta) return false
      if (fLote && p.lote_id !== fLote) return false
      return true
    })
    .sort(
      (a, b) => b.fecha.localeCompare(a.fecha) || (b.created_at || '').localeCompare(a.created_at || '')
    )

  // Resumen del rango filtrado
  const hayFiltroRango = Boolean(fFechaDesde || fFechaHasta)
  const totalRangoHuevos = registros.reduce((s, p) => s + (Number(p.total_huevos) || 0), 0)
  const totalRangoCubetas = Math.floor(totalRangoHuevos / 30)
  const totalRangoAptos = registros.reduce((s, p) => s + (Number(p.aptos) || 0), 0)
  const pctAptosRango = totalRangoHuevos > 0 ? Math.round((totalRangoAptos / totalRangoHuevos) * 100) : 0

  // Métricas rápidas de hoy
  const hoyStr = hoyISO()
  const registrosHoy = data.produccion.filter((p) => p.fecha === hoyStr)
  const totalHoy = registrosHoy.reduce((s, p) => s + (Number(p.total_huevos) || 0), 0)
  const aptosHoy = registrosHoy.reduce((s, p) => s + (Number(p.aptos) || 0), 0)
  const cubetasHoy = Math.floor(totalHoy / 30)
  const pctAptosHoy = totalHoy > 0 ? Math.round((aptosHoy / totalHoy) * 100) : 0

  // Postura Hen-Day estimada para hoy
  const gallinasActivas = lotesPermitidos.reduce((s, l) => s + (Number(l.existencias) || 0), 0)
  const posturaHenDayHoy = gallinasActivas > 0 ? ((totalHoy / gallinasActivas) * 100).toFixed(1) : 0

  function abrirNuevo() {
    setEditandoId(null)
    setForm({ ...FORM_VACIO, fecha: hoyISO() })
    setErrorForm('')
    setModalAbierto(true)
  }

  function abrirEdicion(r) {
    setEditandoId(r.id)
    setForm({
      lote_id: r.lote_id,
      fecha: r.fecha,
      turno: r.turno || 'jornada',
      total_huevos: String(r.total_huevos),
      aptos: String(r.aptos),
      rotos: String(r.rotos),
      sucios: String(r.sucios),
      observaciones: r.observaciones || ''
    })
    setErrorForm('')
    setModalAbierto(true)
  }

  function puedeEditar(r) {
    return esAdmin || (r.registrado_por === user.id && r.fecha === hoyISO())
  }

  // Cálculo en vivo para el formulario
  const loteSeleccionado = form.lote_id ? loteById[form.lote_id] : null
  const existenciasLote = loteSeleccionado?.existencias || 0
  const totalFormNum = Number(form.total_huevos) || 0
  const posturaFormPct = existenciasLote > 0 ? ((totalFormNum / existenciasLote) * 100).toFixed(1) : 0

  function autocalcularTotal() {
    const a = Number(form.aptos) || 0
    const r = Number(form.rotos) || 0
    const s = Number(form.sucios) || 0
    setForm({ ...form, total_huevos: String(a + r + s) })
  }

  function guardar(e) {
    e.preventDefault()
    const total = Number(form.total_huevos) || 0
    const aptos = Number(form.aptos) || 0
    const rotos = Number(form.rotos) || 0
    const sucios = Number(form.sucios) || 0

    if (!form.lote_id) return setErrorForm('Selecciona un lote ponedor.')
    if (form.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')
    if (total <= 0) return setErrorForm('El total de huevos recolectados debe ser mayor a 0.')
    if (aptos + rotos + sucios > total) {
      return setErrorForm('La suma de aptos, rotos y sucios no puede superar el total recolectado.')
    }

    const duplicado = data.produccion.some(
      (p) =>
        p.lote_id === form.lote_id &&
        p.fecha === form.fecha &&
        (p.turno || 'jornada') === form.turno &&
        p.id !== editandoId
    )
    if (duplicado) {
      return setErrorForm('Ya existe un registro para este lote, fecha y turno.')
    }

    const editando = editandoId ? data.produccion.find((p) => p.id === editandoId) : null
    if (editando && !puedeEditar(editando)) {
      return setErrorForm('Solo puedes editar registros del día actual.')
    }

    const datos = {
      lote_id: form.lote_id,
      fecha: form.fecha,
      turno: form.turno,
      total_huevos: total,
      aptos,
      rotos,
      sucios,
      observaciones: form.observaciones.trim()
    }

    if (editandoId) {
      update('produccion', editandoId, datos)
      setToastMsg('✓ Recolección actualizada con éxito')
    } else {
      insert('produccion', { ...datos, registrado_por: user?.id || 'u_admin' })
      setToastMsg('✓ Recolección registrada exitosamente')
    }
    setModalAbierto(false)
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function eliminar(r) {
    if (!confirm(`¿Eliminar la recolección del ${formatFecha(r.fecha)} (${loteById[r.lote_id]?.codigo})?`)) return
    remove('produccion', r.id)
    setToastMsg('Recolección eliminada')
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

  return (
    <>
      <Toast message={toastMsg} onClose={() => setToastMsg('')} />
      <PageHeader
        title="Recolección de Huevos"
        subtitle="Control diario de postura, clasificación de aptos y mermas"
        tag="Recolección y Clasificación Diaria"
        bgImage="./images/header_produccion.jpg"
        actions={
          <button className="btn btn-primary" onClick={abrirNuevo}>
            <Plus size={18} /> Registrar Recolección
          </button>
        }
      />

      <div className="stat-grid">
        <StatCard
          label="Recolectado Hoy"
          value={`${totalHoy.toLocaleString('es-CO')} u.`}
          hint={`Cubetas: ${cubetasHoy}`}
          tone="green"
          icon={Egg}
        />
        <StatCard
          label="Cubetas (30u)"
          value={cubetasHoy}
          hint="Panales completos"
          tone="gold"
          icon={Layers}
        />
        <StatCard
          label="% Huevos Aptos"
          value={`${pctAptosHoy}%`}
          hint={`${aptosHoy.toLocaleString('es-CO')} comerciales`}
          tone="blue"
          icon={CheckCircle}
        />
        <StatCard
          label="Tasa de Postura"
          value={`${posturaHenDayHoy}%`}
          hint={`Base: ${gallinasActivas.toLocaleString('es-CO')} aves`}
          tone="purple"
          icon={AlertTriangle}
        />
      </div>

      {/* Filtro por Rango de Fechas en el Calendario */}
      <DateRangeFilter
        fechaDesde={fFechaDesde}
        setFechaDesde={setFFechaDesde}
        fechaHasta={fFechaHasta}
        setFechaHasta={setFFechaHasta}
        totalMatches={registros.length}
        label="Filtro de Recolección por Fechas (Desde - Hasta)"
        onReset={() => {
          setFFechaDesde('')
          setFFechaHasta('')
          setFLote('')
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 180px' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Lote:</span>
          <select
            value={fLote}
            onChange={(e) => setFLote(e.target.value)}
            style={{ flex: 1, padding: '7px 10px', fontSize: '0.84rem' }}
          >
            <option value="">Todos los lotes</option>
            {data.lotes
              .filter((l) => l.tipo_ave === 'ponedora' && (esAdmin || misGalpones.includes(l.galpon_id)))
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.codigo} ({l.existencias} aves)
                </option>
              ))}
          </select>
        </div>
      </DateRangeFilter>

      {/* Banner de consolidado cuando se filtra por rango de fechas */}
      {hayFiltroRango && registros.length > 0 && (
        <div
          className="card"
          style={{
            marginBottom: '14px',
            padding: '12px 16px',
            background: 'linear-gradient(135deg, rgba(21, 71, 52, 0.06) 0%, rgba(34, 197, 94, 0.1) 100%)',
            border: '1px solid var(--primary-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px'
          }}
        >
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
              Consolidado del Rango Seleccionado
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--primary)' }}>
              {totalRangoHuevos.toLocaleString('es-CO')} huevos{' '}
              <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                ({totalRangoCubetas} cubetas completas)
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <span className="badge badge-green" style={{ fontSize: '0.8rem', padding: '4px 9px' }}>
              ✓ {totalRangoAptos.toLocaleString('es-CO')} aptos ({pctAptosRango}%)
            </span>
            <span className="badge badge-gold" style={{ fontSize: '0.8rem', padding: '4px 9px' }}>
              {registros.length} recolecciones
            </span>
          </div>
        </div>
      )}

      {/* Lista Móvil Estilo App Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {registros.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '36px 16px' }}>
            <EmptyState>No hay recolecciones registradas con estos filtros.</EmptyState>
          </div>
        ) : (
          registros.map((r) => {
            const l = loteById[r.lote_id]
            const posturaLote = l && l.existencias > 0
              ? ((r.total_huevos / l.existencias) * 100).toFixed(1)
              : null
            const panales = Math.floor(r.total_huevos / 30)

            return (
              <div key={r.id} className="card" style={{ padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <strong style={{ fontSize: '1rem', color: 'var(--text-primary)' }}>
                        {formatFecha(r.fecha)}
                      </strong>
                      <Badge tone={r.turno === 'tarde' ? 'orange' : r.turno === 'mañana' ? 'gold' : 'blue'}>
                        {r.turno || 'jornada'}
                      </Badge>
                    </div>
                    <div className="muted" style={{ fontSize: '0.78rem', marginTop: '2px' }}>
                      Lote <strong>{l?.codigo || '-'}</strong> · {galponById[l?.galpon_id]?.nombre || 'Galpón'}
                    </div>
                  </div>

                  {posturaLote && (
                    <Badge tone={Number(posturaLote) >= 80 ? 'green' : Number(posturaLote) >= 65 ? 'gold' : 'red'}>
                      {posturaLote}% postura
                    </Badge>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', margin: '8px 0' }}>
                  <span style={{ fontSize: '1.5rem', fontWeight: 800, color: '#047857' }}>
                    {r.total_huevos.toLocaleString('es-CO')}
                  </span>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    huevos ({panales} cubetas + {r.total_huevos % 30} u.)
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px', fontSize: '0.75rem' }}>
                  <span className="badge badge-green">✓ {r.aptos} aptos</span>
                  {r.rotos > 0 && <span className="badge badge-red">✕ {r.rotos} rotos</span>}
                  {r.sucios > 0 && <span className="badge badge-gold">● {r.sucios} sucios</span>}
                </div>

                {r.observaciones && (
                  <div style={{ marginTop: '8px', fontSize: '0.78rem', color: 'var(--text-secondary)', background: 'var(--surface-tertiary)', padding: '6px 10px', borderRadius: '6px' }}>
                    {r.observaciones}
                  </div>
                )}

                {puedeEditar(r) && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '10px', borderTop: '1px solid var(--border-subtle)', paddingTop: '8px' }}>
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => abrirEdicion(r)}
                    >
                      <Edit2 size={13} /> Editar
                    </button>
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() => eliminar(r)}
                    >
                      <Trash2 size={13} /> Eliminar
                    </button>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {modalAbierto && (
        <Modal
          title={editandoId ? 'Editar Recolección' : 'Nueva Recolección de Huevos'}
          onClose={() => setModalAbierto(false)}
        >
          <form onSubmit={guardar}>
            <Field label="Lote de Gallinas Ponedoras">
              <select value={form.lote_id} onChange={set('lote_id')} required>
                <option value="">Selecciona un lote activo…</option>
                {lotesPermitidos.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.codigo} · {galponById[l.galpon_id]?.nombre} ({l.existencias.toLocaleString('es-CO')} aves)
                  </option>
                ))}
              </select>
            </Field>

            <div className="form-row">
              <Field label="Fecha">
                <input
                  type="date"
                  value={form.fecha}
                  onChange={set('fecha')}
                  max={hoyISO()}
                  required
                />
              </Field>
              <Field label="Turno / Jornada">
                <select value={form.turno} onChange={set('turno')} required>
                  <option value="jornada">Jornada Completa</option>
                  <option value="mañana">Turno Mañana</option>
                  <option value="tarde">Turno Tarde</option>
                </select>
              </Field>
            </div>

            <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '14px', marginBottom: '14px', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '0.82rem' }}>Clasificación de Calidad:</strong>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                  onClick={autocalcularTotal}
                >
                  Sumar al Total
                </button>
              </div>

              <div className="form-row">
                <Field label="Aptos (Comerciales)">
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={form.aptos}
                    onChange={set('aptos')}
                    required
                  />
                </Field>
                <Field label="Rotos / Rajados">
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={form.rotos}
                    onChange={set('rotos')}
                  />
                </Field>
                <Field label="Sucios / Inviables">
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={form.sucios}
                    onChange={set('sucios')}
                  />
                </Field>
              </div>
            </div>

            <div className="form-row">
              <Field label="Total Recolectado">
                <input
                  type="number"
                  min="1"
                  placeholder="0"
                  value={form.total_huevos}
                  onChange={set('total_huevos')}
                  required
                />
              </Field>

              {loteSeleccionado && (
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Tasa de Postura Estimada:
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                    <span style={{ fontSize: '1.3rem', fontWeight: 800, color: '#047857' }}>
                      {posturaFormPct}%
                    </span>
                    <small className="muted">
                      ({totalFormNum} / {existenciasLote} aves)
                    </small>
                  </div>
                </div>
              )}
            </div>

            <Field label="Observaciones">
              <textarea
                value={form.observaciones}
                onChange={set('observaciones')}
                placeholder="Novedades de la jornada..."
                rows={2}
              />
            </Field>

            {errorForm && <div className="alert alert-error">{errorForm}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setModalAbierto(false)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Guardar Recolección
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
