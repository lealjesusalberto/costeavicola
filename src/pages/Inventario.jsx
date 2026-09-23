import { useMemo, useState, useEffect } from 'react'
import { getDb, insert, update, remove } from '../services/db'
import { useAuth } from '../context/AuthContext'
import { PageHeader, Modal, Field, Badge, EmptyState, StatCard, Toast } from '../components/ui'
import { hoyISO, formatFecha, formatFechaHora, edadSemanas } from '../utils/format'
import {
  Bird,
  Skull,
  Warehouse,
  ArrowRightLeft,
  Plus,
  AlertTriangle,
  HeartPulse,
  TrendingDown,
  Layers,
  Edit2,
  Trash2
} from 'lucide-react'

const TIPO_TONE = {
  ponedora: 'green',
  engorde: 'orange'
}
const MOV_TONE = {
  ingreso: 'green',
  mortalidad: 'red',
  venta: 'blue',
  descarte: 'orange',
  traslado: 'purple'
}
const MOV_LABEL = {
  ingreso: 'Ingreso',
  mortalidad: 'Mortalidad / Deceso',
  venta: 'Venta',
  descarte: 'Descarte',
  traslado: 'Traslado'
}
const TIPOS_MOVIMIENTO = ['ingreso', 'mortalidad', 'venta', 'descarte', 'traslado']

const CAUSAS_DECESO = [
  'Estrés calórico / térmico',
  'Problemas respiratorios',
  'Prolapso / Canibalismo / Picaje',
  'Descarte por vejez / agotamiento',
  'Aplastamiento accidental',
  'Trastorno digestivo / impacto',
  'Depredador / Roedor',
  'Causa indeterminada'
]

