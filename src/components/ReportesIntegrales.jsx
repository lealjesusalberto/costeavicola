import { useMemo, useState } from 'react'
import { getConfig } from '../services/db'
import { DateRangeFilter, StatCard, Badge, EmptyState } from './ui'
import { hoyISO, inicioMesISO, formatFecha, formatMoneda, calcularEdadLote } from '../utils/format'
import { calcularEstadisticasLote, resumenFinancieroLote } from '../utils/avicola'
import { DollarSign, Bird, Egg, Package, Layers } from 'lucide-react'

export function calcularResumenIntegral(data, desde, hasta) {
  const config = getConfig()
  const lotes = data.lotes || []
  const movimientos = data.movimientos || []
  const finanzas = (data.finanzas || []).filter((f) => {
    if (desde && f.fecha < desde) return false
    if (hasta && f.fecha > hasta) return false
    return true
  })
  const consumos = (data.movimientos_insumos || []).filter((m) => {
    if (m.tipo !== 'consumo') return false
    if (desde && m.fecha < desde) return false
    if (hasta && m.fecha > hasta) return false
    return true
  })
  const produccion = (data.produccion || []).filter((p) => {
    if (desde && p.fecha < desde) return false
    if (hasta && p.fecha > hasta) return false
    return true
  })

  const emptyMoneda = () => ({ USD: 0, Bs: 0 })
  const res = {
    ingresos: emptyMoneda(),
    gastosOperativos: emptyMoneda(),
    comprasInventario: emptyMoneda(),
    costoAlimentoConsumido: emptyMoneda(),
    engorde: { ingresos: emptyMoneda(), gastos: emptyMoneda(), avesVivas: 0, bajas: 0, inicial: 0 },
    ponedoras: { ingresos: emptyMoneda(), gastos: emptyMoneda(), huevos: 0, avesVivas: 0, bajas: 0 },
    general: { ingresos: emptyMoneda(), gastos: emptyMoneda() }
  }

  // Aves por línea
  for (const l of lotes) {
    const st = calcularEstadisticasLote(l, movimientos)
    if (l.tipo_ave === 'engorde') {
      if (l.estado === 'activo') res.engorde.avesVivas += st.vivas
      res.engorde.bajas += st.bajas
      res.engorde.inicial += st.inicial
    } else {
      if (l.estado === 'activo') res.ponedoras.avesVivas += st.vivas
      res.ponedoras.bajas += st.bajas
    }
  }

  res.ponedoras.huevos = produccion.reduce((s, p) => s + (Number(p.total_huevos) || 0), 0)

  // Finanzas registradas
  for (const f of finanzas) {
    const mon = f.moneda === 'Bs' ? 'Bs' : 'USD'
    const monto = Number(f.monto) || 0
    if (f.tipo === 'ingreso') {
      res.ingresos[mon] += monto
      if (f.linea === 'Engorde') res.engorde.ingresos[mon] += monto
      else if (f.linea === 'Ponedoras') res.ponedoras.ingresos[mon] += monto
      else res.general.ingresos[mon] += monto
    } else {
      if (f.es_compra_inventario) {
        res.comprasInventario[mon] += monto
      } else {
        res.gastosOperativos[mon] += monto
      }
      if (f.linea === 'Engorde') res.engorde.gastos[mon] += monto
      else if (f.linea === 'Ponedoras') res.ponedoras.gastos[mon] += monto
      else if (!f.es_compra_inventario) res.general.gastos[mon] += monto
    }
  }

  // Costo de alimento realmente consumido por lote en el período
  const loteById = Object.fromEntries(lotes.map((l) => [l.id, l]))
  for (const c of consumos) {
    const mon = c.moneda === 'Bs' ? 'Bs' : 'USD'
    const costo = Number(c.costo_total) || 0
    res.costoAlimentoConsumido[mon] += costo
    const lote = loteById[c.lote_id]
    if (lote?.tipo_ave === 'engorde') res.engorde.gastos[mon] += costo
    else if (lote?.tipo_ave === 'ponedora') res.ponedoras.gastos[mon] += costo
  }

  const pctEng = Number(config.dist_general_engorde_pct ?? 50) / 100
  const pctPon = Number(config.dist_general_ponedoras_pct ?? 50) / 100
  const genNetoUSD = res.general.gastos.USD - res.general.ingresos.USD
  const genNetoBs = res.general.gastos.Bs - res.general.ingresos.Bs

  res.gastosTotalesReales = {
    USD: res.gastosOperativos.USD + res.costoAlimentoConsumido.USD,
    Bs: res.gastosOperativos.Bs + res.costoAlimentoConsumido.Bs
  }
  res.resultadoNeto = {
    USD: res.ingresos.USD - res.gastosTotalesReales.USD,
    Bs: res.ingresos.Bs - res.gastosTotalesReales.Bs
  }
  res.engorde.resultado = {
    USD: res.engorde.ingresos.USD - res.engorde.gastos.USD,
    Bs: res.engorde.ingresos.Bs - res.engorde.gastos.Bs
  }
  res.ponedoras.resultado = {
    USD: res.ponedoras.ingresos.USD - res.ponedoras.gastos.USD,
    Bs: res.ponedoras.ingresos.Bs - res.ponedoras.gastos.Bs
  }
  res.engorde.resultadoConGeneral = {
    USD: res.engorde.resultado.USD - genNetoUSD * pctEng,
    Bs: res.engorde.resultado.Bs - genNetoBs * pctEng
  }
  res.ponedoras.resultadoConGeneral = {
    USD: res.ponedoras.resultado.USD - genNetoUSD * pctPon,
    Bs: res.ponedoras.resultado.Bs - genNetoBs * pctPon
  }

  res.config = config
  return res
}

