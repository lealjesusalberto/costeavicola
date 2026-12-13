import { useMemo, useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getDb, insert, update, remove, registrarAuditoria } from '../services/db'
import { useAuth } from '../context/AuthContext'
import { PageHeader, Modal, Field, Badge, EmptyState, StatCard, Toast, DateRangeFilter } from '../components/ui'
import LoteDetalleModal from '../components/LoteDetalleModal'
import { hoyISO, formatFecha, formatFechaHora, calcularEdadLote } from '../utils/format'
import { calcularEstadisticasLote } from '../utils/avicola'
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
  Trash2,
  Syringe,
  FileText,
  CheckCircle2,
  ArrowRight,
  RotateCcw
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
  const [verPapelera, setVerPapelera] = useState(false)
  const [modalLote, setModalLote] = useState(null)
  const [loteDetalleId, setLoteDetalleId] = useState(null)
  const [modalDeceso, setModalDeceso] = useState(false)
  const [errorForm, setErrorForm] = useState('')
  const [fLoteDeceso, setFLoteDeceso] = useState('')
  const [fDecesoDesde, setFDecesoDesde] = useState('')
  const [fDecesoHasta, setFDecesoHasta] = useState('')
  const [toastMsg, setToastMsg] = useState('')
  const nav = useNavigate()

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

  // Permitir visualizar todos los lotes de la granja (excluyendo eliminados en papelera)
  const lotesFiltrados = data.lotes.filter((l) => !l.eliminado)
  const lotesEliminados = data.lotes.filter((l) => l.eliminado)
  const movsOrdenados = [...data.movimientos]
    .sort(
      (a, b) => b.fecha.localeCompare(a.fecha) || (b.created_at || '').localeCompare(a.created_at || '')
    )

  const decesos = movsOrdenados.filter((m) => m.tipo === 'mortalidad')
  const decesosFiltrados = decesos.filter((m) => {
    if (fLoteDeceso && m.lote_id !== fLoteDeceso) return false
    if (fDecesoDesde && m.fecha < fDecesoDesde) return false
    if (fDecesoHasta && m.fecha > fDecesoHasta) return false
    return true
  })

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
      const cambios = {
        codigo: f.codigo.trim(),
        tipo_ave: f.tipo_ave,
        raza: f.raza.trim(),
        galpon_id: f.galpon_id,
        fecha_nacimiento: f.fecha_nacimiento || '',
        fecha_ingreso: f.fecha_ingreso,
        edad_ingreso_dias: f.edad_ingreso_dias ? Number(f.edad_ingreso_dias) : 0,
        proveedor: f.proveedor?.trim() || '',
        costo_compra: f.costo_compra ? Number(f.costo_compra) : 0,
        moneda_compra: f.moneda_compra || 'USD',
        notas: f.notas?.trim() || '',
        documento_url: f.documento_url?.trim() || '',
        semana_inicio_postura: f.tipo_ave === 'ponedora' ? Number(f.semana_inicio_postura) || null : null,
        estado: f.estado
      }
      if (
        modalLote.fecha_nacimiento !== cambios.fecha_nacimiento ||
        modalLote.fecha_ingreso !== cambios.fecha_ingreso ||
        Number(modalLote.edad_ingreso_dias || 0) !== cambios.edad_ingreso_dias
      ) {
        registrarAuditoria({
          entidad: 'lotes',
          entidad_id: modalLote.id,
          accion: 'cambio_edad',
          detalle: `Actualización de fechas/edad en lote ${cambios.codigo}`,
          anterior: {
            fecha_nacimiento: modalLote.fecha_nacimiento || '',
            fecha_ingreso: modalLote.fecha_ingreso,
            edad_ingreso_dias: modalLote.edad_ingreso_dias || 0
          },
          nuevo: {
            fecha_nacimiento: cambios.fecha_nacimiento,
            fecha_ingreso: cambios.fecha_ingreso,
            edad_ingreso_dias: cambios.edad_ingreso_dias
          },
          usuario_id: user?.id
        })
      }
      update('lotes', modalLote.id, cambios)
      if (cambios.costo_compra > 0 && f.registrar_gasto === 'on') {
        const gastoExistente = (data.finanzas || []).find(
          (fin) => fin.lote_id === modalLote.id && fin.tipo === 'gasto' && fin.categoria === 'Compra de aves'
        )
        if (gastoExistente) {
          update('finanzas', gastoExistente.id, {
            monto: cambios.costo_compra,
            moneda: cambios.moneda_compra,
            fecha: cambios.fecha_ingreso,
            linea: cambios.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras',
            descripcion: `Compra lote ${cambios.codigo} (${modalLote.cantidad_inicial} aves)${cambios.proveedor ? ` · ${cambios.proveedor}` : ''}`
          })
        } else {
          insert('finanzas', {
            fecha: cambios.fecha_ingreso,
            tipo: 'gasto',
            categoria: 'Compra de aves',
            descripcion: `Compra lote ${cambios.codigo} (${modalLote.cantidad_inicial} aves)${cambios.proveedor ? ` · ${cambios.proveedor}` : ''}`,
            monto: cambios.costo_compra,
            moneda: cambios.moneda_compra,
            linea: cambios.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras',
            lote_id: modalLote.id,
            usuario_id: user?.id || 'u_admin'
          })
        }
      }
    } else {
      const inicial = Number(f.cantidad_inicial)
      if (!inicial || inicial < 1) return setErrorForm('La cantidad inicial debe ser mayor a 0.')
      const costoCompra = f.costo_compra ? Number(f.costo_compra) : 0
      const monedaCompra = f.moneda_compra || 'USD'
      const lote = insert('lotes', {
        codigo: f.codigo.trim(),
        tipo_ave: f.tipo_ave,
        raza: f.raza.trim(),
        galpon_id: f.galpon_id,
        fecha_nacimiento: f.fecha_nacimiento || '',
        fecha_ingreso: f.fecha_ingreso,
        edad_ingreso_dias: f.edad_ingreso_dias ? Number(f.edad_ingreso_dias) : 0,
        cantidad_inicial: inicial,
        existencias: inicial,
        proveedor: f.proveedor?.trim() || '',
        costo_compra: costoCompra,
        moneda_compra: monedaCompra,
        notas: f.notas?.trim() || '',
        documento_url: f.documento_url?.trim() || '',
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
      if (costoCompra > 0 && f.registrar_gasto === 'on') {
        insert('finanzas', {
          fecha: f.fecha_ingreso,
          tipo: 'gasto',
          categoria: 'Compra de aves',
          descripcion: `Compra lote ${lote.codigo} (${inicial} aves)${f.proveedor ? ` · ${f.proveedor.trim()}` : ''}`,
          monto: costoCompra,
          moneda: monedaCompra,
          linea: lote.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras',
          lote_id: lote.id,
          usuario_id: user?.id || 'u_admin'
        })
      }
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
    if (!confirm(`¿Enviar el lote ${lote.codigo} a la papelera? Podrás restaurarlo después.`)) return
    update('lotes', lote.id, { eliminado: true, eliminado_at: new Date().toISOString() })
    registrarAuditoria({
      entidad: 'lotes',
      entidad_id: lote.id,
      accion: 'papelera',
      detalle: `Lote ${lote.codigo} enviado a papelera`,
      anterior: { eliminado: false },
      nuevo: { eliminado: true },
      usuario_id: user?.id
    })
    setToastMsg('Lote enviado a papelera (puedes restaurarlo)')
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function restaurarLoteEliminado(lote) {
    update('lotes', lote.id, { eliminado: false, eliminado_at: '' })
    registrarAuditoria({
      entidad: 'lotes',
      entidad_id: lote.id,
      accion: 'restauracion',
      detalle: `Lote ${lote.codigo} restaurado desde papelera`,
      anterior: { eliminado: true },
      nuevo: { eliminado: false },
      usuario_id: user?.id
    })
    setToastMsg(`✓ Lote ${lote.codigo} restaurado`)
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function eliminarLoteDefinitivo(lote) {
    if (!confirm(`¿Eliminar DEFINITIVAMENTE el lote ${lote.codigo} y todos sus registros? Esta acción no se puede deshacer.`)) return
    data.produccion.filter((p) => p.lote_id === lote.id).forEach((p) => remove('produccion', p.id))
    data.movimientos.filter((m) => m.lote_id === lote.id).forEach((m) => remove('movimientos', m.id))
    remove('lotes', lote.id)
    setToastMsg('Lote eliminado definitivamente')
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
            <Link
              to="/vacunacion"
              className="btn btn-outline btn-sm"
              style={{ borderColor: 'rgba(255, 255, 255, 0.4)', color: '#ffffff', background: 'rgba(16, 185, 129, 0.28)' }}
            >
              <Syringe size={15} /> Vacunación Torres
            </Link>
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
          className={`tab-btn ${tab === 'vacunacion' ? 'active' : ''}`}
          onClick={() => setTab('vacunacion')}
        >
          <Syringe size={16} /> Vacunación Torres ({(data?.vacunaciones || []).length})
        </button>
        <button
          className={`tab-btn ${tab === 'decesos' ? 'active' : ''}`}
          onClick={() => setTab('decesos')}
        >
          <Skull size={16} /> Decesos ({decesosFiltrados.length})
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
              label="Pollos de engorde vivos"
              value={totalEngorde.toLocaleString('es-CO')}
              hint="Línea engorde"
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

          {lotesEliminados.length > 0 && esAdmin && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '10px' }}>
              <button className="btn btn-outline btn-sm" onClick={() => setVerPapelera((v) => !v)}>
                <Trash2 size={14} /> {verPapelera ? 'Volver a Lotes' : `Papelera (${lotesEliminados.length})`}
              </button>
            </div>
          )}

          {verPapelera ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {lotesEliminados.map((l) => (
                <div key={l.id} className="card" style={{ padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <strong>{l.codigo}</strong> · {l.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras'} · {l.raza || 'Sin raza'}
                    <div className="muted" style={{ fontSize: '0.78rem' }}>
                      {galponById[l.galpon_id]?.nombre} · Inicial: {l.cantidad_inicial} aves
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button className="btn btn-primary btn-sm" onClick={() => restaurarLoteEliminado(l)}>
                      <RotateCcw size={13} /> Restaurar
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => eliminarLoteDefinitivo(l)}>
                      <Trash2 size={13} /> Borrar definitivo
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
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
                const stats = calcularEstadisticasLote(l, data.movimientos)
                const edad = calcularEdadLote(l)
                const pctMort = Number(stats.mortalidadPct.toFixed(1))
                return (
                  <div key={l.id} className="card" style={{ padding: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <strong style={{ fontSize: '1.05rem', color: 'var(--text-primary)' }}>
                            {l.codigo}
                          </strong>
                          <Badge tone={TIPO_TONE[l.tipo_ave]}>
                            {l.tipo_ave === 'ponedora' ? 'Ponedoras' : 'Engorde'}
                          </Badge>
                        </div>
                        <div className="muted" style={{ fontSize: '0.8rem', marginTop: '2px' }}>
                          {galponById[l.galpon_id]?.nombre || 'Galpón'} · {l.raza || 'Sin raza'}
                        </div>
                      </div>

                      <Badge tone={l.estado === 'activo' ? 'green' : l.estado === 'cerrado' ? 'gray' : 'blue'}>
                        {l.estado === 'activo' ? 'Activo' : l.estado === 'cerrado' ? 'Cerrado' : 'Finalizado'}
                      </Badge>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', margin: '12px 0 6px' }}>
                      <span style={{ fontSize: '1.6rem', fontWeight: 800, color: stats.vivas > 0 ? '#047857' : 'var(--text-muted)' }}>
                        {stats.vivas.toLocaleString('es-CO')}
                      </span>
                      <span className="muted" style={{ fontSize: '0.85rem' }}>
                        aves vivas (Inicial: {stats.inicial.toLocaleString('es-CO')})
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '0.78rem' }}>
                      <span className="badge badge-gray">Edad: {edad.texto}</span>
                      <span
                        className={`badge ${pctMort > 5 ? 'badge-red' : pctMort > 3 ? 'badge-gold' : 'badge-green'}`}
                      >
                        {stats.bajas} bajas ({pctMort}%)
                      </span>
                      {l.tipo_ave === 'ponedora' && l.semana_inicio_postura && (
                        <span className="badge badge-blue">Postura: sem {l.semana_inicio_postura}</span>
                      )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginTop: '12px', borderTop: '1px solid var(--border-subtle)', paddingTop: '10px', flexWrap: 'wrap' }}>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => setLoteDetalleId(l.id)}
                      >
                        <FileText size={13} /> Ficha y Movimientos
                      </button>

                      {esAdmin && (
                        <div style={{ display: 'flex', gap: '6px' }}>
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
                  </div>
                )
              })
            )}
          </div>
          )}
        </>
      )}

      {/* ==================== TAB VACUNACIÓN TORRES ==================== */}
      {tab === 'vacunacion' && (
        <>
          <div className="stat-grid">
            <StatCard
              label="Vacunaciones Realizadas"
              value={(data.vacunaciones || []).length}
              hint="Tarjetas registradas"
              tone="green"
              icon={Syringe}
            />
            <StatCard
              label="Aves Inmunizadas"
              value={(data.vacunaciones || []).reduce((s, v) => s + (Number(v.dosis_aves) || 0), 0).toLocaleString('es-CO')}
              hint="Dosis acumuladas en torres"
              tone="blue"
              icon={Bird}
            />
            <StatCard
              label="Torres Inmunizadas"
              value={`${new Set((data.vacunaciones || []).map((v) => v.torre).filter(Boolean)).size} torres`}
              hint="Cobertura de postura"
              tone="gold"
              icon={Layers}
            />
          </div>

          <div
            className="card"
            style={{
              marginBottom: '16px',
              padding: '16px',
              background: 'linear-gradient(135deg, rgba(21, 71, 52, 0.08) 0%, rgba(34, 197, 94, 0.14) 100%)',
              border: '1px solid var(--primary-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px'
            }}
          >
            <div>
              <strong style={{ fontSize: '1rem', color: 'var(--primary)' }}>
                Tarjetas Sanitarias de Vacunación en Torres
              </strong>
              <p className="muted" style={{ fontSize: '0.82rem', marginTop: '2px' }}>
                Registro y certificación de biológicos aplicados por torre de gallinas
              </p>
            </div>
            <Link to="/vacunacion" className="btn btn-primary btn-sm">
              <Syringe size={15} /> Administrar Vacunación y Tarjetas <ArrowRight size={14} />
            </Link>
          </div>

          {/* Tarjetas de Vacunación Realizada */}
          {(data.vacunaciones || []).length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '36px 16px' }}>
              <EmptyState>
                <p>No hay tarjetas de vacunación registradas aún.</p>
                <Link to="/vacunacion" className="btn btn-primary" style={{ marginTop: '12px' }}>
                  + Realizar Primera Vacunación a Torre
                </Link>
              </EmptyState>
            </div>
          ) : (
            <div className="vacuna-card-grid">
              {(data.vacunaciones || []).map((v) => (
                <div key={v.id} className="vacuna-card">
                  <div>
                    <div className="vacuna-card-header">
                      <span className="vacuna-folio">{v.codigo || 'TARJ-VAC'}</span>
                      <span className="vacuna-torre-badge">
                        <span>🗼</span> {v.torre}
                      </span>
                    </div>

                    <h3 className="vacuna-card-title">{v.vacuna_nombre}</h3>
                    <p className="vacuna-card-subtitle">{v.enfermedad}</p>

                    <div className="vacuna-meta-grid">
                      <div className="vacuna-meta-item">
                        <span className="vacuna-meta-label">Aves Inmunizadas</span>
                        <span className="vacuna-meta-val" style={{ color: '#047857' }}>
                          {Number(v.dosis_aves).toLocaleString('es-CO')} aves
                        </span>
                      </div>
                      <div className="vacuna-meta-item">
                        <span className="vacuna-meta-label">Fecha Aplicación</span>
                        <span className="vacuna-meta-val">📅 {formatFecha(v.fecha_aplicacion)}</span>
                      </div>
                      <div className="vacuna-meta-item" style={{ gridColumn: 'span 2' }}>
                        <span className="vacuna-meta-label">Vía & Laboratorio</span>
                        <span className="vacuna-meta-val" style={{ fontSize: '0.76rem' }}>
                          {v.via_administracion} · 🧪 {v.laboratorio}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="vacuna-card-footer">
                    <Link
                      to="/vacunacion"
                      className="btn btn-outline btn-sm"
                      style={{ fontSize: '0.78rem', width: '100%', justifyContent: 'center' }}
                    >
                      <FileText size={14} /> Ver Tarjeta Sanitaria Oficial
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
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
              value={decesosFiltrados.length}
              hint="Bitácora de bajas filtrada"
              tone="gold"
              icon={AlertTriangle}
            />
          </div>

          {/* Filtro por Rango de Fecha en Calendario para Bajas */}
          <DateRangeFilter
            fechaDesde={fDecesoDesde}
            setFechaDesde={setFDecesoDesde}
            fechaHasta={fDecesoHasta}
            setFechaHasta={setFDecesoHasta}
            totalMatches={decesosFiltrados.length}
            label="Filtro de Decesos por Fechas (Desde - Hasta)"
            onReset={() => {
              setFDecesoDesde('')
              setFDecesoHasta('')
              setFLoteDeceso('')
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 180px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Lote:</span>
              <select
                value={fLoteDeceso}
                onChange={(e) => setFLoteDeceso(e.target.value)}
                style={{ flex: 1, padding: '7px 10px', fontSize: '0.84rem' }}
              >
                <option value="">Todos los lotes</option>
                {data.lotes.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.codigo} ({galponById[l.galpon_id]?.nombre || 'Galpón'})
                  </option>
                ))}
              </select>
            </div>
          </DateRangeFilter>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {decesosFiltrados.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '36px 16px' }}>
                <EmptyState>No hay bajas registradas con estos filtros de fecha o lote.</EmptyState>
              </div>
            ) : (
              decesosFiltrados.map((m) => {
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
              <Field label="Fecha de Nacimiento" hint="Opcional si se conoce">
                <input
                  type="date"
                  name="fecha_nacimiento"
                  defaultValue={modalLote.fecha_nacimiento || ''}
                  max={hoyISO()}
                />
              </Field>
              <Field label="Fecha de Ingreso a la Granja">
                <input
                  type="date"
                  name="fecha_ingreso"
                  defaultValue={modalLote.fecha_ingreso || hoyISO()}
                  max={hoyISO()}
                  required
                />
              </Field>
              <Field label="Edad al Ingreso (días)" hint="Si no se conoce nacimiento">
                <input
                  type="number"
                  min="0"
                  name="edad_ingreso_dias"
                  defaultValue={modalLote.edad_ingreso_dias ?? ''}
                  placeholder="0"
                />
              </Field>
            </div>

            <div className="form-row">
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
                    <option value="finalizado">Finalizado</option>
                    <option value="cerrado">Cerrado</option>
                  </select>
                </Field>
              )}
              <Field label="Proveedor" hint="Opcional">
                <input
                  name="proveedor"
                  defaultValue={modalLote.proveedor || ''}
                  placeholder="Ej.: Incubadora XYZ"
                />
              </Field>
            </div>

            <div className="form-row">
              <Field label="Costo de Compra" hint="Opcional">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  name="costo_compra"
                  defaultValue={modalLote.costo_compra ?? ''}
                  placeholder="0.00"
                />
              </Field>
              <Field label="Moneda">
                <select name="moneda_compra" defaultValue={modalLote.moneda_compra || 'USD'}>
                  <option value="USD">USD ($)</option>
                  <option value="Bs">Bolívares (Bs)</option>
                </select>
              </Field>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', marginBottom: '10px' }}>
              <input type="checkbox" name="registrar_gasto" defaultChecked />
              Reflejar costo de compra como gasto en Ingresos y Gastos (Resumen Financiero)
            </label>

            <div className="form-row">
              <Field label="Notas" hint="Opcional">
                <input name="notas" defaultValue={modalLote.notas || ''} placeholder="Observaciones del lote" />
              </Field>
              <Field label="Documento / Referencia" hint="Opcional (nombre o enlace)">
                <input name="documento_url" defaultValue={modalLote.documento_url || ''} placeholder="Ej.: Factura #1042" />
              </Field>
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

      {/* Modal Ficha Detallada del Lote */}
      {loteDetalleId && data.lotes.find((x) => x.id === loteDetalleId) && (
        <LoteDetalleModal
          lote={data.lotes.find((x) => x.id === loteDetalleId)}
          data={data}
          onClose={() => setLoteDetalleId(null)}
          onSaved={bump}
          onNotify={(msg) => {
            setToastMsg(msg)
            setTimeout(() => setToastMsg(''), 3500)
          }}
        />
      )}
    </>
  )
}
