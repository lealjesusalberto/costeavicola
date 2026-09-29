import { useMemo, useState, useEffect } from 'react'
import { getDb, insert, update, remove } from '../services/db'
import { useAuth } from '../context/AuthContext'
import {
  PageHeader,
  Modal,
  Field,
  Badge,
  EmptyState,
  StatCard,
  Toast,
  DateRangeFilter
} from '../components/ui'
import { hoyISO, formatFecha, isoRelativo } from '../utils/format'
import {
  Syringe,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  Layers,
  Search,
  Plus,
  Printer,
  Trash2,
  Edit2,
  FileText,
  AlertCircle,
  Building,
  QrCode,
  Clock,
  Sparkles
} from 'lucide-react'

const TORRES_COMUNES = [
  'Torre 1',
  'Torre 2',
  'Torre 3',
  'Torre 4',
  'Torre 5',
  'Torre 6',
  'Torre 7',
  'Torre 8',
  'Todas las Torres'
]

const VACUNAS_CATALOGO = [
  {
    nombre: 'Newcastle (Cepa LaSota)',
    enfermedad: 'Enfermedad de Newcastle Aviar',
    via: 'Agua de bebida',
    lab: 'Boehringer Ingelheim'
  },
  {
    nombre: 'Bronquitis Infecciosa (Ma5 / Clone 30)',
    enfermedad: 'Bronquitis Infecciosa Aviar',
    via: 'Ocular / Gota en el ojo',
    lab: 'MSD Animal Health'
  },
  {
    nombre: 'Gumboro (Cepa D78 / Intervet)',
    enfermedad: 'Bursitis Infecciosa (Gumboro)',
    via: 'Agua de bebida',
    lab: 'MSD Animal Health'
  },
  {
    nombre: 'Coriza Infecciosa (Avibacterium)',
    enfermedad: 'Coriza Aviar (Serotipos A, B, C)',
    via: 'Inyección Intramuscular / Subcutánea',
    lab: 'Zoetis'
  },
  {
    nombre: 'Viruela Aviar (Cepa Suave Pox)',
    enfermedad: 'Viruela Aviar',
    via: 'Punción Alar (Membrana del ala)',
    lab: 'Ceva Salud Animal'
  },
  {
    nombre: 'Marek (HVT + Cepa Rispens)',
    enfermedad: 'Enfermedad de Marek',
    via: 'Inyección Subcutánea',
    lab: 'Boehringer Ingelheim'
  },
  {
    nombre: 'Salmonella Enteritidis / Typhimurium',
    enfermedad: 'Salmonelosis Aviar (Inocuidad del huevo)',
    via: 'Agua de bebida',
    lab: 'Elanco'
  },
  {
    nombre: 'Triple Aviar (Newcastle + Bronquitis + Coriza)',
    enfermedad: 'Inmunización Integral de Postura',
    via: 'Inyección Intramuscular',
    lab: 'Zoetis'
  },
  {
    nombre: 'Encefalomielitis Aviar',
    enfermedad: 'Encefalomielitis Temblor Epidémico',
    via: 'Agua de bebida',
    lab: 'Ceva Salud Animal'
  },
  {
    nombre: 'Mycoplasma gallisepticum (Cepa TS-11)',
    enfermedad: 'Micoplasmosis Respiratoria',
    via: 'Ocular / Gota en el ojo',
    lab: 'Boehringer Ingelheim'
  }
]

const VIAS_ADMINISTRACION = [
  'Agua de bebida',
  'Ocular / Gota en el ojo',
  'Aspersión / Spray (Gota gruesa)',
  'Inyección Intramuscular / Subcutánea',
  'Punción Alar (Membrana del ala)',
  'Oral directa'
]

const FORM_VACUNA_VACIO = {
  torre: 'Torre 1',
  torre_custom: '',
  galpon_id: 'g1',
  lote_id: '',
  vacuna_nombre: 'Newcastle (Cepa LaSota)',
  vacuna_custom: '',
  enfermedad: 'Enfermedad de Newcastle Aviar',
  dosis_aves: '2500',
  dosis_unidad: '1 dosis / ave',
  via_administracion: 'Agua de bebida',
  fecha_aplicacion: hoyISO(),
  fecha_proxima_dosis: '',
  laboratorio: 'Boehringer Ingelheim',
  lote_biologico: '',
  registro_sanitario: 'ICA-14892-MV',
  responsable: '',
  observaciones: 'Aplicación realizada en torre de jaulas cumpliendo cadena de frío (2-8°C).'
}

