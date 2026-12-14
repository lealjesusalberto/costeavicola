import { useMemo, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getDb, getConfig, insert, update, remove } from '../services/db'
import { useAuth } from '../context/AuthContext'
import { PageHeader, Modal, Field, Badge, EmptyState, StatCard } from '../components/ui'
import { hoyISO, formatFecha, esVencida } from '../utils/format'
import { generarAlertasSistema } from '../utils/avicola'
import {
  CheckSquare,
  Clock,
  AlertCircle,
  AlertTriangle,
  Plus,
  Filter,
  CheckCircle2,
  Calendar,
  User,
  Edit2,
  Trash2,
  Check,
  ArrowRight
} from 'lucide-react'

const TIPOS = ['alimentacion', 'limpieza', 'vacunacion', 'recoleccion', 'mantenimiento', 'otra']
const PRIORIDADES = { alta: 'red', media: 'gold', baja: 'gray' }
const ESTADOS = {
  pendiente: { label: 'Pendiente', tone: 'blue' },
  en_progreso: { label: 'En progreso', tone: 'purple' },
  completada: { label: 'Completada', tone: 'green' },
  cancelada: { label: 'Cancelada', tone: 'gray' }
}

const FORM_VACIO = {
  titulo: '',
  tipo: 'limpieza',
  descripcion: '',
  asignado_a: '',
  prioridad: 'media',
  galpon_id: '',
  lote_id: '',
  fecha_limite: hoyISO()
}

