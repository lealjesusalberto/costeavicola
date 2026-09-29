import { useMemo, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getDb } from '../services/db'
import { useAuth } from '../context/AuthContext'
import { PageHeader, StatCard, Badge, EmptyState } from '../components/ui'
import { hoyISO, isoRelativo, formatFecha, esVencida } from '../utils/format'
import {
  Egg,
  Layers,
  Bird,
  Skull,
  CheckSquare,
  TrendingUp,
  FileText,
  AlertTriangle,
  ArrowRight,
  Plus,
  Syringe
} from 'lucide-react'

export default function Dashboard() {
  const { user, esAdmin, misGalpones: authGalpones } = useAuth()
  const misGalpones = authGalpones || user?.galpones || ['g1', 'g2', 'g3']
  const [hoy] = useState(hoyISO())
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

  const galponById = Object.fromEntries(data.galpones.map((g) => [g.id, g]))
  const usuarioById = Object.fromEntries(data.usuarios.map((u) => [u.id, u]))
  const loteById = Object.fromEntries(data.lotes.map((l) => [l.id, l]))

  const lotesVisibles = data.lotes
  const prodVisible = data.produccion

  // Recolección hoy vs ayer
  const huevosHoy = prodVisible
    .filter((p) => p.fecha === hoy)
    .reduce((s, p) => s + p.total_huevos, 0)
  const cubetasHoy = Math.floor(huevosHoy / 30)
  const ayerISO = isoRelativo(1)
  const huevosAyer = prodVisible
    .filter((p) => p.fecha === ayerISO)
    .reduce((s, p) => s + p.total_huevos, 0)
  const mesActual = hoy.slice(0, 7)
  const huevosMes = prodVisible
    .filter((p) => p.fecha.startsWith(mesActual))
    .reduce((s, p) => s + p.total_huevos, 0)

  // Población y postura
  const activos = lotesVisibles.filter((l) => l.estado === 'activo')
  const avesPonedoras = activos
    .filter((l) => l.tipo_ave === 'ponedora')
    .reduce((s, l) => s + l.existencias, 0)
  const avesEngorde = activos
    .filter((l) => l.tipo_ave === 'engorde')
    .reduce((s, l) => s + l.existencias, 0)

  const posturaHoyPct = avesPonedoras > 0
    ? ((huevosHoy / avesPonedoras) * 100).toFixed(1)
    : '0'

  // Decesos
  const decesosVisibles = data.movimientos.filter(
    (m) =>
      m.tipo === 'mortalidad' &&
      (esAdmin || misGalpones.includes(loteById[m.lote_id]?.galpon_id))
  )
  const decesosMes = decesosVisibles
    .filter((d) => d.fecha.startsWith(mesActual))
    .reduce((s, d) => s + d.cantidad, 0)

  // Tareas
  const tareasVisibles = data.tareas.filter(
    (t) => esAdmin || t.asignado_a === user?.id
  )
  const pendientes = tareasVisibles.filter(
    (t) => t.estado === 'pendiente' || t.estado === 'en_progreso'
  )
  const vencidas = pendientes.filter(esVencida)

  // Serie de los últimos 7 días para vista móvil perfecta
  const serie = []
  for (let i = 6; i >= 0; i--) {
    const fecha = isoRelativo(i)
    const total = prodVisible
      .filter((p) => p.fecha === fecha)
      .reduce((s, p) => s + p.total_huevos, 0)
    serie.push({ fecha, total })
  }
  const maxSerie = Math.max(...serie.map((s) => s.total), 1)

  const proximasTareas = pendientes
    .sort((a, b) => (a.fecha_limite || '').localeCompare(b.fecha_limite || ''))
    .slice(0, 5)

  return (
    <>
      {/* Banner Principal Agro-Tech con Imagen de Granja */}
      <div
        className="hero-banner"
        style={{
          backgroundImage: "linear-gradient(90deg, rgba(10, 38, 27, 0.95) 0%, rgba(21, 71, 52, 0.88) 55%, rgba(21, 71, 52, 0.35) 100%), url('./images/header_dashboard.jpg')"
        }}
      >
        <div className="hero-banner-content">
          <div className="hero-status-tag">
            <span className="pulse-dot" /> Granja Avícola Coste · En Operación
          </div>
          <h1 className="hero-title">¡Hola, {user?.nombre ? user.nombre.split(' ')[0] : 'Administrador'}!</h1>
          <p className="hero-subtitle">
            {formatFecha(hoy)} · Control de postura, inventario animal y sanidad en tiempo real
          </p>
        </div>
        <div className="hero-banner-actions">
          <Link to="/produccion" className="btn btn-primary">
            <Plus size={16} /> Recolectar Huevos
          </Link>
          <Link to="/reportes" className="btn btn-hero-secondary">
            <FileText size={16} /> Ver Reportes
          </Link>
        </div>
      </div>

      {/* Botones de Acción Rápida Móvil (Quick Actions) */}
      <div className="quick-actions-bar">
        <Link to="/produccion" className="quick-action-chip chip-green">
          <Egg size={15} /> + Recolección
        </Link>
        <Link to="/vacunacion" className="quick-action-chip chip-blue">
          <Syringe size={15} /> + Vacunación Torres
        </Link>
        {esAdmin && (
          <Link to="/inventario" className="quick-action-chip chip-gold">
            <Bird size={15} /> + Nuevo Lote
          </Link>
        )}
        <Link to="/inventario" className="quick-action-chip chip-red">
          <Skull size={15} /> Reportar Baja
        </Link>
        <Link to="/tareas" className="quick-action-chip chip-gold">
          <CheckSquare size={15} /> Tareas ({pendientes.length})
        </Link>
      </div>

      {/* Alerta de Tareas Vencidas */}
      {vencidas.length > 0 && (
        <div className="alert alert-warning" style={{ alignItems: 'center' }}>
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1, fontSize: '0.85rem' }}>
            Tienes <strong>{vencidas.length} tarea(s) vencida(s)</strong> que requieren atención.
          </div>
          <Link to="/tareas" className="btn btn-outline btn-sm" style={{ padding: '4px 10px' }}>
            Ver
          </Link>
        </div>
      )}

      {/* Métricas Principales en Grid Responsivo 2x2 en móvil */}
      <div className="stat-grid">
        <StatCard
          label="Recolección Hoy"
          value={`${huevosHoy.toLocaleString('es-CO')} u.`}
          hint={ayerISO ? `Ayer: ${huevosAyer.toLocaleString('es-CO')} u.` : 'Sin registro de ayer'}
          tone="green"
          icon={Egg}
        />
        <StatCard
          label="Cubetas (30u)"
          value={`${cubetasHoy}`}
          hint={`Mes: ${Math.floor(huevosMes / 30).toLocaleString('es-CO')} cubetas`}
          tone="gold"
          icon={Layers}
        />
        <StatCard
          label="Tasa de Postura"
          value={`${posturaHoyPct}%`}
          hint={`${avesPonedoras.toLocaleString('es-CO')} ponedoras`}
          tone="purple"
          icon={TrendingUp}
        />
        <StatCard
          label="Ponedoras Vivas"
          value={avesPonedoras.toLocaleString('es-CO')}
          hint={`Engorde: ${avesEngorde.toLocaleString('es-CO')}`}
          tone="blue"
          icon={Bird}
        />
        <StatCard
          label="Bajas del Mes"
          value={`${decesosMes.toLocaleString('es-CO')}`}
          hint="Control zoosanitario"
          tone="red"
          icon={Skull}
        />
        <StatCard
          label="Tareas Pendientes"
          value={pendientes.length}
          hint={vencidas.length > 0 ? `${vencidas.length} vencida(s)` : 'Al día'}
          tone={vencidas.length > 0 ? 'red' : ''}
          icon={CheckSquare}
        />
      </div>

      <div className="grid-2">
        {/* Gráfico de Producción */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <h2>Recolección · Últimos 7 días</h2>
            <Link to="/reportes" className="btn-icon" title="Ver reportes detallados">
              <ArrowRight size={18} />
            </Link>
          </div>

          <div className="chart-bar-wrap">
            {serie.map((s) => (
              <div
                key={s.fecha}
                className="chart-bar-item"
                title={`${formatFecha(s.fecha)}: ${s.total} huevos (${Math.floor(s.total / 30)} cubetas)`}
              >
                <div
                  className="chart-bar-fill"
                  style={{ height: `${Math.max(6, Math.round((s.total / maxSerie) * 100))}%` }}
                />
                <span className="chart-label">{formatFecha(s.fecha).slice(0, 5)}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '28px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            <span>← Hace 7 días</span>
            <span>Hoy ({formatFecha(hoy).slice(0, 5)}) →</span>
          </div>
        </div>

        {/* Tareas Próximas */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h2>Tareas del Día</h2>
            <Link to="/tareas" className="btn btn-outline btn-sm">
              Ver todas ({pendientes.length})
            </Link>
          </div>

          {proximasTareas.length === 0 ? (
            <EmptyState>No hay tareas pendientes asignadas.</EmptyState>
          ) : (
            proximasTareas.map((t) => (
              <div
                key={t.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 0',
                  borderBottom: '1px solid var(--border)'
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <strong style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>{t.titulo}</strong>
                  <div className="muted" style={{ fontSize: '0.75rem' }}>
                    {usuarioById[t.asignado_a]?.nombre || 'Sin asignar'} · {galponById[t.galpon_id]?.nombre || 'General'}
                  </div>
                </div>
                <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {esVencida(t) ? (
                    <Badge tone="red">Vencida</Badge>
                  ) : (
                    <span className="muted" style={{ fontSize: '0.78rem' }}>
                      {formatFecha(t.fecha_limite)}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Sección de Vacunaciones Realizadas en Torres */}
      <div className="card" style={{ marginTop: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Syringe size={18} style={{ color: 'var(--primary)' }} />
            <h2 style={{ fontSize: '1.05rem', margin: 0 }}>Sanidad: Tarjetas de Vacunación en Torres</h2>
          </div>
          <Link to="/vacunacion" className="btn btn-outline btn-sm">
            Ver todas las tarjetas ({(data.vacunaciones || []).length}) <ArrowRight size={13} />
          </Link>
        </div>

        {(data.vacunaciones || []).length === 0 ? (
          <EmptyState>No hay registros de vacunación en las torres aún.</EmptyState>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
            {(data.vacunaciones || []).slice(0, 3).map((v) => (
              <div
                key={v.id}
                style={{
                  background: 'var(--surface-secondary)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="vacuna-torre-badge" style={{ fontSize: '0.78rem', padding: '3px 8px' }}>
                    🗼 {v.torre}
                  </span>
                  <Badge tone="green">✓ Realizada</Badge>
                </div>
                <strong style={{ fontSize: '0.92rem', color: 'var(--text-primary)' }}>{v.vacuna_nombre}</strong>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {Number(v.dosis_aves).toLocaleString('es-CO')} aves · {v.via_administracion}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  Aplicado: <strong>{formatFecha(v.fecha_aplicacion)}</strong>
                  {v.fecha_proxima_dosis ? ` · Refuerzo: ${formatFecha(v.fecha_proxima_dosis)}` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
