import { useMemo, useState, useEffect } from 'react'
import { getDb, getConfig, insert, update, remove, registrarAuditoria } from '../services/db'
import { obtenerTasasDesdeApi, getTasaActiva } from '../services/tasas'
import { useAuth } from '../context/AuthContext'
import { PageHeader, Modal, Field, Badge, EmptyState, StatCard, Toast, DateRangeFilter } from '../components/ui'
import { hoyISO, inicioMesISO, formatFecha, formatMoneda } from '../utils/format'
import { DollarSign, TrendingUp, TrendingDown, Plus, Edit2, Trash2, Layers, RefreshCw } from 'lucide-react'

const CAT_GASTOS = [
  'Compra de aves',
  'Alimento',
  'Medicamentos',
  'Vacunas',
  'Cartones',
  'Sueldos',
  'Transporte',
  'Servicios',
  'Mantenimiento',
  'Otros'
]

const CAT_INGRESOS = [
  'Venta de huevos',
  'Venta de pollos',
  'Venta de gallinaza',
  'Venta de aves',
  'Otros ingresos'
]

const METODOS_PAGO = ['Efectivo', 'Transferencia', 'Pago Móvil', 'Zelle', 'Otro']

export default function Finanzas() {
  const { user, esAdmin } = useAuth()
  const [version, setVersion] = useState(0)
  const data = useMemo(() => getDb(), [version])
  const config = getConfig()

  const [fDesde, setFDesde] = useState(inicioMesISO())
  const [fHasta, setFHasta] = useState(hoyISO())
  const [fLinea, setFLinea] = useState('')
  const [fTipo, setFTipo] = useState('')
  const [fMoneda, setFMoneda] = useState('')
  const [modal, setModal] = useState(null)
  const [errorForm, setErrorForm] = useState('')
  const [toastMsg, setToastMsg] = useState('')

  const bump = () => setVersion((v) => v + 1)

  useEffect(() => {
    if (!config.tasa_bcv) {
      obtenerTasasDesdeApi().then(() => bump()).catch(() => { })
    }
    const handleSync = () => bump()
    window.addEventListener('avicola_db_synced', handleSync)
    window.addEventListener('storage', handleSync)
    return () => {
      window.removeEventListener('avicola_db_synced', handleSync)
      window.removeEventListener('storage', handleSync)
    }
  }, [])

  const loteById = Object.fromEntries((data.lotes || []).map((l) => [l.id, l]))

  const movimientos = [...(data.finanzas || [])]
    .filter((m) => {
      if (fDesde && m.fecha < fDesde) return false
      if (fHasta && m.fecha > fHasta) return false
      if (fLinea && m.linea !== fLinea) return false
      if (fTipo && m.tipo !== fTipo) return false
      if (fMoneda && (m.moneda || 'USD') !== fMoneda) return false
      return true
    })
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.created_at || '').localeCompare(a.created_at || ''))

  // Totales por moneda (separados USD y Bs)
  const calcularTotales = (moneda) => {
    const items = movimientos.filter((m) => (m.moneda || 'USD') === moneda)
    const ingresos = items.filter((m) => m.tipo === 'ingreso').reduce((s, m) => s + (Number(m.monto) || 0), 0)
    const gastos = items.filter((m) => m.tipo === 'gasto').reduce((s, m) => s + (Number(m.monto) || 0), 0)
    const comprasInv = items
      .filter((m) => m.tipo === 'gasto' && m.es_compra_inventario)
      .reduce((s, m) => s + (Number(m.monto) || 0), 0)

    const porLinea = { Engorde: { ing: 0, gas: 0 }, Ponedoras: { ing: 0, gas: 0 }, General: { ing: 0, gas: 0 } }
    for (const m of items) {
      const lin = porLinea[m.linea] ? m.linea : 'General'
      if (m.tipo === 'ingreso') porLinea[lin].ing += Number(m.monto) || 0
      else porLinea[lin].gas += Number(m.monto) || 0
    }

    const pctEng = Number(config.dist_general_engorde_pct ?? 50) / 100
    const pctPon = Number(config.dist_general_ponedoras_pct ?? 50) / 100
    const genNeto = porLinea.General.gas - porLinea.General.ing
    const resEngordeConDist = (porLinea.Engorde.ing - porLinea.Engorde.gas) - (genNeto * pctEng)
    const resPonedorasConDist = (porLinea.Ponedoras.ing - porLinea.Ponedoras.gas) - (genNeto * pctPon)

    return {
      ingresos,
      gastos,
      comprasInv,
      resultado: ingresos - gastos,
      porLinea,
      resEngordeConDist,
      resPonedorasConDist
    }
  }

  const totUSD = calcularTotales('USD')
  const totBs = calcularTotales('Bs')
  const tasaActiva = getTasaActiva(config)
  const equivBsEnUSD = tasaActiva.valor > 0 ? totBs.resultado / tasaActiva.valor : 0
  const consolidadoUSD = totUSD.resultado + equivBsEnUSD

  const [convModal, setConvModal] = useState({
    fuenteTasa: 'bcv',
    tasa: '',
    montoUSD: '',
    montoBs: '',
    moneda: 'USD',
    categoria: '',
    invInsumoId: ''
  })

  const totalAptosHuevos = (data.produccion || []).reduce((s, p) => s + (Number(p.aptos) || 0), 0)
  const totalSalidasHuevos = (data.movimientos_huevos || []).reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
  const huevosDisponibles = Math.max(0, totalAptosHuevos - totalSalidasHuevos)

  function obtenerValorTasaPorFuente(fuente) {
    if (fuente === 'usdt') return Number(config.tasa_usdt_binance || config.tasa_paralelo) || 0
    if (fuente === 'bcv') return Number(config.tasa_bcv) || 0
    return Number(config.tasa_manual) || tasaActiva.valor || 0
  }

  function abrirModalFin(init) {
    setErrorForm('')
    const fuenteInit = config.tasa_fuente_activa === 'usdt' ? 'usdt' : 'bcv'
    const tasaInit = Number(init.tasa_cambio) || obtenerValorTasaPorFuente(fuenteInit) || tasaActiva.valor || 0
    const monInit = init.moneda || config.moneda_principal || 'USD'
    const montoInit = Number(init.monto) || 0
    let usdInit = ''
    let bsInit = ''
    if (montoInit > 0) {
      if (monInit === 'Bs') {
        bsInit = String(montoInit)
        usdInit = tasaInit > 0 ? (montoInit / tasaInit).toFixed(2) : ''
      } else {
        usdInit = String(montoInit)
        bsInit = tasaInit > 0 ? (montoInit * tasaInit).toFixed(2) : ''
      }
    }
    setConvModal({
      fuenteTasa: init.fuente_tasa || fuenteInit,
      tasa: tasaInit > 0 ? String(tasaInit) : '',
      montoUSD: usdInit,
      montoBs: bsInit,
      moneda: monInit,
      categoria: init.categoria || '',
      invInsumoId: init.categoria === 'Venta de huevos' ? '__huevos__' : ''
    })
    setModal(init)
  }

  function actualizarConv(campo, valor) {
    setConvModal((prev) => {
      const next = { ...prev, [campo]: valor }
      if (campo === 'fuenteTasa') {
        const nuevaTasa = obtenerValorTasaPorFuente(valor)
        if (nuevaTasa > 0) next.tasa = String(nuevaTasa)
      }
      const tasaNum = Number(next.tasa) || 0
      if (campo === 'montoUSD') {
        const usd = Number(valor)
        next.montoBs = !Number.isNaN(usd) && valor !== '' && tasaNum > 0 ? (usd * tasaNum).toFixed(2) : ''
      } else if (campo === 'montoBs') {
        const bs = Number(valor)
        next.montoUSD = !Number.isNaN(bs) && valor !== '' && tasaNum > 0 ? (bs / tasaNum).toFixed(2) : ''
      } else if ((campo === 'tasa' || campo === 'fuenteTasa') && tasaNum > 0) {
        if (next.moneda === 'Bs' && next.montoBs !== '') {
          next.montoUSD = ((Number(next.montoBs) || 0) / tasaNum).toFixed(2)
        } else if (next.montoUSD !== '') {
          next.montoBs = ((Number(next.montoUSD) || 0) * tasaNum).toFixed(2)
        }
      }
      return next
    })
  }

  function guardar(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    const moneda = convModal.moneda || 'USD'
    const monto = moneda === 'Bs' ? Number(convModal.montoBs) : Number(convModal.montoUSD)
    if (!monto || monto <= 0) return setErrorForm(`Ingresa un monto mayor a 0 en ${moneda}.`)
    if (!f.descripcion.trim()) return setErrorForm('La descripción es obligatoria.')
    if (f.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    const datos = {
      fecha: f.fecha,
      tipo: f.tipo,
      categoria: f.categoria,
      descripcion: f.descripcion.trim(),
      monto,
      moneda,
      tasa_cambio: Number(convModal.tasa) || 0,
      fuente_tasa: convModal.fuenteTasa || 'bcv',
      monto_equivalente_usd: Number(convModal.montoUSD) || 0,
      monto_equivalente_bs: Number(convModal.montoBs) || 0,
      linea: f.linea,
      lote_id: f.lote_id || '',
      metodo_pago: f.metodo_pago || '',
      comprobante: f.comprobante?.trim() || ''
    }

    if (modal?.id) {
      registrarAuditoria({
        entidad: 'finanzas',
        entidad_id: modal.id,
        accion: 'correccion',
        detalle: `Corrección en movimiento financiero (${datos.tipo}: ${datos.descripcion})`,
        anterior: { monto: modal.monto, moneda: modal.moneda, linea: modal.linea, categoria: modal.categoria },
        nuevo: { monto: datos.monto, moneda: datos.moneda, linea: datos.linea, categoria: datos.categoria },
        usuario_id: user?.id
      })
      update('finanzas', modal.id, datos)
      setToastMsg('✓ Movimiento actualizado (guardado en historial)')
    } else {
      let extraVinculo = {}

      // Afectar inventario de huevos si es Venta de huevos o se eligió Huevos en inventario
      if (datos.tipo === 'ingreso' && (convModal.invInsumoId === '__huevos__' || datos.categoria === 'Venta de huevos') && Number(f.inv_huevos_cant) > 0) {
        const factor = f.inv_huevos_pres === 'carton' ? 30 : f.inv_huevos_pres === 'medio_carton' ? 15 : 1
        const cantHuevos = Math.round(Number(f.inv_huevos_cant) * factor)
        if (cantHuevos > 0) {
          const movH = insert('movimientos_huevos', {
            fecha: f.fecha,
            tipo: 'venta',
            lote_id: f.lote_id || '',
            cantidad: cantHuevos,
            presentacion: f.inv_huevos_pres || 'carton',
            monto,
            moneda,
            observaciones: datos.descripcion,
            usuario_id: user?.id || 'u_admin'
          })
          extraVinculo.movimiento_huevo_id = movH.id
        }
      }

      // Afectar inventario de insumos o pollo beneficiado si se seleccionó producto y cantidad
      if (f.inv_insumo_id && f.inv_insumo_id !== '__huevos__' && Number(f.inv_cant) > 0) {
        const prod = (data.insumos || []).find((i) => i.id === f.inv_insumo_id)
        if (prod) {
          let cantInv = Number(f.inv_cant) || 0
          if (f.inv_usar_sacos === 'on' && Number(prod.presentacion_kg) > 0) {
            cantInv = cantInv * Number(prod.presentacion_kg)
          }
          const actual = Number(prod.existencia_actual) || 0
          const esEntrada = datos.tipo === 'gasto'
          const nuevaExist = Number((esEntrada ? actual + cantInv : actual - cantInv).toFixed(3))
          const tipoMovInv = esEntrada ? 'compra' : 'venta_inventario'

          const movI = insert('movimientos_insumos', {
            insumo_id: prod.id,
            tipo: tipoMovInv,
            fecha: f.fecha,
            cantidad: cantInv,
            cantidad_kg: prod.categoria === 'alimento' || prod.categoria === 'pollo_beneficiado' ? cantInv : 0,
            costo_unitario: cantInv > 0 ? Number((monto / cantInv).toFixed(4)) : 0,
            costo_total: monto,
            moneda,
            lote_id: f.lote_id || prod.lote_id || '',
            motivo: datos.descripcion,
            observaciones: 'Vinculado desde Ingresos y Gastos',
            usuario_id: user?.id || 'u_admin'
          })

          update('insumos', prod.id, {
            existencia_actual: nuevaExist,
            ...(prod.categoria === 'pollo_beneficiado' && !esEntrada ? { estado_preventa: nuevaExist <= 0 ? 'vendido' : 'preventa' } : {})
          })

          extraVinculo.movimiento_insumo_id = movI.id
          if (esEntrada) extraVinculo.es_compra_inventario = true
        }
      }

      insert('finanzas', { ...datos, ...extraVinculo, usuario_id: user?.id || 'u_admin' })
      setToastMsg(
        extraVinculo.movimiento_insumo_id || extraVinculo.movimiento_huevo_id
          ? '✓ Movimiento registrado y reflejado en Inventario'
          : '✓ Movimiento registrado'
      )
    }
    setModal(null)
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function eliminar(m) {
    if (!confirm(`¿Eliminar "${m.descripcion}"?`)) return
    if (m.movimiento_insumo_id) {
      const movI = (data.movimientos_insumos || []).find((x) => x.id === m.movimiento_insumo_id)
      if (movI) {
        const prod = (data.insumos || []).find((i) => i.id === movI.insumo_id)
        if (prod) {
          const signo = movI.tipo === 'compra' ? 1 : -1
          update('insumos', prod.id, {
            existencia_actual: Number(((Number(prod.existencia_actual) || 0) - (Number(movI.cantidad) || 0) * signo).toFixed(3))
          })
        }
        remove('movimientos_insumos', movI.id)
      }
    }
    if (m.movimiento_huevo_id) {
      remove('movimientos_huevos', m.movimiento_huevo_id)
    }
    registrarAuditoria({
      entidad: 'finanzas',
      entidad_id: m.id,
      accion: 'eliminacion',
      detalle: `Eliminación de ${m.tipo}: ${m.descripcion} (${formatMoneda(m.monto, m.moneda)})`,
      anterior: m,
      nuevo: null,
      usuario_id: user?.id
    })
    remove('finanzas', m.id)
    setToastMsg('Movimiento eliminado')
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

  return (
    <>
      <Toast message={toastMsg} onClose={() => setToastMsg('')} />
      <PageHeader
        title="Ingresos y Gastos"
        subtitle="Control financiero por línea (Engorde, Ponedoras y General) en USD y Bolívares"
        tag="Finanzas de Granja"
        bgImage="./images/header_ventas.jpg"
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              className="btn btn-outline btn-sm"
              style={{ borderColor: 'rgba(255,255,255,0.4)', color: '#fff', background: 'rgba(239,68,68,0.28)' }}
              onClick={() => abrirModalFin({ tipo: 'gasto', linea: 'General', moneda: config.moneda_principal || 'USD' })}
            >
              <Plus size={15} /> + Gasto
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => abrirModalFin({ tipo: 'ingreso', linea: 'Ponedoras', moneda: config.moneda_principal || 'USD' })}
            >
              <Plus size={15} /> + Ingreso
            </button>
          </div>
        }
      />

      {/* Barra de Tasas API (BCV y USDT Binance) */}
      <div className="card" style={{ padding: '10px 14px', marginBottom: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '0.82rem' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <span>
            <strong>BCV:</strong>{' '}
            {config.tasa_bcv ? `Bs ${Number(config.tasa_bcv).toLocaleString('es-VE', { minimumFractionDigits: 2 })}` : 'Sin consultar'}
          </span>
          <span>
            <strong>USDT Binance:</strong>{' '}
            {(config.tasa_usdt_binance || config.tasa_paralelo)
              ? `Bs ${Number(config.tasa_usdt_binance || config.tasa_paralelo).toLocaleString('es-VE', { minimumFractionDigits: 2 })}`
              : 'Sin consultar'}
          </span>
          <span className="muted">
            (Activa: {tasaActiva.fuente})
          </span>
          {(totBs.ingresos > 0 || totBs.gastos > 0) && tasaActiva.valor > 0 && (
            <span className="muted">
              · Consolidado ref. en USD: <strong style={{ color: consolidadoUSD >= 0 ? '#047857' : '#dc2626' }}>{formatMoneda(consolidadoUSD, 'USD')}</strong>
            </span>
          )}
        </div>
        <button
          className="btn btn-outline btn-sm"
          onClick={() => obtenerTasasDesdeApi().then(() => { setToastMsg('✓ Tasa actualizada desde API'); bump(); setTimeout(() => setToastMsg(''), 2500) }).catch(() => { })}
        >
          <RefreshCw size={13} /> Actualizar Tasa
        </button>
      </div>

      {/* KPIs USD */}
      <div className="stat-grid">
        <StatCard label="Ingresos (USD)" value={formatMoneda(totUSD.ingresos, 'USD')} hint="Período seleccionado" tone="green" icon={TrendingUp} />
        <StatCard
          label="Gastos (USD)"
          value={formatMoneda(totUSD.gastos, 'USD')}
          hint={totUSD.comprasInv > 0 ? `Incl. ${formatMoneda(totUSD.comprasInv, 'USD')} compras inv.` : 'Período seleccionado'}
          tone="red"
          icon={TrendingDown}
        />
        <StatCard
          label="Resultado Neto (USD)"
          value={formatMoneda(totUSD.resultado, 'USD')}
          hint={`Eng: ${formatMoneda(totUSD.porLinea.Engorde.ing - totUSD.porLinea.Engorde.gas, 'USD')} · Pon: ${formatMoneda(totUSD.porLinea.Ponedoras.ing - totUSD.porLinea.Ponedoras.gas, 'USD')}`}
          tone={totUSD.resultado >= 0 ? 'blue' : 'red'}
          icon={DollarSign}
        />
        {(totBs.ingresos > 0 || totBs.gastos > 0) && (
          <StatCard
            label="Resultado Neto (Bs)"
            value={formatMoneda(totBs.resultado, 'Bs')}
            hint={`Ing: ${formatMoneda(totBs.ingresos, 'Bs')} · Gas: ${formatMoneda(totBs.gastos, 'Bs')}`}
            tone={totBs.resultado >= 0 ? 'gold' : 'red'}
            icon={Layers}
          />
        )}
      </div>

      {/* Distribución de Gastos Generales (si existen) */}
      {(totUSD.porLinea.General.gas > 0 || totBs.porLinea.General.gas > 0) && (
        <div className="card" style={{ padding: '12px 16px', marginBottom: '14px', fontSize: '0.82rem' }}>
          <strong>Resultado con distribución de Gastos Generales ({config.dist_general_engorde_pct}% Engorde / {config.dist_general_ponedoras_pct}% Ponedoras):</strong>
          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '4px' }}>
            <span>Engorde neto (USD): <strong>{formatMoneda(totUSD.resEngordeConDist, 'USD')}</strong></span>
            <span>Ponedoras neto (USD): <strong>{formatMoneda(totUSD.resPonedorasConDist, 'USD')}</strong></span>
          </div>
        </div>
      )}

      <DateRangeFilter
        fechaDesde={fDesde}
        setFechaDesde={setFDesde}
        fechaHasta={fHasta}
        setFechaHasta={setFHasta}
        totalMatches={movimientos.length}
        label="Filtros Financieros"
        onReset={() => { setFDesde(''); setFHasta(''); setFLinea(''); setFTipo(''); setFMoneda('') }}
      >
        <select value={fLinea} onChange={(e) => setFLinea(e.target.value)} style={{ width: 'auto', padding: '7px 10px' }}>
          <option value="">Todas las líneas</option>
          <option value="Engorde">Engorde</option>
          <option value="Ponedoras">Ponedoras</option>
          <option value="General">General</option>
        </select>
        <select value={fTipo} onChange={(e) => setFTipo(e.target.value)} style={{ width: 'auto', padding: '7px 10px' }}>
          <option value="">Ingresos y Gastos</option>
          <option value="ingreso">Solo Ingresos</option>
          <option value="gasto">Solo Gastos</option>
        </select>
        <select value={fMoneda} onChange={(e) => setFMoneda(e.target.value)} style={{ width: 'auto', padding: '7px 10px' }}>
          <option value="">Todas las monedas</option>
          <option value="USD">USD ($)</option>
          <option value="Bs">Bolívares (Bs)</option>
        </select>
      </DateRangeFilter>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {movimientos.length === 0 ? (
          <EmptyState>No hay movimientos financieros con los filtros seleccionados.</EmptyState>
        ) : (
          movimientos.map((m) => (
            <div key={m.id} className="card" style={{ padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <Badge tone={m.tipo === 'ingreso' ? 'green' : 'red'}>
                    {m.tipo === 'ingreso' ? 'Ingreso' : 'Gasto'}
                  </Badge>
                  <Badge tone={m.linea === 'Engorde' ? 'orange' : m.linea === 'Ponedoras' ? 'blue' : 'gray'}>
                    {m.linea}
                  </Badge>
                  {m.movimiento_insumo_id && <Badge tone="purple">Auto · Inventario</Badge>}
                  {m.movimiento_huevo_id && <Badge tone="purple">Auto · Huevos</Badge>}
                  {m.movimiento_id && <Badge tone="purple">Auto · Lote</Badge>}
                  <strong>{m.categoria}</strong>
                  <span className="muted" style={{ fontSize: '0.78rem' }}>{formatFecha(m.fecha)}</span>
                </div>
                <div style={{ fontSize: '0.84rem', marginTop: '3px' }}>{m.descripcion}</div>
                <div className="muted" style={{ fontSize: '0.76rem' }}>
                  {m.lote_id && loteById[m.lote_id] ? `Lote: ${loteById[m.lote_id].codigo} · ` : ''}
                  {m.metodo_pago ? `${m.metodo_pago} · ` : ''}
                  {m.comprobante ? `Ref: ${m.comprobante}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ textAlign: 'right' }}>
                  <strong style={{ fontSize: '1.05rem', color: m.tipo === 'ingreso' ? '#047857' : '#dc2626' }}>
                    {m.tipo === 'ingreso' ? '+' : '-'}{formatMoneda(m.monto, m.moneda || 'USD')}
                  </strong>
                  {(m.tasa_cambio > 0 || tasaActiva.valor > 0) && (
                    <div className="muted" style={{ fontSize: '0.73rem' }}>
                      ≈ {m.moneda === 'Bs'
                        ? formatMoneda(m.monto_equivalente_usd || (m.monto / (m.tasa_cambio || tasaActiva.valor)), 'USD')
                        : formatMoneda(m.monto_equivalente_bs || (m.monto * (m.tasa_cambio || tasaActiva.valor)), 'Bs')}
                    </div>
                  )}
                </div>
                {esAdmin && (
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button className="btn btn-outline btn-sm" onClick={() => abrirModalFin(m)}>
                      <Edit2 size={12} />
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => eliminar(m)}>
                      <Trash2 size={12} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {modal && (
        <Modal title={modal.id ? 'Editar Movimiento Financiero' : 'Nuevo Registro Financiero'} onClose={() => setModal(null)}>
          <form onSubmit={guardar}>
            {!modal.id && (
              <div className="alert alert-info" style={{ fontSize: '0.78rem', marginBottom: '10px', padding: '8px 10px', background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.25)', borderRadius: '8px' }}>
                Las compras de alimento/insumos y ventas de pollo beneficiado o huevos se registran desde <strong>Inventario</strong> o <strong>Producción de huevos</strong> (y se reflejan aquí automáticamente). Usa este formulario para sueldos, servicios, transporte u otros movimientos sin inventario.
              </div>
            )}
            <div className="form-row">
              <Field label="Tipo">
                <select
                  name="tipo"
                  value={modal.tipo || 'gasto'}
                  onChange={(e) => setModal({ ...modal, tipo: e.target.value })}
                >
                  <option value="ingreso">Ingreso</option>
                  <option value="gasto">Gasto</option>
                </select>
              </Field>
              <Field label="Fecha">
                <input type="date" name="fecha" defaultValue={modal.fecha || hoyISO()} max={hoyISO()} required />
              </Field>
            </div>

            <div className="form-row">
              <Field label="Línea">
                <select name="linea" defaultValue={modal.linea || 'General'} required>
                  <option value="Engorde">Engorde</option>
                  <option value="Ponedoras">Ponedoras</option>
                  <option value="General">General (Toda la granja)</option>
                </select>
              </Field>
              <Field label="Lote relacionado (opcional)">
                <select name="lote_id" defaultValue={modal.lote_id || ''}>
                  <option value="">Ninguno / General</option>
                  {(data.lotes || []).map((l) => (
                    <option key={l.id} value={l.id}>{l.codigo} ({l.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras'})</option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="form-row">
              <Field label="Categoría">
                <select
                  name="categoria"
                  value={convModal.categoria}
                  onChange={(e) => {
                    const cat = e.target.value
                    setConvModal((prev) => ({
                      ...prev,
                      categoria: cat,
                      invInsumoId: cat === 'Venta de huevos' ? '__huevos__' : (prev.invInsumoId === '__huevos__' ? '' : prev.invInsumoId)
                    }))
                  }}
                  required
                >
                  <option value="">Selecciona categoría…</option>
                  {(modal.tipo === 'ingreso' ? CAT_INGRESOS : CAT_GASTOS).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Moneda de registro">
                <select value={convModal.moneda} onChange={(e) => actualizarConv('moneda', e.target.value)}>
                  <option value="USD">Dólares (USD $)</option>
                  <option value="Bs">Bolívares (Bs)</option>
                </select>
              </Field>
            </div>

            <div className="card" style={{ padding: '10px 12px', marginBottom: '10px', background: 'var(--surface-secondary)' }}>
              <strong style={{ fontSize: '0.82rem', display: 'block', marginBottom: '6px' }}>
                Conversión y Tasas ($ ↔ Bs)
              </strong>
              <div className="form-row">
                <Field label="Tasa de referencia (API)">
                  <select value={convModal.fuenteTasa} onChange={(e) => actualizarConv('fuenteTasa', e.target.value)}>
                    <option value="bcv">BCV Oficial ({config.tasa_bcv ? `Bs ${Number(config.tasa_bcv).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Sin tasa'})</option>
                    <option value="usdt">USDT Binance ({(config.tasa_usdt_binance || config.tasa_paralelo) ? `Bs ${Number(config.tasa_usdt_binance || config.tasa_paralelo).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Sin tasa'})</option>
                  </select>
                </Field>
                <Field label="Valor de la tasa (Bs/USD)" hint="Solo lectura (desde API)">
                  <input
                    type="text"
                    disabled
                    value={convModal.tasa ? `Bs ${Number(convModal.tasa).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` : 'Sin tasa'}
                    style={{ background: 'var(--surface-tertiary)', color: 'var(--text-secondary)' }}
                  />
                </Field>
              </div>
              <div className="form-row">
                <Field label="Monto en USD ($)" hint={convModal.moneda === 'USD' ? 'Se guardará en USD' : 'Equivalente en USD'}>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={convModal.montoUSD}
                    onChange={(e) => actualizarConv('montoUSD', e.target.value)}
                    placeholder="0.00"
                    required={convModal.moneda === 'USD'}
                  />
                </Field>
                <Field label="Monto en Bolívares (Bs)" hint={convModal.moneda === 'Bs' ? 'Se guardará en Bs' : 'Equivalente en Bs'}>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={convModal.montoBs}
                    onChange={(e) => actualizarConv('montoBs', e.target.value)}
                    placeholder="0.00"
                    required={convModal.moneda === 'Bs'}
                  />
                </Field>
              </div>
            </div>

            {!modal.id && (
              <div className="card" style={{ padding: '10px 12px', marginBottom: '10px', background: 'var(--surface-secondary)' }}>
                <strong style={{ fontSize: '0.82rem', display: 'block', marginBottom: '6px' }}>
                  Vincular con Inventario (opcional)
                </strong>
                <Field label={modal.tipo === 'ingreso' ? 'Producto / Huevos que salen de inventario' : 'Producto que entra a inventario'}>
                  <select
                    name="inv_insumo_id"
                    value={convModal.invInsumoId}
                    onChange={(e) => setConvModal((prev) => ({ ...prev, invInsumoId: e.target.value }))}
                  >
                    <option value="">No afectar inventario…</option>
                    {modal.tipo === 'ingreso' && (
                      <option value="__huevos__">
                        Huevos (Disponibles: {huevosDisponibles.toLocaleString('es-CO')} u. · {(huevosDisponibles / 30).toFixed(1)} cart.)
                      </option>
                    )}
                    {(data.insumos || []).map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.nombre} (Disp: {i.existencia_actual} {i.unidad}{i.presentacion_kg ? ` · ${i.presentacion_kg}kg/saco` : ''})
                      </option>
                    ))}
                  </select>
                </Field>

                {modal.tipo === 'ingreso' && (convModal.invInsumoId === '__huevos__' || convModal.categoria === 'Venta de huevos') ? (
                  <div className="form-row">
                    <Field label="Presentación de huevos">
                      <select name="inv_huevos_pres" defaultValue="carton">
                        <option value="carton">Cartón (30 huevos)</option>
                        <option value="medio_carton">Medio cartón (15 huevos)</option>
                        <option value="unidades">Unidades sueltas</option>
                      </select>
                    </Field>
                    <Field label="Cantidad a descontar" hint="Opcional (ej.: 2 cartones)">
                      <input type="number" step="0.5" min="0" name="inv_huevos_cant" placeholder="0" />
                    </Field>
                  </div>
                ) : convModal.invInsumoId ? (
                  <>
                    <Field label="Cantidad (kg / u. / sacos)">
                      <input type="number" step="0.01" min="0" name="inv_cant" placeholder="0" />
                    </Field>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem' }}>
                      <input type="checkbox" name="inv_usar_sacos" />
                      La cantidad está en sacos (multiplica por kg del saco)
                    </label>
                  </>
                ) : null}
              </div>
            )}

            <Field label="Descripción">
              <input name="descripcion" defaultValue={modal.descripcion || ''} placeholder="Detalle del ingreso o gasto" required />
            </Field>

            <div className="form-row">
              <Field label="Método de pago (opcional)">
                <select name="metodo_pago" defaultValue={modal.metodo_pago || ''}>
                  <option value="">Opcional…</option>
                  {METODOS_PAGO.map((mp) => <option key={mp} value={mp}>{mp}</option>)}
                </select>
              </Field>
              <Field label="Comprobante / Nota (opcional)">
                <input name="comprobante" defaultValue={modal.comprobante || ''} placeholder="N° factura o referencia" />
              </Field>
            </div>

            {errorForm && <div className="alert alert-error">{errorForm}</div>}
            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => setModal(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Guardar</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