export default function ReportesIntegrales({ modo, data, desde, setDesde, hasta, setHasta, loteId: loteIdProp, setLoteId: setLoteIdProp, filtrarLotePorFecha = false, setFiltrarLotePorFecha }) {
  const [loteIdLocal, setLoteIdLocal] = useState('')
  const loteId = loteIdProp !== undefined ? loteIdProp : loteIdLocal
  const setLoteId = setLoteIdProp || setLoteIdLocal
  const galponById = Object.fromEntries((data.galpones || []).map((g) => [g.id, g]))
  const resumen = useMemo(() => calcularResumenIntegral(data, desde, hasta), [data, desde, hasta])

  const kgAlimentoStock = (data.insumos || [])
    .filter((i) => i.categoria === 'alimento')
    .reduce((s, i) => s + (Number(i.existencia_actual) || 0), 0)

  // Datos por lote (excluyendo papelera; si no hay filtro de lote, muestra TODOS)
  const lotesActivosYHistoricos = (data.lotes || []).filter((l) => !l.eliminado)
  const lotesAMostrar = loteId
    ? lotesActivosYHistoricos.filter((l) => l.id === loteId)
    : lotesActivosYHistoricos
  const finanzasLoteSource = (modo === 'por_lote' && !filtrarLotePorFecha)
    ? (data.finanzas || [])
    : (data.finanzas || []).filter((f) => (!desde || f.fecha >= desde) && (!hasta || f.fecha <= hasta))
  const insumosLoteSource = (modo === 'por_lote' && !filtrarLotePorFecha)
    ? (data.movimientos_insumos || [])
    : (data.movimientos_insumos || []).filter((m) => (!desde || m.fecha >= desde) && (!hasta || m.fecha <= hasta))

  return (
    <>
      <DateRangeFilter
        fechaDesde={desde}
        setFechaDesde={setDesde}
        fechaHasta={hasta}
        setFechaHasta={setHasta}
        label={modo === 'por_lote' && !filtrarLotePorFecha ? 'Historial Completo del Lote (o activa el filtro por fechas)' : 'Período del Reporte (Movimientos Reales Registrados)'}
      >
        {modo === 'por_lote' && (
          <>
            <select value={loteId} onChange={(e) => setLoteId(e.target.value)} style={{ width: 'auto', padding: '7px 10px' }}>
              <option value="">Todos los lotes ({lotesActivosYHistoricos.length})</option>
              {lotesActivosYHistoricos.map((l) => (
                <option key={l.id} value={l.id}>{l.codigo} ({l.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras'})</option>
              ))}
            </select>
            {setFiltrarLotePorFecha && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                <input
                  type="checkbox"
                  checked={filtrarLotePorFecha}
                  onChange={(e) => setFiltrarLotePorFecha(e.target.checked)}
                />
                Solo en rango de fechas
              </label>
            )}
          </>
        )}
      </DateRangeFilter>

      {modo === 'general' && (
        <>
          <div className="stat-grid">
            <StatCard label="Ingresos Reales (USD)" value={formatMoneda(resumen.ingresos.USD, 'USD')} hint={resumen.ingresos.Bs > 0 ? formatMoneda(resumen.ingresos.Bs, 'Bs') : 'Período'} tone="green" icon={DollarSign} />
            <StatCard label="Gastos Reales (USD)" value={formatMoneda(resumen.gastosTotalesReales.USD, 'USD')} hint={`Alimento consumido: ${formatMoneda(resumen.costoAlimentoConsumido.USD, 'USD')}`} tone="red" icon={DollarSign} />
            <StatCard label="Resultado Neto (USD)" value={formatMoneda(resumen.resultadoNeto.USD, 'USD')} hint="Ingresos − Gastos" tone={resumen.resultadoNeto.USD >= 0 ? 'blue' : 'red'} icon={Layers} />
            <StatCard label="Compras Inventario" value={formatMoneda(resumen.comprasInventario.USD, 'USD')} hint="Desembolso en almacén (no duplicado)" tone="gold" icon={Package} />
          </div>

          <div className="grid-2">
            <div className="card" style={{ padding: '16px' }}>
              <h2 style={{ marginBottom: '10px' }}>Existencias Actuales</h2>
              <div style={{ fontSize: '0.86rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div>Total aves vivas: <strong>{(resumen.engorde.avesVivas + resumen.ponedoras.avesVivas).toLocaleString('es-CO')}</strong></div>
                <div>Pollos de engorde vivos: <strong>{resumen.engorde.avesVivas.toLocaleString('es-CO')}</strong></div>
                <div>Gallinas ponedoras vivas: <strong>{resumen.ponedoras.avesVivas.toLocaleString('es-CO')}</strong></div>
                <div>Alimento disponible en inventario: <strong>{kgAlimentoStock.toLocaleString('es-CO')} kg</strong></div>
              </div>
            </div>

            <div className="card" style={{ padding: '16px' }}>
              <h2 style={{ marginBottom: '10px' }}>Resultados por Línea y Distribución General</h2>
              <div style={{ fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div>Engorde directo: <strong>{formatMoneda(resumen.engorde.resultado.USD, 'USD')}</strong> (con General: <strong>{formatMoneda(resumen.engorde.resultadoConGeneral.USD, 'USD')}</strong>)</div>
                <div>Ponedoras directo: <strong>{formatMoneda(resumen.ponedoras.resultado.USD, 'USD')}</strong> (con General: <strong>{formatMoneda(resumen.ponedoras.resultadoConGeneral.USD, 'USD')}</strong>)</div>
                <div>Gastos Generales: <strong>{formatMoneda(resumen.general.gastos.USD, 'USD')}</strong> ({resumen.config.dist_general_engorde_pct}% Eng / {resumen.config.dist_general_ponedoras_pct}% Pon)</div>
              </div>
            </div>
          </div>
        </>
      )}

      {modo === 'por_linea' && (
        <div className="grid-2">
          <div className="card" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <h2>Línea Engorde</h2>
              <Badge tone="orange">Engorde</Badge>
            </div>
            <div style={{ fontSize: '0.86rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div>Pollos de engorde vivos: <strong>{resumen.engorde.avesVivas.toLocaleString('es-CO')}</strong></div>
              <div>Bajas acumuladas: <strong>{resumen.engorde.bajas.toLocaleString('es-CO')}</strong> ({resumen.engorde.inicial > 0 ? ((resumen.engorde.bajas / resumen.engorde.inicial) * 100).toFixed(1) : '0.0'}%)</div>
              <div>Ingresos (USD): <strong style={{ color: '#047857' }}>{formatMoneda(resumen.engorde.ingresos.USD, 'USD')}</strong></div>
              <div>Gastos (USD): <strong style={{ color: '#dc2626' }}>{formatMoneda(resumen.engorde.gastos.USD, 'USD')}</strong></div>
              <div>Resultado directo (USD): <strong>{formatMoneda(resumen.engorde.resultado.USD, 'USD')}</strong></div>
              {(resumen.engorde.ingresos.Bs > 0 || resumen.engorde.gastos.Bs > 0) && (
                <div>Resultado directo (Bs): <strong>{formatMoneda(resumen.engorde.resultado.Bs, 'Bs')}</strong></div>
              )}
            </div>
          </div>

          <div className="card" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <h2>Línea Ponedoras</h2>
              <Badge tone="green">Ponedoras</Badge>
            </div>
            <div style={{ fontSize: '0.86rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div>Gallinas ponedoras vivas: <strong>{resumen.ponedoras.avesVivas.toLocaleString('es-CO')}</strong></div>
              <div>Huevos producidos en período: <strong>{resumen.ponedoras.huevos.toLocaleString('es-CO')} u.</strong> ({Math.floor(resumen.ponedoras.huevos / 30)} cubetas)</div>
              <div>Ingresos (USD): <strong style={{ color: '#047857' }}>{formatMoneda(resumen.ponedoras.ingresos.USD, 'USD')}</strong></div>
              <div>Gastos (USD): <strong style={{ color: '#dc2626' }}>{formatMoneda(resumen.ponedoras.gastos.USD, 'USD')}</strong></div>
              <div>Resultado directo (USD): <strong>{formatMoneda(resumen.ponedoras.resultado.USD, 'USD')}</strong></div>
              {(resumen.ponedoras.ingresos.Bs > 0 || resumen.ponedoras.gastos.Bs > 0) && (
                <div>Resultado directo (Bs): <strong>{formatMoneda(resumen.ponedoras.resultado.Bs, 'Bs')}</strong></div>
              )}
            </div>
          </div>
        </div>
      )}

      {modo === 'por_lote' && (
        lotesAMostrar.length === 0 ? (
          <EmptyState>No hay lotes registrados para generar el reporte.</EmptyState>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {lotesAMostrar.map((loteItem) => {
              const loteStats = calcularEstadisticasLote(loteItem, data.movimientos || [])
              const loteEdad = calcularEdadLote(loteItem)
              const loteFin = resumenFinancieroLote(loteItem.id, finanzasLoteSource, insumosLoteSource)
              const lotePesajes = (data.pesajes || [])
                .filter((p) => p.lote_id === loteItem.id && (!filtrarLotePorFecha || ((!desde || p.fecha >= desde) && (!hasta || p.fecha <= hasta))))
                .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))

              return (
                <div key={loteItem.id} className="card" style={{ padding: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                    <div>
                      <h2>Lote {loteItem.codigo}</h2>
                      <span className="muted" style={{ fontSize: '0.82rem' }}>
                        {loteItem.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras'} · {galponById[loteItem.galpon_id]?.nombre} · Edad: {loteEdad.texto}
                      </span>
                    </div>
                    <Badge tone={loteItem.estado === 'activo' ? 'green' : 'gray'}>{loteItem.estado}</Badge>
                  </div>

                  <div className="grid-2">
                    <div style={{ fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                      <strong>Población</strong>
                      <div>Aves iniciales: <strong>{loteStats.inicial.toLocaleString('es-CO')}</strong></div>
                      <div>Aves vivas: <strong>{loteStats.vivas.toLocaleString('es-CO')}</strong></div>
                      <div>Bajas: <strong>{loteStats.bajas.toLocaleString('es-CO')} ({loteStats.mortalidadPct.toFixed(1)}%)</strong></div>
                      <div>Retiradas / vendidas: <strong>{loteStats.retiradas.toLocaleString('es-CO')}</strong></div>
                      {lotePesajes.length > 0 && (
                        <div>Último peso promedio: <strong>{lotePesajes[0].peso_promedio_kg} kg</strong> ({formatFecha(lotePesajes[0].fecha)})</div>
                      )}
                    </div>

                    <div style={{ fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                      <strong>{filtrarLotePorFecha ? 'Finanzas del Período (USD)' : 'Finanzas del Lote (USD)'}</strong>
                      <div>Alimento consumido: <strong>{loteFin.kgConsumidos.toFixed(1)} kg ({formatMoneda(loteFin.costoAlimento.USD, 'USD')})</strong></div>
                      <div>Otros gastos: <strong>{formatMoneda(loteFin.otrosGastos.USD, 'USD')}</strong></div>
                      <div>Ingresos: <strong style={{ color: '#047857' }}>{formatMoneda(loteFin.ingresos.USD, 'USD')}</strong></div>
                      <div>Ganancia o pérdida: <strong style={{ color: loteFin.resultado.USD >= 0 ? '#047857' : '#dc2626' }}>{formatMoneda(loteFin.resultado.USD, 'USD')}</strong></div>
                      {(loteFin.ingresos.Bs > 0 || loteFin.gastosTotales.Bs > 0) && (
                        <>
                          <strong style={{ marginTop: '6px' }}>{filtrarLotePorFecha ? 'Finanzas del Período (Bs)' : 'Finanzas del Lote (Bs)'}</strong>
                          <div>Alimento consumido: <strong>{formatMoneda(loteFin.costoAlimento.Bs, 'Bs')}</strong></div>
                          <div>Otros gastos: <strong>{formatMoneda(loteFin.otrosGastos.Bs, 'Bs')}</strong></div>
                          <div>Ingresos: <strong style={{ color: '#047857' }}>{formatMoneda(loteFin.ingresos.Bs, 'Bs')}</strong></div>
                          <div>Ganancia o pérdida: <strong style={{ color: loteFin.resultado.Bs >= 0 ? '#047857' : '#dc2626' }}>{formatMoneda(loteFin.resultado.Bs, 'Bs')}</strong></div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )
      )}
    </>
  )
}
