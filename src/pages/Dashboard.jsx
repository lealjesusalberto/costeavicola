import { useMemo, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getDb, getConfig } from '../services/db'
import { obtenerTasasDesdeApi, getTasaActiva } from '../services/tasas'
import { useAuth } from '../context/AuthContext'
import { PageHeader, StatCard, Badge, EmptyState, DateRangeFilter } from '../components/ui'
import { hoyISO, isoRelativo, inicioMesISO, formatFecha, formatMoneda, esVencida } from '../utils/format'
import { calcularEstadisticasLote, generarAlertasSistema } from '../utils/avicola'
import { calcularResumenIntegral } from '../components/ReportesIntegrales'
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
  Syringe,
  Package,
  DollarSign
} from 'lucide-react'

export default function Dashboard() {
  const { user, esAdmin, misGalpones: authGalpones } = useAuth()
  const misGalpones = authGalpones || user?.galpones || ['g1', 'g2', 'g3']
  const [hoy] = useState(hoyISO())
  const [desde, setDesde] = useState(inicioMesISO())
  const [hasta, setHasta] = useState(hoyISO())
  const [version, setVersion] = useState(0)
  const data = useMemo(() => getDb(), [version])
  const config = getConfig()

  // Escuchar sincronización en tiempo real
  useEffect(() => {
    if (!config.tasa_bcv || !config.tasa_usdt_binance) {
      obtenerTasasDesdeApi().then(() => setVersion((v) => v + 1)).catch(() => {})
    }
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

  // Recolección hoy vs período
  const huevosHoy = prodVisible
    .filter((p) => p.fecha === hoy)
    .reduce((s, p) => s + p.total_huevos, 0)
  const cubetasHoy = Math.floor(huevosHoy / 30)
  const ayerISO = isoRelativo(1)
  const huevosAyer = prodVisible
    .filter((p) => p.fecha === ayerISO)
    .reduce((s, p) => s + p.total_huevos, 0)
  const huevosPeriodo = prodVisible
    .filter((p) => (!desde || p.fecha >= desde) && (!hasta || p.fecha <= hasta))
    .reduce((s, p) => s + p.total_huevos, 0)
  const totalAptosGlobal = prodVisible.reduce((s, p) => s + (Number(p.aptos) || 0), 0)
  const totalSalidasGlobal = (data.movimientos_huevos || []).reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
  const huevosDisponibles = Math.max(0, totalAptosGlobal - totalSalidasGlobal)

  // Población y postura
  const activos = lotesVisibles.filter((l) => l.estado === 'activo')
  const avesPonedoras = activos
    .filter((l) => l.tipo_ave === 'ponedora')
    .reduce((s, l) => s + calcularEstadisticasLote(l, data.movimientos).vivas, 0)
  const avesEngorde = activos
    .filter((l) => l.tipo_ave === 'engorde')
    .reduce((s, l) => s + calcularEstadisticasLote(l, data.movimientos).vivas, 0)
  const totalAvesVivas = avesPonedoras + avesEngorde
  const totalInicialActivos = activos.reduce((s, l) => s + (Number(l.cantidad_inicial) || 0), 0)

  const posturaHoyPct = avesPonedoras > 0
    ? ((huevosHoy / avesPonedoras) * 100).toFixed(1)
    : '0'

  // Decesos del período / mes
  const decesosVisibles = data.movimientos.filter(
    (m) =>
      m.tipo === 'mortalidad' &&
      (esAdmin || misGalpones.includes(loteById[m.lote_id]?.galpon_id))
  )
  const decesosPeriodo = decesosVisibles
    .filter((d) => (!desde || d.fecha >= desde) && (!hasta || d.fecha <= hasta))
    .reduce((s, d) => s + (Number(d.cantidad) || 0), 0)
  const mortalidadPctPeriodo = totalInicialActivos > 0
    ? ((decesosPeriodo / totalInicialActivos) * 100).toFixed(1)
    : '0.0'

  // Inventario disponible de alimento
  const alimentoDisponibleKg = (data.insumos || [])
    .filter((i) => i.categoria === 'alimento')
    .reduce((s, i) => s + (Number(i.existencia_actual) || 0), 0)

  // Alertas y Tareas
  const alertasSistema = useMemo(() => generarAlertasSistema(data, config, hoy), [data, config, hoy])
  const tareasVisibles = data.tareas.filter(
    (t) => esAdmin || t.asignado_a === user?.id
  )
  const pendientes = tareasVisibles.filter(
    (t) => t.estado === 'pendiente' || t.estado === 'en_progreso'
  )
  const vencidas = pendientes.filter(esVencida)

  // Finanzas del período
  const finPeriodo = useMemo(() => calcularResumenIntegral(data, desde, hasta), [data, desde, hasta])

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
          <Link to="/lotes" className="quick-action-chip chip-gold">
            <Bird size={15} /> + Nuevo Lote
          </Link>
        )}
        <Link to="/lotes" className="quick-action-chip chip-red">
          <Skull size={15} /> Reportar Baja
        </Link>
        <Link to="/tareas" className="quick-action-chip chip-gold">
          <CheckSquare size={15} /> Alertas ({alertasSistema.length + pendientes.length})
        </Link>
      </div>

      {/* Selector de Período */}
      <DateRangeFilter
        fechaDesde={desde}
        setFechaDesde={setDesde}
        fechaHasta={hasta}
        setFechaHasta={setHasta}
        label="Período del Tablero"
        onReset={() => { setDesde(inicioMesISO()); setHasta(hoyISO()) }}
      />

      {/* Alerta de Tareas Vencidas o Alertas del Sistema */}
      {(vencidas.length > 0 || alertasSistema.length > 0) && (
        <div className="alert alert-warning" style={{ alignItems: 'center' }}>
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1, fontSize: '0.85rem' }}>
            Tienes <strong>{alertasSistema.length} alerta(s) del sistema</strong> y <strong>{vencidas.length} tarea(s) vencida(s)</strong> que requieren atención.
          </div>
          <Link to="/tareas" className="btn btn-outline btn-sm" style={{ padding: '4px 10px' }}>
            Ver
          </Link>
        </div>
      )}

      {/* Métricas Principales */}
      <div className="stat-grid">
        <StatCard
          label="Total de Aves Vivas"
          value={totalAvesVivas.toLocaleString('es-CO')}
          hint={`${activos.length} lote(s) activo(s)`}
          tone="green"
          icon={Bird}
        />
        <StatCard
          label="Pollos de engorde vivos"
          value={avesEngorde.toLocaleString('es-CO')}
          hint="Línea Engorde"
          tone="gold"
          icon={Bird}
        />
        <StatCard
          label="Gallinas ponedoras vivas"
          value={avesPonedoras.toLocaleString('es-CO')}
          hint={`Postura hoy: ${posturaHoyPct}%`}
          tone="blue"
          icon={Bird}
        />
        <StatCard
          label="Huevos Recolectados"
          value={`${huevosHoy.toLocaleString('es-CO')} hoy`}
          hint={`Período: ${huevosPeriodo.toLocaleString('es-CO')} u. · Disp.: ${huevosDisponibles.toLocaleString('es-CO')} u. (${(huevosDisponibles / 30).toFixed(1)} cart.)`}
          tone="green"
          icon={Egg}
        />
        <StatCard
          label="Mortalidad del Período"
          value={`${decesosPeriodo.toLocaleString('es-CO')} (${mortalidadPctPeriodo}%)`}
          hint="Bajas y porcentaje"
          tone="red"
          icon={Skull}
        />
        <StatCard
          label="Alimento Disponible"
          value={`${alimentoDisponibleKg.toLocaleString('es-CO')} kg`}
          hint="Inventario de alimento"
          tone="purple"
          icon={Package}
        />
        <StatCard
          label="Alertas Pendientes"
          value={alertasSistema.length + pendientes.length}
          hint={`${alertasSistema.length} automáticas · ${pendientes.length} tareas`}
          tone={alertasSistema.length + vencidas.length > 0 ? 'red' : ''}
          icon={AlertTriangle}
        />
        <StatCard
          label="Resultado del Período (USD)"
          value={formatMoneda(finPeriodo.resultadoNeto.USD, 'USD')}
          hint={`Ing: ${formatMoneda(finPeriodo.ingresos.USD, 'USD')} · Gas: ${formatMoneda(finPeriodo.gastosTotalesReales.USD, 'USD')}`}
          tone={finPeriodo.resultadoNeto.USD >= 0 ? 'blue' : 'red'}
          icon={DollarSign}
        />
        {(finPeriodo.ingresos.Bs > 0 || finPeriodo.gastosTotalesReales.Bs > 0) && (
          <StatCard
            label="Resultado del Período (Bs)"
            value={formatMoneda(finPeriodo.resultadoNeto.Bs, 'Bs')}
            hint={`Ing: ${formatMoneda(finPeriodo.ingresos.Bs, 'Bs')} · Gas: ${formatMoneda(finPeriodo.gastosTotalesReales.Bs, 'Bs')}`}
            tone={finPeriodo.resultadoNeto.Bs >= 0 ? 'gold' : 'red'}
            icon={Layers}
          />
        )}
      </div>

      {/* Resultado separado por Línea */}
      <div className="card" style={{ padding: '14px 16px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h2>Resultado del Período por Línea (USD)</h2>
            {config.tasa_bcv > 0 && (
              <Badge tone="green">
                BCV: Bs {Number(config.tasa_bcv).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
              </Badge>
            )}
            {(config.tasa_usdt_binance || config.tasa_paralelo) > 0 && (
              <Badge tone="blue">
                USDT Binance: Bs {Number(config.tasa_usdt_binance || config.tasa_paralelo).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
              </Badge>
            )}
          </div>
          <Link to="/finanzas" className="btn btn-outline btn-sm">Ver Finanzas</Link>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', fontSize: '0.84rem' }}>
          <div className="card" style={{ padding: '10px 12px', background: 'var(--surface-secondary)' }}>
            <div className="muted">Engorde</div>
            <strong style={{ fontSize: '1.05rem', color: finPeriodo.engorde.resultado.USD >= 0 ? '#047857' : '#dc2626' }}>
              {formatMoneda(finPeriodo.engorde.resultado.USD, 'USD')}
            </strong>
            <div className="muted" style={{ fontSize: '0.74rem' }}>
              Ing: {formatMoneda(finPeriodo.engorde.ingresos.USD, 'USD')} · Gas: {formatMoneda(finPeriodo.engorde.gastos.USD, 'USD')}
            </div>
          </div>
          <div className="card" style={{ padding: '10px 12px', background: 'var(--surface-secondary)' }}>
            <div className="muted">Ponedoras</div>
            <strong style={{ fontSize: '1.05rem', color: finPeriodo.ponedoras.resultado.USD >= 0 ? '#047857' : '#dc2626' }}>
              {formatMoneda(finPeriodo.ponedoras.resultado.USD, 'USD')}
            </strong>
            <div className="muted" style={{ fontSize: '0.74rem' }}>
              Ing: {formatMoneda(finPeriodo.ponedoras.ingresos.USD, 'USD')} · Gas: {formatMoneda(finPeriodo.ponedoras.gastos.USD, 'USD')}
            </div>
          </div>
          <div className="card" style={{ padding: '10px 12px', background: 'var(--surface-secondary)' }}>
            <div className="muted">General</div>
            <strong style={{ fontSize: '1.05rem', color: (finPeriodo.general.ingresos.USD - finPeriodo.general.gastos.USD) >= 0 ? '#047857' : '#dc2626' }}>
              {formatMoneda(finPeriodo.general.ingresos.USD - finPeriodo.general.gastos.USD, 'USD')}
            </strong>
            <div className="muted" style={{ fontSize: '0.74rem' }}>
              Ing: {formatMoneda(finPeriodo.general.ingresos.USD, 'USD')} · Gas: {formatMoneda(finPeriodo.general.gastos.USD, 'USD')}
            </div>
          </div>
        </div>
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