export default function Vacunacion() {
  const { user, esAdmin, misGalpones: authGalpones } = useAuth()
  const misGalpones = authGalpones || user?.galpones || ['g1', 'g2', 'g3']
  const [version, setVersion] = useState(0)
  const data = useMemo(() => getDb(), [version])

  // Filtros
  const [fFechaDesde, setFFechaDesde] = useState('')
  const [fFechaHasta, setFFechaHasta] = useState('')
  const [fTorre, setFTorre] = useState('')
  const [fGalpon, setFGalpon] = useState('')
  const [busqueda, setBusqueda] = useState('')

  // Modales
  const [modalFormAbierto, setModalFormAbierto] = useState(false)
  const [editandoId, setEditandoId] = useState(null)
  const [form, setForm] = useState(FORM_VACUNA_VACIO)
  const [errorForm, setErrorForm] = useState('')
  const [toastMsg, setToastMsg] = useState('')

  // Modal de Tarjeta Oficial para ver/imprimir
  const [tarjetaSeleccionada, setTarjetaSeleccionada] = useState(null)

  const bump = () => setVersion((v) => v + 1)
  const setField = (campo) => (e) => setForm({ ...form, [campo]: e.target.value })

  // Escuchar sincronización en tiempo real
  useEffect(() => {
    const handleSync = () => bump()
    window.addEventListener('avicola_db_synced', handleSync)
    window.addEventListener('storage', handleSync)
    return () => {
      window.removeEventListener('avicola_db_synced', handleSync)
      window.removeEventListener('storage', handleSync)
    }
  }, [])

  const galponById = useMemo(
    () => Object.fromEntries((data?.galpones || []).map((g) => [g.id, g])),
    [data?.galpones]
  )
  const loteById = useMemo(
    () => Object.fromEntries((data?.lotes || []).map((l) => [l.id, l])),
    [data?.lotes]
  )

  const listaVacunaciones = Array.isArray(data?.vacunaciones) ? data.vacunaciones : []

  // Filtrado de tarjetas
  const tarjetasFiltradas = useMemo(() => {
    return [...listaVacunaciones]
      .filter((v) => {
        if (fFechaDesde && v.fecha_aplicacion < fFechaDesde) return false
        if (fFechaHasta && v.fecha_aplicacion > fFechaHasta) return false
        if (fTorre && v.torre !== fTorre) return false
        if (fGalpon && v.galpon_id !== fGalpon) return false
        if (busqueda.trim()) {
          const q = busqueda.toLowerCase().trim()
          const texto = `${v.codigo || ''} ${v.vacuna_nombre || ''} ${v.enfermedad || ''} ${v.torre || ''} ${v.laboratorio || ''} ${v.lote_biologico || ''} ${v.responsable || ''}`.toLowerCase()
          if (!texto.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => (b.fecha_aplicacion || '').localeCompare(a.fecha_aplicacion || '') || (b.created_at || '').localeCompare(a.created_at || ''))
  }, [listaVacunaciones, fFechaDesde, fFechaHasta, fTorre, fGalpon, busqueda])

  // Métricas
  const totalRealizadas = listaVacunaciones.length
  const totalAvesInmunizadas = listaVacunaciones.reduce((s, v) => s + (Number(v.dosis_aves) || 0), 0)
  const torresUnicas = new Set(listaVacunaciones.map((v) => v.torre).filter(Boolean)).size
  const hoy = hoyISO()
  const proximosRefuerzos = listaVacunaciones.filter(
    (v) => v.fecha_proxima_dosis && v.fecha_proxima_dosis >= hoy
  ).length

  // Lista de todas las torres existentes en la base de datos
  const todasLasTorres = useMemo(() => {
    const setT = new Set(TORRES_COMUNES)
    listaVacunaciones.forEach((v) => {
      if (v.torre) setT.add(v.torre)
    })
    return Array.from(setT)
  }, [listaVacunaciones])

  // Abrir nuevo registro
  function abrirNuevaVacunacion() {
    setEditandoId(null)
    const numeroSiguiente = listaVacunaciones.length + 1
    const codigoSugerido = `TARJ-VAC-${String(numeroSiguiente).padStart(3, '0')}`

    setForm({
      ...FORM_VACUNA_VACIO,
      codigo: codigoSugerido,
      fecha_aplicacion: hoyISO(),
      responsable: user?.nombre || 'Administrador Avícola Coste',
      lote_biologico: `LOTE-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
    })
    setErrorForm('')
    setModalFormAbierto(true)
  }

  // Abrir edición
  function abrirEdicion(v) {
    setEditandoId(v.id)
    const esTorreComun = TORRES_COMUNES.includes(v.torre)
    const esVacunaComun = VACUNAS_CATALOGO.some((item) => item.nombre === v.vacuna_nombre)

    setForm({
      torre: esTorreComun ? v.torre : 'otra',
      torre_custom: esTorreComun ? '' : v.torre,
      galpon_id: v.galpon_id || 'g1',
      lote_id: v.lote_id || '',
      vacuna_nombre: esVacunaComun ? v.vacuna_nombre : 'otra',
      vacuna_custom: esVacunaComun ? '' : v.vacuna_nombre,
      enfermedad: v.enfermedad || '',
      dosis_aves: String(v.dosis_aves || '2500'),
      dosis_unidad: v.dosis_unidad || '1 dosis / ave',
      via_administracion: v.via_administracion || 'Agua de bebida',
      fecha_aplicacion: v.fecha_aplicacion || hoyISO(),
      fecha_proxima_dosis: v.fecha_proxima_dosis || '',
      laboratorio: v.laboratorio || '',
      lote_biologico: v.lote_biologico || '',
      registro_sanitario: v.registro_sanitario || 'ICA-14892-MV',
      responsable: v.responsable || user?.nombre || '',
      observaciones: v.observaciones || ''
    })
    setErrorForm('')
    setModalFormAbierto(true)
  }

  // Guardar Vacunación
  function handleSubmitVacuna(e) {
    e.preventDefault()
    setErrorForm('')

    const torreFinal = form.torre === 'otra' ? form.torre_custom.trim() : form.torre
    if (!torreFinal) {
      return setErrorForm('Especifica la torre de gallinas a vacunar.')
    }

    const vacunaFinal = form.vacuna_nombre === 'otra' ? form.vacuna_custom.trim() : form.vacuna_nombre
    if (!vacunaFinal) {
      return setErrorForm('Indica el nombre del biológico / vacuna aplicada.')
    }

    const aves = Number(form.dosis_aves)
    if (!aves || aves <= 0) {
      return setErrorForm('Ingresa una cantidad válida de aves vacunadas.')
    }

    if (!form.fecha_aplicacion) {
      return setErrorForm('Indica la fecha de aplicación.')
    }

    const registroData = {
      torre: torreFinal,
      galpon_id: form.galpon_id,
      lote_id: form.lote_id || '',
      vacuna_nombre: vacunaFinal,
      enfermedad: form.enfermedad.trim() || 'Control Sanitario Aviar',
      dosis_aves: aves,
      dosis_unidad: form.dosis_unidad.trim() || '1 dosis / ave',
      via_administracion: form.via_administracion,
      fecha_aplicacion: form.fecha_aplicacion,
      fecha_proxima_dosis: form.fecha_proxima_dosis || '',
      laboratorio: form.laboratorio.trim() || 'Biovet Aviar',
      lote_biologico: form.lote_biologico.trim() || `LOTE-${Date.now().toString(36).toUpperCase()}`,
      registro_sanitario: form.registro_sanitario.trim() || 'ICA-REG-MV',
      responsable: form.responsable.trim() || user?.nombre || 'Operador Granja',
      observaciones: form.observaciones.trim(),
      estado: 'realizada'
    }

    if (editandoId) {
      update('vacunaciones', editandoId, registroData)
      setToastMsg('✓ Tarjeta de vacunación actualizada con éxito')
    } else {
      const num = listaVacunaciones.length + 1
      const codigo = `TARJ-VAC-${String(num).padStart(3, '0')}`
      insert('vacunaciones', {
        ...registroData,
        codigo
      })
      setToastMsg('✓ Vacunación realizada y tarjeta sanitaria emitida con éxito')
    }

    setModalFormAbierto(false)
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  // Eliminar
  function handleEliminarVacuna(v) {
    if (!confirm(`¿Eliminar la tarjeta de vacunación ${v.codigo || v.vacuna_nombre} de ${v.torre}?`)) return
    remove('vacunaciones', v.id)
    setToastMsg('Tarjeta de vacunación eliminada')
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

  return (
    <>
      <Toast message={toastMsg} onClose={() => setToastMsg('')} />

      <PageHeader
        title="Sanidad y Vacunación de Torres"
        subtitle="Control de biológicos aplicados por torre de jaulas y emisión de tarjetas sanitarias"
        tag="Sanidad Animal y Bioseguridad"
        bgImage="./images/header_inventario.jpg"
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              className="btn btn-outline btn-sm"
              style={{ color: '#ffffff', borderColor: 'rgba(255, 255, 255, 0.4)', background: 'rgba(255, 255, 255, 0.15)' }}
              onClick={() => window.print()}
            >
              <Printer size={15} /> Imprimir Tarjetas
            </button>
            <button className="btn btn-primary btn-sm" onClick={abrirNuevaVacunacion}>
              <Syringe size={15} /> + Realizar Vacunación
            </button>
          </div>
        }
      />

      {/* Tarjetas de Métricas de Vacunación */}
      <div className="stat-grid" style={{ marginBottom: '16px' }}>
        <StatCard
          label="Vacunaciones Realizadas"
          value={totalRealizadas}
          hint="Tarjetas registradas"
          tone="green"
          icon={ShieldCheck}
        />
        <StatCard
          label="Aves Inmunizadas"
          value={totalAvesInmunizadas.toLocaleString('es-CO')}
          hint="Dosis acumuladas en torres"
          tone="blue"
          icon={Syringe}
        />
        <StatCard
          label="Torres Inmunizadas"
          value={`${torresUnicas} torres`}
          hint="Cobertura de la granja"
          tone="gold"
          icon={Layers}
        />
        <StatCard
          label="Próximos Refuerzos"
          value={proximosRefuerzos}
          hint="Revacunaciones pendientes"
          tone="purple"
          icon={Clock}
        />
      </div>

      {/* Filtro por Rango de Fecha en Calendario (Desde - Hasta) y Selectores */}
      <DateRangeFilter
        fechaDesde={fFechaDesde}
        setFechaDesde={setFFechaDesde}
        fechaHasta={fFechaHasta}
        setFechaHasta={setFFechaHasta}
        totalMatches={tarjetasFiltradas.length}
        label="Filtro de Tarjetas de Vacunación (Desde - Hasta)"
        onReset={() => {
          setFFechaDesde('')
          setFFechaHasta('')
          setFTorre('')
          setFGalpon('')
          setBusqueda('')
        }}
      >
        {/* Selector de Torre */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 140px' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Torre:</span>
          <select
            value={fTorre}
            onChange={(e) => setFTorre(e.target.value)}
            style={{ flex: 1, padding: '7px 10px', fontSize: '0.84rem' }}
          >
            <option value="">Todas las torres</option>
            {todasLasTorres.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        {/* Selector de Galpón */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 140px' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Galpón:</span>
          <select
            value={fGalpon}
            onChange={(e) => setFGalpon(e.target.value)}
            style={{ flex: 1, padding: '7px 10px', fontSize: '0.84rem' }}
          >
            <option value="">Todos los galpones</option>
            {(data?.galpones || []).map((g) => (
              <option key={g.id} value={g.id}>
                {g.nombre} ({g.codigo})
              </option>
            ))}
          </select>
        </div>

        {/* Búsqueda por texto */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 200px' }}>
          <Search size={14} style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Buscar vacuna, lote, responsable..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            style={{ flex: 1, padding: '7px 10px', fontSize: '0.84rem' }}
          />
        </div>
      </DateRangeFilter>

      {/* Grid de Tarjetas de Vacunación Realizada */}
      {tarjetasFiltradas.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '40px 16px' }}>
          <EmptyState>
            <Syringe size={36} style={{ color: 'var(--primary)', margin: '0 auto 12px', opacity: 0.8 }} />
            <p style={{ fontWeight: 600, fontSize: '1rem', color: 'var(--text-primary)' }}>
              No hay tarjetas de vacunación para estos filtros.
            </p>
            <p className="muted" style={{ fontSize: '0.85rem', marginTop: '4px' }}>
              Puedes realizar una nueva vacunación a las torres de gallinas haciendo clic en el botón.
            </p>
            <button className="btn btn-primary btn-sm" style={{ marginTop: '14px' }} onClick={abrirNuevaVacunacion}>
              <Plus size={15} /> Realizar Vacunación a Torre
            </button>
          </EmptyState>
        </div>
      ) : (
        <div className="vacuna-card-grid">
          {tarjetasFiltradas.map((v) => {
            const galpon = galponById[v.galpon_id]
            const lote = loteById[v.lote_id]
            const tieneRefuerzo = Boolean(v.fecha_proxima_dosis)

            return (
              <div key={v.id} className="vacuna-card">
                <div>
                  {/* Encabezado de la Tarjeta */}
                  <div className="vacuna-card-header">
                    <div>
                      <span className="vacuna-folio">{v.codigo || 'TARJ-VAC'}</span>
                      <div style={{ marginTop: '4px' }}>
                        <span className="vacuna-torre-badge">
                          <span>🗼</span> {v.torre}
                        </span>
                      </div>
                    </div>
                    <Badge tone="green">
                      <CheckCircle2 size={13} style={{ display: 'inline', marginRight: '3px' }} /> Realizada
                    </Badge>
                  </div>

                  {/* Título de la Vacuna */}
                  <h3 className="vacuna-card-title">{v.vacuna_nombre}</h3>
                  <p className="vacuna-card-subtitle">{v.enfermedad || 'Protección Biológica Aviar'}</p>

                  {/* Cuadrícula de Datos Clave */}
                  <div className="vacuna-meta-grid">
                    <div className="vacuna-meta-item">
                      <span className="vacuna-meta-label">Aves Inmunizadas</span>
                      <span className="vacuna-meta-val" style={{ color: '#047857' }}>
                        {Number(v.dosis_aves).toLocaleString('es-CO')} aves
                      </span>
                    </div>

                    <div className="vacuna-meta-item">
                      <span className="vacuna-meta-label">Vía de Aplicación</span>
                      <span className="vacuna-meta-val" style={{ fontSize: '0.76rem' }}>
                        {v.via_administracion}
                      </span>
                    </div>

                    <div className="vacuna-meta-item">
                      <span className="vacuna-meta-label">Fecha Aplicación</span>
                      <span className="vacuna-meta-val">
                        📅 {formatFecha(v.fecha_aplicacion)}
                      </span>
                    </div>

                    <div className="vacuna-meta-item">
                      <span className="vacuna-meta-label">Próximo Refuerzo</span>
                      <span
                        className="vacuna-meta-val"
                        style={{ color: tieneRefuerzo ? '#7c3aed' : 'var(--text-muted)' }}
                      >
                        {tieneRefuerzo ? `🔔 ${formatFecha(v.fecha_proxima_dosis)}` : 'Dosis única'}
                      </span>
                    </div>

                    <div className="vacuna-meta-item" style={{ gridColumn: 'span 2' }}>
                      <span className="vacuna-meta-label">Laboratorio & Lote</span>
                      <span className="vacuna-meta-val" style={{ fontSize: '0.76rem' }}>
                        🧪 {v.laboratorio} · Lote: <strong>{v.lote_biologico}</strong>
                      </span>
                    </div>
                  </div>

                  {/* Info de Galpón y Responsable */}
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                    <strong>Ubicación:</strong> {galpon?.nombre || 'Galpón'}
                    {lote ? ` · Lote: ${lote.codigo}` : ''}
                  </div>

                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    <strong>Aplicador:</strong> {v.responsable}
                  </div>

                  {v.observaciones && (
                    <div
                      style={{
                        marginTop: '8px',
                        padding: '6px 10px',
                        background: 'rgba(21, 71, 52, 0.04)',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        color: 'var(--text-secondary)',
                        fontStyle: 'italic'
                      }}
                    >
                      "{v.observaciones}"
                    </div>
                  )}
                </div>

                {/* Acciones de la Tarjeta */}
                <div className="vacuna-card-footer">
                  <button
                    className="btn btn-outline btn-sm"
                    style={{ fontSize: '0.78rem', padding: '5px 10px' }}
                    onClick={() => setTarjetaSeleccionada(v)}
                  >
                    <FileText size={14} /> Ver Tarjeta Oficial
                  </button>

                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      className="btn-icon"
                      title="Editar registro"
                      onClick={() => abrirEdicion(v)}
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      className="btn-icon"
                      title="Eliminar tarjeta"
                      style={{ color: 'var(--accent-red)' }}
                      onClick={() => handleEliminarVacuna(v)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* =========================================================
       * MODAL PARA REGISTRAR / EDITAR VACUNACIÓN EN TORRE
       * ======================================================= */}
      {modalFormAbierto && (
        <Modal
          title={editandoId ? 'Editar Tarjeta de Vacunación' : 'Realizar Vacunación a Torre de Gallinas'}
          onClose={() => setModalFormAbierto(false)}
          width="620px"
        >
          <form onSubmit={handleSubmitVacuna} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {errorForm && (
              <div
                style={{
                  padding: '10px 14px',
                  background: 'var(--accent-red-light)',
                  color: 'var(--accent-red)',
                  borderRadius: 'var(--radius-xs)',
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <AlertCircle size={16} />
                <span>{errorForm}</span>
              </div>
            )}

            {/* Fila 1: Torre y Galpón */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
              <Field label="Torre de Gallinas a Vacunar" hint="Selecciona la torre o ingresa una personalizada">
                <select
                  value={form.torre}
                  onChange={(e) => setForm({ ...form, torre: e.target.value })}
                  required
                >
                  {TORRES_COMUNES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  <option value="otra">+ Otra Torre / Jaula personalizada...</option>
                </select>
                {form.torre === 'otra' && (
                  <input
                    type="text"
                    placeholder="Ej: Torre B-3 / Nivel Superior"
                    value={form.torre_custom}
                    onChange={(e) => setForm({ ...form, torre_custom: e.target.value })}
                    style={{ marginTop: '6px' }}
                    required
                  />
                )}
              </Field>

              <Field label="Galpón">
                <select
                  value={form.galpon_id}
                  onChange={(e) => {
                    const gId = e.target.value
                    const g = galponById[gId]
                    setForm({
                      ...form,
                      galpon_id: gId,
                      dosis_aves: g ? String(g.capacidad || '2500') : form.dosis_aves
                    })
                  }}
                  required
                >
                  {(data?.galpones || []).map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.nombre} ({g.codigo} - Cap. {g.capacidad} aves)
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {/* Fila 2: Vacuna y Enfermedad */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
              <Field label="Vacuna / Biológico" hint="Selecciona del catálogo aviar o ingresa otra">
                <select
                  value={form.vacuna_nombre}
                  onChange={(e) => {
                    const sel = e.target.value
                    const cat = VACUNAS_CATALOGO.find((x) => x.nombre === sel)
                    if (cat) {
                      setForm({
                        ...form,
                        vacuna_nombre: sel,
                        enfermedad: cat.enfermedad,
                        via_administracion: cat.via,
                        laboratorio: cat.lab
                      })
                    } else {
                      setForm({ ...form, vacuna_nombre: sel })
                    }
                  }}
                  required
                >
                  {VACUNAS_CATALOGO.map((vac) => (
                    <option key={vac.nombre} value={vac.nombre}>
                      {vac.nombre}
                    </option>
                  ))}
                  <option value="otra">+ Otra Vacuna personalizada...</option>
                </select>
                {form.vacuna_nombre === 'otra' && (
                  <input
                    type="text"
                    placeholder="Nombre del biológico o cepa"
                    value={form.vacuna_custom}
                    onChange={(e) => setForm({ ...form, vacuna_custom: e.target.value })}
                    style={{ marginTop: '6px' }}
                    required
                  />
                )}
              </Field>

              <Field label="Enfermedad / Indicación">
                <input
                  type="text"
                  value={form.enfermedad}
                  onChange={setField('enfermedad')}
                  placeholder="Ej: Prevención Newcastle"
                  required
                />
              </Field>
            </div>

            {/* Fila 3: Cantidad de Aves y Vía */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
              <Field label="Cantidad de Aves Inmunizadas en Torre" hint="Aves vacunadas en este procedimiento">
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={form.dosis_aves}
                  onChange={setField('dosis_aves')}
                  placeholder="2500"
                  required
                />
              </Field>

              <Field label="Vía de Administración">
                <select
                  value={form.via_administracion}
                  onChange={setField('via_administracion')}
                  required
                >
                  {VIAS_ADMINISTRACION.map((via) => (
                    <option key={via} value={via}>
                      {via}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {/* Fila 4: Fechas (Aplicación y Próximo Refuerzo) */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
              <Field label="Fecha de Aplicación" hint="Fecha en que se vacunó la torre">
                <input
                  type="date"
                  value={form.fecha_aplicacion}
                  max={hoyISO()}
                  onChange={setField('fecha_aplicacion')}
                  required
                />
              </Field>

              <Field label="Fecha de Próxima Dosis / Refuerzo (Opcional)" hint="Calendario para revacunación">
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="date"
                    value={form.fecha_proxima_dosis}
                    min={form.fecha_aplicacion || hoyISO()}
                    onChange={setField('fecha_proxima_dosis')}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ fontSize: '0.72rem', padding: '4px 6px' }}
                    onClick={() => {
                      const base = form.fecha_aplicacion ? new Date(form.fecha_aplicacion + 'T00:00:00') : new Date()
                      base.setDate(base.getDate() + 60)
                      setForm({ ...form, fecha_proxima_dosis: base.toISOString().slice(0, 10) })
                    }}
                    title="Establecer a 60 días"
                  >
                    +60d
                  </button>
                </div>
              </Field>
            </div>

            {/* Fila 5: Laboratorio, Lote y Registro Sanitario */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
              <Field label="Laboratorio Fabricante">
                <input
                  type="text"
                  value={form.laboratorio}
                  onChange={setField('laboratorio')}
                  placeholder="Boehringer, Zoetis, MSD..."
                  required
                />
              </Field>

              <Field label="Lote del Biológico (N° Frasco)">
                <input
                  type="text"
                  value={form.lote_biologico}
                  onChange={setField('lote_biologico')}
                  placeholder="Ej: BI-NC-8842"
                  required
                />
              </Field>

              <Field label="Registro Sanitario ICA">
                <input
                  type="text"
                  value={form.registro_sanitario}
                  onChange={setField('registro_sanitario')}
                  placeholder="ICA-14892-MV"
                />
              </Field>
            </div>

            {/* Fila 6: Responsable y Observaciones */}
            <Field label="Responsable Técnico / Vacunador">
              <input
                type="text"
                value={form.responsable}
                onChange={setField('responsable')}
                placeholder="Nombre del médico veterinario o encargado"
                required
              />
            </Field>

            <Field label="Observaciones de Bioseguridad y Cadena de Frío">
              <textarea
                rows="2"
                value={form.observaciones}
                onChange={setField('observaciones')}
                placeholder="Ej: Se usó estabilizador azul para agua. Retiro de cloro verificado 24h previas. Consumo en 1.5 horas."
              />
            </Field>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setModalFormAbierto(false)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                <CheckCircle2 size={16} />
                {editandoId ? 'Guardar Cambios' : 'Confirmar Vacunación y Generar Tarjeta'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* =========================================================
       * MODAL DE LA TARJETA SANITARIA OFICIAL (CARNET IMPRIMIBLE)
       * ======================================================= */}
      {tarjetaSeleccionada && (
        <Modal
          title={`Tarjeta Sanitaria Oficial: ${tarjetaSeleccionada.codigo || 'TARJETA DE VACUNACIÓN'}`}
          onClose={() => setTarjetaSeleccionada(null)}
          width="750px"
        >
          <div className="tarjeta-oficial-doc">
            {/* Cabecera Oficial */}
            <div className="tarjeta-oficial-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '10px',
                    background: '#154734',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: '1.2rem'
                  }}
                >
                  AC
                </div>
                <div>
                  <h2 style={{ fontSize: '1.2rem', color: '#154734', margin: 0 }}>
                    AVÍCOLA COSTE S.A.S.
                  </h2>
                  <div style={{ fontSize: '0.78rem', color: '#486353', fontWeight: 600 }}>
                    TARJETA OFICIAL DE CONTROL SANITARIO Y VACUNACIÓN AVIAR
                  </div>
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>
                  FOLIO SANITARIO
                </div>
                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#047857' }}>
                  {tarjetaSeleccionada.codigo || 'TARJ-VAC-001'}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Emitido: {formatFecha(tarjetaSeleccionada.created_at || hoyISO())}
                </div>
              </div>
            </div>

            {/* Estado de Vacunación */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                padding: '10px 14px',
                borderRadius: '8px',
                marginBottom: '16px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={20} style={{ color: '#059669' }} />
                <strong style={{ color: '#065f46', fontSize: '0.92rem' }}>
                  PROCEDIMIENTO DE VACUNACIÓN REALIZADO Y CERTIFICADO
                </strong>
              </div>
              <span className="vacuna-torre-badge" style={{ fontSize: '0.88rem' }}>
                🗼 {tarjetaSeleccionada.torre}
              </span>
            </div>

            {/* Tabla Técnica de Trazabilidad */}
            <table className="tarjeta-oficial-table">
              <tbody>
                <tr>
                  <th>Torre de Gallinas:</th>
                  <td>
                    <strong>{tarjetaSeleccionada.torre}</strong> (Galpón:{' '}
                    {galponById[tarjetaSeleccionada.galpon_id]?.nombre || 'Galpón 1'})
                  </td>
                </tr>
                <tr>
                  <th>Población Inmunizada:</th>
                  <td>
                    <strong>{Number(tarjetaSeleccionada.dosis_aves).toLocaleString('es-CO')} aves</strong>
                  </td>
                </tr>
                <tr>
                  <th>Biológico / Vacuna:</th>
                  <td>
                    <strong>{tarjetaSeleccionada.vacuna_nombre}</strong>
                  </td>
                </tr>
                <tr>
                  <th>Enfermedad Prevenida:</th>
                  <td>{tarjetaSeleccionada.enfermedad || 'Enfermedad Aviar'}</td>
                </tr>
                <tr>
                  <th>Vía de Administración:</th>
                  <td>{tarjetaSeleccionada.via_administracion}</td>
                </tr>
                <tr>
                  <th>Laboratorio Fabricante:</th>
                  <td>{tarjetaSeleccionada.laboratorio}</td>
                </tr>
                <tr>
                  <th>N° Lote del Biológico:</th>
                  <td>
                    <code>{tarjetaSeleccionada.lote_biologico}</code>
                  </td>
                </tr>
                <tr>
                  <th>Registro Sanitario ICA:</th>
                  <td>{tarjetaSeleccionada.registro_sanitario}</td>
                </tr>
                <tr>
                  <th>Fecha de Aplicación:</th>
                  <td>
                    <strong>{formatFecha(tarjetaSeleccionada.fecha_aplicacion)}</strong>
                  </td>
                </tr>
                <tr>
                  <th>Próxima Dosis / Refuerzo:</th>
                  <td>
                    {tarjetaSeleccionada.fecha_proxima_dosis ? (
                      <span style={{ color: '#7c3aed', fontWeight: 700 }}>
                        {formatFecha(tarjetaSeleccionada.fecha_proxima_dosis)}
                      </span>
                    ) : (
                      'Inmunización de dosis única / según plan vacunal'
                    )}
                  </td>
                </tr>
                <tr>
                  <th>Observaciones de Campo:</th>
                  <td>{tarjetaSeleccionada.observaciones || 'Sin novedades en la aplicación.'}</td>
                </tr>
              </tbody>
            </table>

            {/* Código QR y Cuadro de Firmas */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                marginTop: '20px',
                paddingTop: '14px',
                borderTop: '1px solid #cbd5e1'
              }}
            >
              {/* QR Simulado de Trazabilidad */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    padding: '8px',
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <QrCode size={48} style={{ color: '#064e3b' }} />
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  <div>Trazabilidad Sanitaria Granja</div>
                  <div>ID: {tarjetaSeleccionada.id}</div>
                  <div>Verificado por Avícola Coste</div>
                </div>
              </div>

              {/* Bloque de Firmas */}
              <div style={{ display: 'flex', gap: '30px' }}>
                <div style={{ textAlign: 'center', minWidth: '160px' }}>
                  <div style={{ height: '36px' }} />
                  <div className="firma-linea">
                    {tarjetaSeleccionada.responsable}
                    <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 'normal' }}>
                      Responsable Técnico / Vacunador
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: 'center', minWidth: '150px' }}>
                  <div style={{ height: '36px' }} />
                  <div className="firma-linea">
                    Avícola Coste S.A.S.
                    <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 'normal' }}>
                      Sello de Bioseguridad
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Botones de Acción */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
            <button className="btn btn-secondary" onClick={() => window.print()}>
              <Printer size={16} /> Imprimir Tarjeta Sanitaria
            </button>
            <button className="btn btn-outline" onClick={() => setTarjetaSeleccionada(null)}>
              Cerrar
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