export default function Inventario() {
  const { user, esAdmin } = useAuth()
  const [version, setVersion] = useState(0)
  const data = useMemo(() => getDb(), [version])

  const [tab, setTab] = useState('lotes')
  const [modalLote, setModalLote] = useState(null)
  const [modalMov, setModalMov] = useState(null)
  const [modalDeceso, setModalDeceso] = useState(false)
  const [modalGalpon, setModalGalpon] = useState(null)
  const [errorForm, setErrorForm] = useState('')
  const [fLoteDeceso, setFLoteDeceso] = useState('')
  const [toastMsg, setToastMsg] = useState('')

  const bump = () => setVersion((v) => v + 1)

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

  // Permitir visualizar todos los lotes de la granja
  const lotesFiltrados = data.lotes
  const movsOrdenados = [...data.movimientos]
    .sort(
      (a, b) => b.fecha.localeCompare(a.fecha) || (b.created_at || '').localeCompare(a.created_at || '')
    )

  const decesos = movsOrdenados.filter((m) => m.tipo === 'mortalidad')
  const decesosFiltrados = decesos.filter((m) => !fLoteDeceso || m.lote_id === fLoteDeceso)

  function mortalidadPct(lote) {
    const muertes = data.movimientos
      .filter((m) => m.lote_id === lote.id && m.tipo === 'mortalidad')
      .reduce((s, m) => s + m.cantidad, 0)
    return lote.cantidad_inicial > 0 ? ((muertes / lote.cantidad_inicial) * 100).toFixed(1) : '0'
  }

  // Métricas
  const activos = lotesFiltrados.filter((l) => l.estado === 'activo')
  const totalVivas = activos.reduce((s, l) => s + l.existencias, 0)
  const totalPonedoras = activos
    .filter((l) => l.tipo_ave === 'ponedora')
    .reduce((s, l) => s + l.existencias, 0)
  const totalEngorde = activos
    .filter((l) => l.tipo_ave === 'engorde')
    .reduce((s, l) => s + l.existencias, 0)

  const hoyStr = hoyISO()
  const mesActual = hoyStr.slice(0, 7)
  const decesosMes = decesos
    .filter((d) => d.fecha.startsWith(mesActual))
    .reduce((s, d) => s + d.cantidad, 0)
  const decesosTotal = decesos.reduce((s, d) => s + d.cantidad, 0)

  function guardarLote(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    if (!f.codigo.trim()) return setErrorForm('El código es obligatorio.')
    const duplicado = data.lotes.some(
      (l) => l.codigo.toLowerCase() === f.codigo.trim().toLowerCase() && l.id !== modalLote?.id
    )
    if (duplicado) return setErrorForm('Ya existe un lote con ese código.')
    if (f.fecha_ingreso > hoyISO()) return setErrorForm('La fecha de ingreso no puede ser futura.')

    if (modalLote?.id) {
      update('lotes', modalLote.id, {
        codigo: f.codigo.trim(),
        tipo_ave: f.tipo_ave,
        raza: f.raza.trim(),
        galpon_id: f.galpon_id,
        fecha_ingreso: f.fecha_ingreso,
        semana_inicio_postura: f.tipo_ave === 'ponedora' ? Number(f.semana_inicio_postura) || null : null,
        estado: f.estado
      })
    } else {
      const inicial = Number(f.cantidad_inicial)
      if (!inicial || inicial < 1) return setErrorForm('La cantidad inicial debe ser mayor a 0.')
      const lote = insert('lotes', {
        codigo: f.codigo.trim(),
        tipo_ave: f.tipo_ave,
        raza: f.raza.trim(),
        galpon_id: f.galpon_id,
        fecha_ingreso: f.fecha_ingreso,
        cantidad_inicial: inicial,
        existencias: inicial,
        semana_inicio_postura:
          f.tipo_ave === 'ponedora' ? Number(f.semana_inicio_postura) || null : null,
        estado: 'activo'
      })
      insert('movimientos', {
        lote_id: lote.id,
        tipo: 'ingreso',
        cantidad: inicial,
        causa: 'Ingreso inicial del lote',
        fecha: f.fecha_ingreso,
        usuario_id: user?.id || 'u_admin'
      })
    }
    const esEdicion = Boolean(modalLote?.id)
    setModalLote(null)
    setToastMsg(esEdicion ? '✓ Lote actualizado con éxito' : '✓ Lote registrado exitosamente')
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function registrarDeceso(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    const lote = data.lotes.find((l) => l.id === f.lote_id)
    if (!lote) return setErrorForm('Selecciona un lote válido.')

    const cantidad = Number(f.cantidad)
    if (!cantidad || cantidad < 1) return setErrorForm('Ingresa una cantidad mayor a 0.')
    if (cantidad > lote.existencias) {
      return setErrorForm(`No puedes registrar ${cantidad} bajas. El lote solo tiene ${lote.existencias} aves vivas.`)
    }
    if (f.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')
    if (!f.causa) return setErrorForm('Selecciona la causa del deceso.')

    const nuevasExistencias = lote.existencias - cantidad
    const cambios = { existencias: nuevasExistencias }
    if (nuevasExistencias === 0) cambios.estado = 'finalizado'
    update('lotes', lote.id, cambios)

    insert('movimientos', {
      lote_id: lote.id,
      tipo: 'mortalidad',
      cantidad,
      causa: f.causa,
      observaciones: f.observaciones ? f.observaciones.trim() : '',
      fecha: f.fecha,
      usuario_id: user?.id || 'u_admin'
    })

    setModalDeceso(false)
    setErrorForm('')
    setToastMsg('✓ Deceso registrado con éxito')
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function eliminarLote(lote) {
    if (!confirm(`¿Eliminar el lote ${lote.codigo}?`)) return
    data.produccion.filter((p) => p.lote_id === lote.id).forEach((p) => remove('produccion', p.id))
    data.movimientos.filter((m) => m.lote_id === lote.id).forEach((m) => remove('movimientos', m.id))
    remove('lotes', lote.id)
    setToastMsg('Lote eliminado')
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

  return (
    <>
      <Toast message={toastMsg} onClose={() => setToastMsg('')} />
      <PageHeader
        title="Inventario de Aves"
        subtitle="Control de lotes activos, aves ponedoras, engorde y decesos"
        tag="Población y Sanidad Animal"
        bgImage="./images/header_inventario.jpg"
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              className="btn btn-outline btn-sm"
              style={{ borderColor: 'rgba(255, 255, 255, 0.4)', color: '#ffffff', background: 'rgba(239, 68, 68, 0.28)' }}
              onClick={() => {
                setErrorForm('')
                setModalDeceso(true)
              }}
            >
              <Skull size={15} /> + Deceso
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => setModalLote({})}>
              <Plus size={15} /> + Nuevo Lote
            </button>
          </div>
        }
      />

      {/* Segmented Control Nativo */}
      <div className="tabs">
        <button
          className={`tab-btn ${tab === 'lotes' ? 'active' : ''}`}
          onClick={() => setTab('lotes')}
        >
          <Bird size={16} /> Lotes ({lotesFiltrados.length})
        </button>
        <button
          className={`tab-btn ${tab === 'decesos' ? 'active' : ''}`}
          onClick={() => setTab('decesos')}
        >
          <Skull size={16} /> Decesos ({decesos.length})
        </button>
        <button
          className={`tab-btn ${tab === 'galpones' ? 'active' : ''}`}
          onClick={() => setTab('galpones')}
        >
          <Warehouse size={16} /> Galpones ({data.galpones.length})
        </button>
      </div>

      {/* ==================== TAB LOTES ==================== */}
      {tab === 'lotes' && (
        <>
          <div className="stat-grid">
            <StatCard
              label="Aves Vivas"
              value={totalVivas.toLocaleString('es-CO')}
              hint={`${activos.length} lotes activos`}
              tone="green"
              icon={Bird}
            />
            <StatCard
              label="Ponedoras"
              value={totalPonedoras.toLocaleString('es-CO')}
              hint="Producción de huevo"
              tone="gold"
              icon={Layers}
            />
            <StatCard
              label="Pollos Engorde"
              value={totalEngorde.toLocaleString('es-CO')}
              hint="Producción de carne"
              tone="orange"
              icon={Bird}
            />
            <StatCard
              label="Mortalidad Mes"
              value={`${decesosMes}`}
              hint="Bajas registradas"
              tone="red"
              icon={HeartPulse}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {lotesFiltrados.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '36px 16px' }}>
                <EmptyState>
                  <p>No tienes lotes de aves registrados aún.</p>
                  {esAdmin && (
                    <button className="btn btn-primary" style={{ marginTop: '12px' }} onClick={() => setModalLote({})}>
                      + Registrar Primer Lote
                    </button>
                  )}
                </EmptyState>
              </div>
            ) : (
              lotesFiltrados.map((l) => {
                const pctMort = Number(mortalidadPct(l))
                return (
                  <div key={l.id} className="card" style={{ padding: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <strong style={{ fontSize: '1.05rem', color: 'var(--text-primary)' }}>
                            {l.codigo}
                          </strong>
                          <Badge tone={TIPO_TONE[l.tipo_ave]}>
                            {l.tipo_ave === 'ponedora' ? 'Ponedora' : 'Engorde'}
                          </Badge>
                        </div>
                        <div className="muted" style={{ fontSize: '0.8rem', marginTop: '2px' }}>
                          {galponById[l.galpon_id]?.nombre || 'Galpón'} · {l.raza}
                        </div>
                      </div>

                      <Badge tone={l.estado === 'activo' ? 'green' : 'gray'}>
                        {l.estado === 'activo' ? 'Activo' : 'Finalizado'}
                      </Badge>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', margin: '12px 0 6px' }}>
                      <span style={{ fontSize: '1.6rem', fontWeight: 800, color: l.existencias > 0 ? '#047857' : 'var(--text-muted)' }}>
                        {l.existencias.toLocaleString('es-CO')}
                      </span>
                      <span className="muted" style={{ fontSize: '0.85rem' }}>
                        aves vivas (Inicial: {l.cantidad_inicial.toLocaleString('es-CO')})
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '0.78rem' }}>
                      <span className="badge badge-gray">Edad: {edadSemanas(l.fecha_ingreso)} sem</span>
                      <span
                        className={`badge ${pctMort > 5 ? 'badge-red' : pctMort > 3 ? 'badge-gold' : 'badge-green'}`}
                      >
                        {pctMort}% mortalidad
                      </span>
                      {l.tipo_ave === 'ponedora' && l.semana_inicio_postura && (
                        <span className="badge badge-blue">Postura: sem {l.semana_inicio_postura}</span>
                      )}
                    </div>

                    {esAdmin && (
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '12px', borderTop: '1px solid var(--border-subtle)', paddingTop: '10px' }}>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setModalLote(l)
                            setErrorForm('')
                          }}
                        >
                          <Edit2 size={13} /> Editar
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => eliminarLote(l)}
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
        </>
      )}

      {/* ==================== TAB DECESOS ==================== */}
      {tab === 'decesos' && (
        <>
          <div className="stat-grid">
            <StatCard
              label="Bajas este Mes"
              value={`${decesosMes} aves`}
              hint={`Total acumulado: ${decesosTotal}`}
              tone="red"
              icon={Skull}
            />
            <StatCard
              label="Eventos Registrados"
              value={decesos.length}
              hint="Bitácora de bajas"
              tone="gold"
              icon={AlertTriangle}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {decesos.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '36px 16px' }}>
                <EmptyState>No hay bajas registradas en la granja.</EmptyState>
              </div>
            ) : (
              decesos.map((m) => {
                const lote = data.lotes.find((l) => l.id === m.lote_id)
                return (
                  <div key={m.id} className="card" style={{ padding: '14px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <strong>{formatFecha(m.fecha)}</strong>
                        <div className="muted" style={{ fontSize: '0.8rem' }}>
                          Lote {lote?.codigo} · {galponById[lote?.galpon_id]?.nombre}
                        </div>
                      </div>
                      <span className="badge badge-red" style={{ fontSize: '0.9rem', fontWeight: 800 }}>
                        -{m.cantidad} aves
                      </span>
                    </div>

                    <div style={{ marginTop: '8px' }}>
                      <span className="badge badge-orange" style={{ fontSize: '0.8rem' }}>
                        {m.causa}
                      </span>
                    </div>

                    {m.observaciones && (
                      <div style={{ marginTop: '6px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {m.observaciones}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </>
      )}

      {/* ==================== TAB GALPONES ==================== */}
      {tab === 'galpones' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {data.galpones.map((g) => {
            const aves = data.lotes
              .filter((l) => l.galpon_id === g.id && l.estado === 'activo')
              .reduce((s, l) => s + l.existencias, 0)
            const ocupacion = g.capacidad > 0 ? Math.round((aves / g.capacidad) * 100) : 0

            return (
              <div key={g.id} className="card" style={{ padding: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <strong style={{ fontSize: '1rem' }}>{g.nombre}</strong>
                    <div className="muted" style={{ fontSize: '0.78rem' }}>Código: {g.codigo}</div>
                  </div>
                  <Badge tone={ocupacion > 90 ? 'orange' : ocupacion > 0 ? 'green' : 'gray'}>
                    {ocupacion}% ocupado
                  </Badge>
                </div>

                <div style={{ margin: '12px 0 6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '4px' }}>
                    <span>{aves.toLocaleString('es-CO')} aves alojadas</span>
                    <span className="muted">Capacidad: {g.capacidad.toLocaleString('es-CO')}</span>
                  </div>
                  <div style={{ background: '#e2e8f0', height: '8px', borderRadius: '99px', overflow: 'hidden' }}>
                    <div
                      style={{
                        background: ocupacion > 90 ? '#ea580c' : '#10b981',
                        height: '100%',
                        width: `${Math.min(100, ocupacion)}%`,
                        borderRadius: '99px'
                      }}
                    />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal Deceso Rápido */}
      {modalDeceso && (
        <Modal title="Registrar Deceso de Gallinas" onClose={() => setModalDeceso(false)}>
          <form onSubmit={registrarDeceso}>
            <Field label="Lote Afectado">
              <select name="lote_id" required defaultValue="">
                <option value="">Selecciona lote activo…</option>
                {lotesFiltrados
                  .filter((l) => l.estado === 'activo')
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.codigo} · {galponById[l.galpon_id]?.nombre} ({l.existencias} vivas)
                    </option>
                  ))}
              </select>
            </Field>

            <div className="form-row">
              <Field label="Cantidad de Aves Muertas">
                <input type="number" name="cantidad" min="1" placeholder="Ej.: 2" required />
              </Field>
              <Field label="Fecha">
                <input type="date" name="fecha" defaultValue={hoyISO()} max={hoyISO()} required />
              </Field>
            </div>

            <Field label="Causa Principal">
              <select name="causa" required defaultValue="">
                <option value="">Selecciona causa…</option>
                {CAUSAS_DECESO.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>

            <Field label="Observaciones">
              <textarea name="observaciones" placeholder="Detalles de la anomalía..." rows={2} />
            </Field>

            {errorForm && <div className="alert alert-error">{errorForm}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
              <button type="button" className="btn btn-outline" onClick={() => setModalDeceso(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-danger">
                Confirmar Deceso
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal Lote */}
      {modalLote && (
        <Modal
          title={modalLote.id ? `Editar Lote ${modalLote.codigo}` : 'Registrar Nuevo Lote'}
          onClose={() => setModalLote(null)}
        >
          <form onSubmit={guardarLote}>
            <div className="form-row">
              <Field label="Código del Lote" hint="Ejemplo: PON-001 o ENG-001">
                <input
                  name="codigo"
                  defaultValue={modalLote.codigo || ''}
                  placeholder="PON-001"
                  required
                />
              </Field>
              <Field label="Tipo de Ave">
                <select
                  name="tipo_ave"
                  defaultValue={modalLote.tipo_ave || 'ponedora'}
                  required
                >
                  <option value="ponedora">Gallina Ponedora (Huevo)</option>
                  <option value="engorde">Pollo de Engorde (Carne)</option>
                </select>
              </Field>
            </div>

            <div className="form-row">
              <Field label="Raza / Linaje" hint="Ej.: Hy-Line Brown, Cobb 500">
                <input
                  name="raza"
                  defaultValue={modalLote.raza || ''}
                  placeholder="Hy-Line Brown"
                />
              </Field>
              <Field label="Galpón Asignado">
                <select
                  name="galpon_id"
                  defaultValue={modalLote.galpon_id || ''}
                  required
                >
                  <option value="">Selecciona un galpón…</option>
                  {data.galpones.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.codigo} · {g.nombre} (Capacidad: {g.capacidad.toLocaleString('es-CO')} aves)
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="form-row">
              <Field label="Fecha de Ingreso a la Granja">
                <input
                  type="date"
                  name="fecha_ingreso"
                  defaultValue={modalLote.fecha_ingreso || hoyISO()}
                  max={hoyISO()}
                  required
                />
              </Field>

              {!modalLote.id ? (
                <Field label="Cantidad Inicial de Aves" hint="Total de aves recibidas">
                  <input
                    type="number"
                    min="1"
                    name="cantidad_inicial"
                    placeholder="Ej.: 1200"
                    required
                  />
                </Field>
              ) : (
                <Field label="Estado del Lote">
                  <select name="estado" defaultValue={modalLote.estado || 'activo'} required>
                    <option value="activo">Activo (En producción)</option>
                    <option value="finalizado">Finalizado (Descarte / Venta)</option>
                  </select>
                </Field>
              )}
            </div>

            <div className="form-row">
              <Field
                label="Semana Inicio Postura"
                hint="Solo para ponedoras (habitual: sem. 18 a 20)"
              >
                <input
                  type="number"
                  min="1"
                  max="100"
                  name="semana_inicio_postura"
                  defaultValue={modalLote.semana_inicio_postura ?? ''}
                  placeholder="19"
                />
              </Field>

              {modalLote.id && (
                <Field label="Existencias Vivas Actuales" hint="Calculadas con ingresos y bajas">
                  <input
                    type="text"
                    disabled
                    value={`${modalLote.existencias?.toLocaleString('es-CO')} aves`}
                    style={{ background: 'var(--surface-tertiary)', color: 'var(--text-secondary)' }}
                  />
                </Field>
              )}
            </div>

            {errorForm && <div className="alert alert-error">{errorForm}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setModalLote(null)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                {modalLote.id ? 'Actualizar Lote' : 'Guardar Nuevo Lote'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
