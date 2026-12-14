import { useMemo, useState, useEffect } from 'react'
import { getDb, getConfig, insert, update, remove, registrarAuditoria } from '../services/db'
import { useAuth } from '../context/AuthContext'
import { PageHeader, Modal, Field, Badge, EmptyState, StatCard, Toast, DateRangeFilter } from '../components/ui'
import { hoyISO, formatFecha, formatMoneda } from '../utils/format'
import { Egg, Layers, CheckCircle, AlertTriangle, Plus, Filter, Trash2, Edit2, Clock, Calendar, DollarSign, Package } from 'lucide-react'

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

  const [tab, setTab] = useState('recolecciones') // 'recolecciones' | 'salidas'
  const [fFechaDesde, setFFechaDesde] = useState('')
  const [fFechaHasta, setFFechaHasta] = useState('')
  const [fLote, setFLote] = useState('')
  const [modalAbierto, setModalAbierto] = useState(false)
  const [modalSalida, setModalSalida] = useState(null)
  const [salidaForm, setSalidaForm] = useState({
    tipo: 'venta',
    fecha: hoyISO(),
    presentacion: 'carton',
    cantidad: '1',
    precio_unit: '',
    moneda: 'USD',
    monto: '',
    lote_id: '',
    observaciones: ''
  })
  const [editandoId, setEditandoId] = useState(null)
  const [form, setForm] = useState(FORM_VACIO)
  const [errorForm, setErrorForm] = useState('')
  const [toastMsg, setToastMsg] = useState('')
  const config = getConfig()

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

  // Control de existencias de huevos y salidas
  const salidasHuevos = [...(data.movimientos_huevos || [])]
    .filter((m) => {
      if (fFechaDesde && m.fecha < fFechaDesde) return false
      if (fFechaHasta && m.fecha > fFechaHasta) return false
      if (fLote && m.lote_id !== fLote) return false
      return true
    })
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))

  const totalAptosGlobal = (data.produccion || []).reduce((s, p) => s + (Number(p.aptos) || 0), 0)
  const totalSalidasGlobal = (data.movimientos_huevos || []).reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
  const huevosDisponibles = Math.max(0, totalAptosGlobal - totalSalidasGlobal)
  const huevosVendidosRango = salidasHuevos
    .filter((m) => m.tipo === 'venta')
    .reduce((s, m) => s + (Number(m.cantidad) || 0), 0)

  // Producción por gallina en el período filtrado
  const gallinasBaseRango = fLote
    ? Number(loteById[fLote]?.existencias) || 0
    : gallinasActivas
  const prodPorGallinaRango = gallinasBaseRango > 0 ? (totalRangoHuevos / gallinasBaseRango).toFixed(2) : '0.00'

  function abrirSalidaModal(m = {}) {
    setErrorForm('')
    const cantInit = m.id ? String(m.cantidad || 0) : '1'
    const presInit = m.id ? 'unidades' : 'carton'
    setSalidaForm({
      tipo: m.tipo || 'venta',
      fecha: m.fecha || hoyISO(),
      presentacion: presInit,
      cantidad: cantInit,
      precio_unit: '',
      moneda: m.moneda || 'USD',
      monto: m.monto ? String(m.monto) : '',
      lote_id: m.lote_id || '',
      observaciones: m.observaciones || ''
    })
    setModalSalida(m)
  }

  function factorPresentacionHuevo(pres) {
    if (pres === 'carton') return 30
    if (pres === 'medio_carton') return 15
    return 1
  }

  function actualizarSalidaForm(campo, valor) {
    setSalidaForm((prev) => {
      const next = { ...prev, [campo]: valor }
      const cant = Number(next.cantidad) || 0
      const pUnit = Number(next.precio_unit) || 0
      if ((campo === 'cantidad' || campo === 'precio_unit' || campo === 'presentacion') && pUnit > 0) {
        next.monto = (cant * pUnit).toFixed(2)
      }
      return next
    })
  }

  function guardarSalidaHuevo(e) {
    e.preventDefault()
    const cantIngresada = Number(salidaForm.cantidad) || 0
    const factor = factorPresentacionHuevo(salidaForm.presentacion)
    const cantidad = Math.round(cantIngresada * factor)
    if (cantidad <= 0) return setErrorForm('Ingresa una cantidad mayor a 0.')
    if (salidaForm.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    const dispParaValidar = modalSalida?.id ? huevosDisponibles + (Number(modalSalida.cantidad) || 0) : huevosDisponibles
    if (cantidad > dispParaValidar) {
      return setErrorForm(`No puedes descontar ${cantidad} huevos. Solo hay ${dispParaValidar} huevos disponibles (${(dispParaValidar / 30).toFixed(1)} cartones).`)
    }

    const monto = Number(salidaForm.monto) || 0
    const moneda = salidaForm.moneda || 'USD'

    if (modalSalida?.id) {
      const cambios = {
        fecha: salidaForm.fecha,
        tipo: salidaForm.tipo,
        lote_id: salidaForm.lote_id || '',
        cantidad,
        monto,
        moneda,
        observaciones: salidaForm.observaciones?.trim() || ''
      }
      registrarAuditoria({
        entidad: 'movimientos_huevos',
        entidad_id: modalSalida.id,
        accion: 'correccion',
        detalle: `Corrección salida huevos (${modalSalida.tipo}): ${modalSalida.cantidad} -> ${cantidad} u.`,
        anterior: { cantidad: modalSalida.cantidad, monto: modalSalida.monto, fecha: modalSalida.fecha },
        nuevo: { cantidad, monto, fecha: cambios.fecha },
        usuario_id: user?.id
      })
      update('movimientos_huevos', modalSalida.id, cambios)
      const finVinculada = (data.finanzas || []).find((fin) => fin.movimiento_huevo_id === modalSalida.id)
      if (finVinculada) {
        update('finanzas', finVinculada.id, {
          fecha: salidaForm.fecha,
          monto,
          moneda,
          lote_id: salidaForm.lote_id || '',
          descripcion: `Venta de ${cantidad} huevos (${(cantidad / 30).toFixed(1)} cartones)${salidaForm.observaciones ? ` · ${salidaForm.observaciones.trim()}` : ''}`
        })
      }
      setModalSalida(null)
      setToastMsg('✓ Salida corregida (registrado en historial)')
      bump()
      setTimeout(() => setToastMsg(''), 3500)
      return
    }

    const descPres =
      salidaForm.presentacion === 'carton'
        ? `${cantIngresada} cartón(es) (${cantidad} u.)`
        : salidaForm.presentacion === 'medio_carton'
          ? `${cantIngresada} medio cartón(es) (${cantidad} u.)`
          : `${cantidad} huevos`

    const salida = insert('movimientos_huevos', {
      fecha: salidaForm.fecha,
      tipo: salidaForm.tipo,
      lote_id: salidaForm.lote_id || '',
      cantidad,
      presentacion: salidaForm.presentacion,
      monto,
      moneda,
      observaciones: salidaForm.observaciones?.trim() || descPres,
      usuario_id: user?.id || 'u_admin'
    })

    if (salidaForm.tipo === 'venta' && monto > 0) {
      insert('finanzas', {
        fecha: salidaForm.fecha,
        tipo: 'ingreso',
        categoria: 'Venta de huevos',
        descripcion: `Venta de ${descPres}${salidaForm.observaciones ? ` · ${salidaForm.observaciones.trim()}` : ''}`,
        monto,
        moneda,
        linea: 'Ponedoras',
        lote_id: salidaForm.lote_id || '',
        movimiento_huevo_id: salida.id,
        usuario_id: user?.id || 'u_admin'
      })
    }

    setModalSalida(null)
    setToastMsg(`✓ Descontados ${cantidad} huevos del inventario`)
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function eliminarSalidaHuevo(m) {
    if (!confirm('¿Eliminar este registro de salida de huevos?')) return
    ;(data.finanzas || [])
      .filter((fin) => fin.movimiento_huevo_id === m.id)
      .forEach((fin) => remove('finanzas', fin.id))
    remove('movimientos_huevos', m.id)
    setToastMsg('Salida eliminada')
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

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

  function actualizarConteoHuevos(campo, valor) {
    setForm((prev) => {
      const next = { ...prev, [campo]: valor }
      const total = Number(next.total_huevos) || 0
      const r = Number(next.rotos) || 0
      const s = Number(next.sucios) || 0
      const a = Number(next.aptos) || 0

      if (campo === 'total_huevos') {
        next.aptos = valor === '' ? '' : String(Math.max(0, total - r - s))
      } else if (campo === 'rotos' || campo === 'sucios') {
        if (total > 0) {
          next.aptos = String(Math.max(0, total - r - s))
        } else if (a > 0) {
          next.total_huevos = String(a + r + s)
        }
      } else if (campo === 'aptos') {
        if (total === 0 || a + r + s > total) {
          next.total_huevos = String(a + r + s)
        }
      }
      return next
    })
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
      registrarAuditoria({
        entidad: 'produccion',
        entidad_id: editandoId,
        accion: 'correccion',
        detalle: `Corrección recolección huevos (${loteById[datos.lote_id]?.codigo || datos.lote_id}): ${editando?.total_huevos} -> ${datos.total_huevos} u.`,
        anterior: { total_huevos: editando?.total_huevos, aptos: editando?.aptos, rotos: editando?.rotos, sucios: editando?.sucios },
        nuevo: { total_huevos: datos.total_huevos, aptos: datos.aptos, rotos: datos.rotos, sucios: datos.sucios },
        usuario_id: user?.id
      })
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
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {config.control_existencias_huevos && (
              <button
                className="btn btn-outline btn-sm"
                style={{ borderColor: 'rgba(255,255,255,0.4)', color: '#fff', background: 'rgba(16,185,129,0.28)' }}
                onClick={() => abrirSalidaModal({})}
              >
                <DollarSign size={16} /> + Venta / Salida
              </button>
            )}
            <button className="btn btn-primary" onClick={abrirNuevo}>
              <Plus size={18} /> Registrar Recolección
            </button>
          </div>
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
        {config.control_existencias_huevos && (
          <StatCard
            label="Huevos Disponibles"
            value={`${huevosDisponibles.toLocaleString('es-CO')} u.`}
            hint={`${(huevosDisponibles / 30).toFixed(1)} cartones en inventario`}
            tone="green"
            icon={Package}
          />
        )}
      </div>

      {config.control_existencias_huevos && (
        <div className="tabs">
          <button className={`tab-btn ${tab === 'recolecciones' ? 'active' : ''}`} onClick={() => setTab('recolecciones')}>
            Recolecciones ({registros.length})
          </button>
          <button className={`tab-btn ${tab === 'salidas' ? 'active' : ''}`} onClick={() => setTab('salidas')}>
            Ventas y Salidas ({salidasHuevos.length})
          </button>
        </div>
      )}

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
              {prodPorGallinaRango} huevos / gallina
            </span>
            <span className="badge badge-blue" style={{ fontSize: '0.8rem', padding: '4px 9px' }}>
              {huevosVendidosRango.toLocaleString('es-CO')} vendidos
            </span>
          </div>
        </div>
      )}

      {tab === 'salidas' && config.control_existencias_huevos ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {salidasHuevos.length === 0 ? (
            <EmptyState>No hay ventas ni salidas de huevos registradas con estos filtros.</EmptyState>
          ) : (
            salidasHuevos.map((m) => (
              <div key={m.id} className="card" style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <Badge tone={m.tipo === 'venta' ? 'green' : m.tipo === 'roto' ? 'red' : 'orange'}>
                      {m.tipo === 'venta' ? 'Venta' : m.tipo === 'roto' ? 'Roto' : m.tipo === 'uso_interno' ? 'Uso interno' : 'Descarte'}
                    </Badge>
                    <strong>{formatFecha(m.fecha)}</strong>
                    {m.lote_id && <span className="muted" style={{ fontSize: '0.8rem' }}>· {loteById[m.lote_id]?.codigo}</span>}
                  </div>
                  {m.observaciones && <div className="muted" style={{ fontSize: '0.78rem', marginTop: '2px' }}>{m.observaciones}</div>}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ textAlign: 'right' }}>
                    <strong>{Number(m.cantidad).toLocaleString('es-CO')} u.</strong>
                    <div className="muted" style={{ fontSize: '0.76rem' }}>
                      {Math.floor(m.cantidad / 30)} cubetas {m.monto > 0 ? `· ${formatMoneda(m.monto, m.moneda || 'USD')}` : ''}
                    </div>
                  </div>
                  {esAdmin && (
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button className="btn btn-outline btn-sm" onClick={() => abrirSalidaModal(m)} title="Corregir salida">
                        <Edit2 size={13} />
                      </button>
                      <button className="btn btn-danger btn-sm" onClick={() => eliminarSalidaHuevo(m)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
      /* Lista Móvil Estilo App Cards */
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
      )}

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

            <div className="form-row">
              <Field label="Total Recolectado" hint="Al ingresar rotos/sucios se descuentan de aquí para calcular Aptos">
                <input
                  type="number"
                  min="1"
                  placeholder="0"
                  value={form.total_huevos}
                  onChange={(e) => actualizarConteoHuevos('total_huevos', e.target.value)}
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

            <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '14px', marginBottom: '14px', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '0.82rem' }}>Clasificación de Calidad (Descuento Automático):</strong>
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
                    onChange={(e) => actualizarConteoHuevos('aptos', e.target.value)}
                    required
                  />
                </Field>
                <Field label="Rotos / Rajados">
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={form.rotos}
                    onChange={(e) => actualizarConteoHuevos('rotos', e.target.value)}
                  />
                </Field>
                <Field label="Sucios / Inviables">
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={form.sucios}
                    onChange={(e) => actualizarConteoHuevos('sucios', e.target.value)}
                  />
                </Field>
              </div>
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

      {modalSalida && (
        <Modal title={modalSalida.id ? 'Corregir Salida de Huevos' : 'Registrar Venta o Salida de Huevos'} onClose={() => setModalSalida(null)}>
          <form onSubmit={guardarSalidaHuevo}>
            <div className="form-row">
              <Field label="Tipo">
                <select value={salidaForm.tipo} onChange={(e) => actualizarSalidaForm('tipo', e.target.value)}>
                  <option value="venta">Venta de huevos</option>
                  <option value="descarte">Descarte</option>
                  <option value="roto">Rotos en almacén</option>
                  <option value="uso_interno">Uso interno</option>
                </select>
              </Field>
              <Field label="Fecha">
                <input type="date" value={salidaForm.fecha} max={hoyISO()} onChange={(e) => actualizarSalidaForm('fecha', e.target.value)} required />
              </Field>
            </div>
            <div className="form-row">
              <Field label="Presentación de venta">
                <select value={salidaForm.presentacion} onChange={(e) => actualizarSalidaForm('presentacion', e.target.value)}>
                  <option value="carton">Cartón completo (30 huevos)</option>
                  <option value="medio_carton">Medio cartón (15 huevos)</option>
                  <option value="unidades">Unidades (huevos sueltos)</option>
                </select>
              </Field>
              <Field
                label={salidaForm.presentacion === 'carton' ? 'Cantidad de cartones' : salidaForm.presentacion === 'medio_carton' ? 'Cantidad de medios cartones' : 'Cantidad de huevos'}
                hint={`Disponibles: ${huevosDisponibles} u. (${(huevosDisponibles / 30).toFixed(1)} cartones)`}
              >
                <input
                  type="number"
                  step={salidaForm.presentacion === 'unidades' ? '1' : '0.5'}
                  min={salidaForm.presentacion === 'unidades' ? '1' : '0.5'}
                  value={salidaForm.cantidad}
                  onChange={(e) => actualizarSalidaForm('cantidad', e.target.value)}
                  required
                />
              </Field>
            </div>

            <div className="card" style={{ padding: '8px 12px', marginBottom: '10px', background: 'var(--surface-secondary)', fontSize: '0.82rem' }}>
              <strong>Huevos a descontar del inventario:</strong>{' '}
              <span style={{ color: '#047857', fontWeight: 700 }}>
                {Math.round((Number(salidaForm.cantidad) || 0) * factorPresentacionHuevo(salidaForm.presentacion))} huevos
              </span>
            </div>

            <div className="form-row">
              <Field label={`Precio por ${salidaForm.presentacion === 'carton' ? 'cartón' : salidaForm.presentacion === 'medio_carton' ? 'medio cartón' : 'unidad'} (opcional)`}>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={salidaForm.precio_unit}
                  onChange={(e) => actualizarSalidaForm('precio_unit', e.target.value)}
                  placeholder="0.00"
                />
              </Field>
              <Field label="Monto total recibido">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={salidaForm.monto}
                  onChange={(e) => actualizarSalidaForm('monto', e.target.value)}
                  placeholder="0.00"
                />
              </Field>
              <Field label="Moneda">
                <select value={salidaForm.moneda} onChange={(e) => actualizarSalidaForm('moneda', e.target.value)}>
                  <option value="USD">USD ($)</option>
                  <option value="Bs">Bolívares (Bs)</option>
                </select>
              </Field>
            </div>
            <div className="form-row">
              <Field label="Lote (opcional)">
                <select value={salidaForm.lote_id} onChange={(e) => actualizarSalidaForm('lote_id', e.target.value)}>
                  <option value="">General / Varios lotes</option>
                  {data.lotes.filter((l) => l.tipo_ave === 'ponedora').map((l) => (
                    <option key={l.id} value={l.id}>{l.codigo}</option>
                  ))}
                </select>
              </Field>
              <Field label="Cliente / Observaciones">
                <input value={salidaForm.observaciones} onChange={(e) => actualizarSalidaForm('observaciones', e.target.value)} placeholder="Opcional" />
              </Field>
            </div>
            {errorForm && <div className="alert alert-error">{errorForm}</div>}
            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => setModalSalida(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Guardar</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