export default function Tareas() {
  const { user, esAdmin } = useAuth()
  const [version, setVersion] = useState(0)
  const data = useMemo(() => getDb(), [version])

  // Escuchar sincronización en tiempo real
  useEffect(() => {
    const handleSync = () => setVersion((v) => v + 1)
    window.addEventListener('avicola_db_synced', handleSync)
    window.addEventListener('storage', handleSync)
    return () => {
      window.removeEventListener('avicola_db_synced', handleSync)
      window.removeEventListener('storage', handleSync)
    }
  }, [])

  const [mostrarLeidas, setMostrarLeidas] = useState(false)
  const [fEstado, setFEstado] = useState('')
  const [fAsignado, setFAsignado] = useState('')
  const [modalAbierto, setModalAbierto] = useState(false)
  const [editandoId, setEditandoId] = useState(null)
  const [form, setForm] = useState(FORM_VACIO)
  const [errorForm, setErrorForm] = useState('')
  const [completando, setCompletando] = useState(null)
  const [nota, setNota] = useState('')

  const bump = () => setVersion((v) => v + 1)
  const set = (campo) => (e) => setForm({ ...form, [campo]: e.target.value })

  const usuarioById = Object.fromEntries(data.usuarios.map((u) => [u.id, u]))
  const galponById = Object.fromEntries(data.galpones.map((g) => [g.id, g]))
  const loteById = Object.fromEntries(data.lotes.map((l) => [l.id, l]))
  const trabajadores = data.usuarios.filter((u) => u.activo)
  const config = getConfig()
  const todasAlertasSistema = useMemo(() => generarAlertasSistema(data, config, hoyISO(), true), [data, config])
  const alertasSistema = todasAlertasSistema.filter((a) => !a.leida)
  const alertasLeidas = todasAlertasSistema.filter((a) => a.leida)
  const alertasVisibles = mostrarLeidas ? todasAlertasSistema : alertasSistema

  function marcarAlertaLeida(alId) {
    const actuales = Array.isArray(config.alertas_leidas) ? config.alertas_leidas : []
    if (!actuales.includes(alId)) {
      update('configuracion', 'config_general', { alertas_leidas: [...actuales, alId] })
      bump()
    }
  }

  function restaurarAlerta(alId) {
    const actuales = Array.isArray(config.alertas_leidas) ? config.alertas_leidas : []
    update('configuracion', 'config_general', { alertas_leidas: actuales.filter((id) => id !== alId) })
    bump()
  }

  function marcarTodasLeidas() {
    const actuales = new Set(Array.isArray(config.alertas_leidas) ? config.alertas_leidas : [])
    for (const al of alertasSistema) actuales.add(al.id)
    update('configuracion', 'config_general', { alertas_leidas: Array.from(actuales) })
    bump()
  }

  const tareasVisibles = [...data.tareas]
    .filter((t) => esAdmin || t.asignado_a === user.id)
    .filter((t) => !fEstado || t.estado === fEstado || (fEstado === 'vencida' && esVencida(t)))
    .filter((t) => !fAsignado || t.asignado_a === fAsignado)
    .sort((a, b) => (a.fecha_limite || '').localeCompare(b.fecha_limite || ''))

  const todasVisibles = data.tareas.filter((t) => esAdmin || t.asignado_a === user.id)
  const pendientes = todasVisibles.filter((t) => t.estado === 'pendiente')
  const enProgreso = todasVisibles.filter((t) => t.estado === 'en_progreso')
  const completadas = todasVisibles.filter((t) => t.estado === 'completada')
  const vencidas = todasVisibles.filter((t) => esVencida(t))

  function abrirNueva() {
    setEditandoId(null)
    setForm({ ...FORM_VACIO, asignado_a: user.id })
    setErrorForm('')
    setModalAbierto(true)
  }

  function abrirEdicion(t) {
    setEditandoId(t.id)
    setForm({
      titulo: t.titulo,
      tipo: t.tipo,
      descripcion: t.descripcion || '',
      asignado_a: t.asignado_a,
      prioridad: t.prioridad,
      galpon_id: t.galpon_id || '',
      lote_id: t.lote_id || '',
      fecha_limite: t.fecha_limite
    })
    setErrorForm('')
    setModalAbierto(true)
  }

  function guardar(e) {
    e.preventDefault()
    if (!form.titulo.trim()) return setErrorForm('El título es obligatorio.')
    if (!form.asignado_a) return setErrorForm('Selecciona un empleado.')
    if (!form.fecha_limite && editandoId === null) return setErrorForm('Indica la fecha límite.')

    const datos = {
      titulo: form.titulo.trim(),
      tipo: form.tipo,
      descripcion: form.descripcion.trim(),
      asignado_a: form.asignado_a,
      prioridad: form.prioridad,
      galpon_id: form.galpon_id || null,
      lote_id: form.lote_id || null,
      fecha_limite: form.fecha_limite
    }
    if (editandoId) update('tareas', editandoId, datos)
    else {
      insert('tareas', {
        ...datos,
        creado_por: user.id,
        estado: 'pendiente',
        notas: '',
        completed_at: null
      })
    }

    setModalAbierto(false)
    bump()
  }

  function cambiarEstado(t, estado) {
    update('tareas', t.id, {
      estado,
      completed_at: estado === 'completada' ? new Date().toISOString() : null
    })
    bump()
  }

  function completarConNota() {
    const actual = data.tareas.find((t) => t.id === completando.id)
    const notas = [actual?.notas, nota.trim()].filter(Boolean).join(' | ')
    update('tareas', completando.id, {
      estado: 'completada',
      notas,
      completed_at: new Date().toISOString()
    })
    setCompletando(null)
    setNota('')
    bump()
  }

  function eliminar(t) {
    if (!confirm(`¿Eliminar la tarea "${t.titulo}"?`)) return
    remove('tareas', t.id)
    bump()
  }

  return (
    <>
      <PageHeader
        title="Alertas y Tareas"
        subtitle={
          esAdmin
            ? 'Avisos automáticos del sistema y labores operativas de la granja'
            : 'Alertas y actividades programadas'
        }
        tag="Operaciones y Seguimiento"
        bgImage="./images/header_tareas.jpg"
        actions={
          esAdmin && (
            <button className="btn btn-primary" onClick={abrirNueva}>
              <Plus size={18} /> Nueva Tarea
            </button>
          )
        }
      />

      <div className="stat-grid">
        <StatCard
          label="Pendientes"
          value={pendientes.length}
          hint="Por iniciar"
          tone="blue"
          icon={Clock}
        />
        <StatCard
          label="En Progreso"
          value={enProgreso.length}
          hint="En ejecución"
          tone="purple"
          icon={CheckSquare}
        />
        <StatCard
          label="Vencidas"
          value={vencidas.length}
          hint={vencidas.length > 0 ? 'Atención urgente' : 'Al día'}
          tone={vencidas.length > 0 ? 'red' : ''}
          icon={AlertCircle}
        />
        <StatCard
          label="Alertas del Sistema"
          value={alertasSistema.length}
          hint={alertasSistema.length > 0 ? 'Requieren revisión' : 'Sin alertas'}
          tone={alertasSistema.length > 0 ? 'gold' : 'green'}
          icon={AlertTriangle}
        />
        <StatCard
          label="Completadas"
          value={completadas.length}
          hint="Cumplidas"
          tone="green"
          icon={CheckCircle2}
        />
      </div>

      {/* Alertas automáticas del sistema */}
      <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <AlertTriangle size={18} /> Alertas Automáticas ({alertasSistema.length})
          </h2>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {alertasSistema.length > 0 && (
              <button type="button" className="btn btn-outline btn-sm" onClick={marcarTodasLeidas}>
                <Check size={13} /> Marcar todas leídas
              </button>
            )}
            {alertasLeidas.length > 0 && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setMostrarLeidas((v) => !v)}>
                {mostrarLeidas ? 'Ocultar leídas' : `Ver leídas (${alertasLeidas.length})`}
              </button>
            )}
            <Link to="/configuracion" className="btn btn-outline btn-sm">Configurar Umbrales</Link>
          </div>
        </div>
        {alertasVisibles.length === 0 ? (
          <p className="muted" style={{ fontSize: '0.84rem' }}>Todo al día. No hay alertas pendientes en este momento.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {alertasVisibles.map((al) => (
              <div
                key={al.id}
                className="card"
                style={{
                  padding: '10px 12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap',
                  background: 'var(--surface-secondary)',
                  opacity: al.leida ? 0.6 : 1
                }}
              >
                <div>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <Badge tone={al.leida ? 'gray' : (PRIORIDADES[al.prioridad] || 'gray')}>
                      {al.leida ? 'leída' : al.prioridad}
                    </Badge>
                    {al.lote_codigo && <Badge tone="blue">{al.lote_codigo}</Badge>}
                    <strong style={{ fontSize: '0.88rem' }}>{al.titulo}</strong>
                  </div>
                  <div className="muted" style={{ fontSize: '0.78rem', marginTop: '2px' }}>
                    {al.detalle} · Fecha ref.: {formatFecha(al.fecha)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                  {al.leida ? (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => restaurarAlerta(al.id)}>
                      Restaurar
                    </button>
                  ) : (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => marcarAlertaLeida(al.id)} title="Marcar como ya leída">
                      <Check size={13} /> Leída
                    </button>
                  )}
                  <Link to={al.ruta} className="btn btn-outline btn-sm">
                    Atender <ArrowRight size={13} />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{ marginBottom: '16px', padding: '12px 16px' }}>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
            <Filter size={15} /> <strong>Filtros:</strong>
          </div>
          <select
            value={fEstado}
            onChange={(e) => setFEstado(e.target.value)}
            style={{ width: 'auto', padding: '7px 10px', fontSize: '0.85rem' }}
          >
            <option value="">Todos los estados</option>
            <option value="vencida">🚨 Solo Vencidas</option>
            {Object.entries(ESTADOS).map(([id, e]) => (
              <option key={id} value={id}>{e.label}</option>
            ))}
          </select>
          {esAdmin && (
            <select
              value={fAsignado}
              onChange={(e) => setFAsignado(e.target.value)}
              style={{ width: 'auto', padding: '7px 10px', fontSize: '0.85rem' }}
            >
              <option value="">Todos los empleados</option>
              {trabajadores.map((u) => (
                <option key={u.id} value={u.id}>{u.nombre}</option>
              ))}
            </select>
          )}
          {(fEstado || fAsignado) && (
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                setFEstado('')
                setFAsignado('')
              }}
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Lista Móvil Estilo Todo Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {tareasVisibles.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '36px 16px' }}>
            <EmptyState>No hay tareas que coincidan con los filtros.</EmptyState>
          </div>
        ) : (
          tareasVisibles.map((t) => {
            const vencida = esVencida(t)
            return (
              <div key={t.id} className="card" style={{ padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                        {t.titulo}
                      </strong>
                      <Badge tone={ESTADOS[t.estado]?.tone}>
                        {ESTADOS[t.estado]?.label}
                      </Badge>
                      <Badge tone={PRIORIDADES[t.prioridad]}>
                        {t.prioridad}
                      </Badge>
                    </div>

                    {t.descripcion && (
                      <p className="muted" style={{ fontSize: '0.8rem', marginTop: '4px' }}>
                        {t.descripcion}
                      </p>
                    )}

                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '8px', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <User size={13} /> {usuarioById[t.asignado_a]?.nombre || 'Sin asignar'}
                      </span>
                      {galponById[t.galpon_id] && (
                        <span>• {galponById[t.galpon_id]?.nombre}</span>
                      )}
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <Calendar size={13} /> {formatFecha(t.fecha_limite)}
                      </span>
                      {vencida && <span className="badge badge-red">Vencida</span>}
                    </div>

                    {t.notas && (
                      <div
                        style={{
                          marginTop: '8px',
                          background: '#fffbeb',
                          border: '1px solid #fde68a',
                          color: '#92400e',
                          padding: '4px 8px',
                          borderRadius: '6px',
                          fontSize: '0.75rem'
                        }}
                      >
                        <strong>Evidencia/Nota:</strong> {t.notas}
                      </div>
                    )}
                  </div>
                </div>

                {/* Acciones de la Tarea */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '10px', borderTop: '1px solid var(--border-subtle)', paddingTop: '8px' }}>
                  {!esAdmin && t.estado === 'pendiente' && (
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => cambiarEstado(t, 'en_progreso')}
                    >
                      Iniciar labor
                    </button>
                  )}
                  {['pendiente', 'en_progreso'].includes(t.estado) && (
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setCompletando(t)
                        setNota('')
                      }}
                    >
                      <Check size={14} /> Completar
                    </button>
                  )}
                  {esAdmin && (
                    <>
                      <button
                        className="btn-icon"
                        title="Editar tarea"
                        onClick={() => abrirEdicion(t)}
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        className="btn-icon"
                        title="Eliminar tarea"
                        style={{ color: 'var(--accent-red)' }}
                        onClick={() => eliminar(t)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      {modalAbierto && (
        <Modal
          title={editandoId ? 'Editar Tarea' : 'Nueva Tarea Operativa'}
          onClose={() => setModalAbierto(false)}
        >
          <form onSubmit={guardar}>
            <Field label="Título de la Actividad">
              <input
                value={form.titulo}
                onChange={set('titulo')}
                placeholder="Ej.: Revisar bebederos Galpón 1"
                required
              />
            </Field>

            <div className="form-row">
              <Field label="Tipo de Labor">
                <select value={form.tipo} onChange={set('tipo')}>
                  {TIPOS.map((t) => (
                    <option key={t} value={t} style={{ textTransform: 'capitalize' }}>
                      {t}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Prioridad">
                <select value={form.prioridad} onChange={set('prioridad')}>
                  <option value="alta">Alta</option>
                  <option value="media">Media</option>
                  <option value="baja">Baja</option>
                </select>
              </Field>
            </div>

            <Field label="Instrucciones">
              <textarea
                value={form.descripcion}
                onChange={set('descripcion')}
                placeholder="Detalle de la labor a ejecutar…"
                rows={2}
              />
            </Field>

            <Field label="Asignar al Empleado">
              <select value={form.asignado_a} onChange={set('asignado_a')} required>
                <option value="">Selecciona trabajador…</option>
                {trabajadores.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre} ({u.rol})
                  </option>
                ))}
              </select>
            </Field>

            <div className="form-row">
              <Field label="Galpón">
                <select value={form.galpon_id} onChange={set('galpon_id')}>
                  <option value="">— Ninguno / General —</option>
                  {data.galpones.map((g) => (
                    <option key={g.id} value={g.id}>{g.codigo} · {g.nombre}</option>
                  ))}
                </select>
              </Field>
              <Field label="Fecha Límite">
                <input
                  type="date"
                  value={form.fecha_limite}
                  onChange={set('fecha_limite')}
                  required
                />
              </Field>
            </div>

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
                Guardar Tarea
              </button>
            </div>
          </form>
        </Modal>
      )}

      {completando && (
        <Modal
          title={`Completar: ${completando.titulo}`}
          onClose={() => setCompletando(null)}
        >
          <Field
            label="Nota de Cierre o Evidencia"
            hint="Describe observaciones o novedades encontradas."
          >
            <textarea
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Ej.: Tarea completada sin novedades, bebederos limpios..."
              rows={3}
            />
          </Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setCompletando(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={completarConNota}
            >
              Confirmar como Completada
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
