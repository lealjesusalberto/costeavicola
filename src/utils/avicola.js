/**
 * Cálculos de dominio avícola compartidos entre Lotes, Dashboard, Reportes y Alertas.
 */

export function costoPorUnidadBase(insumo) {
  if (!insumo) return 0
  const costo = Number(insumo.costo_compra) || 0
  const pres = Number(insumo.presentacion_kg) || 0
  const esPorSaco =
    insumo.costo_por === 'presentacion' ||
    (insumo.costo_por !== 'unidad' && insumo.categoria === 'alimento' && pres > 0)
  if (esPorSaco && pres > 0) {
    return costo / pres
  }
  return costo
}

export function calcularEstadisticasLote(lote, movimientos = []) {
  const inicial = Number(lote?.cantidad_inicial) || 0
  const movsLote = movimientos.filter((m) => m.lote_id === lote?.id)

  const bajas = movsLote
    .filter((m) => m.tipo === 'mortalidad')
    .reduce((s, m) => s + (Number(m.cantidad) || 0), 0)

  const retiradas = movsLote
    .filter((m) => ['venta', 'descarte', 'beneficio'].includes(m.tipo))
    .reduce((s, m) => s + (Number(m.cantidad) || 0), 0)

  const vivas = Math.max(0, inicial - bajas - retiradas)
  const mortalidadPct = inicial > 0 ? (bajas / inicial) * 100 : 0

  return {
    inicial,
    bajas,
    retiradas,
    vivas,
    mortalidadPct
  }
}

export function resumenAlimentoLote(loteId, movimientosInsumos = []) {
  const consumos = movimientosInsumos.filter(
    (m) => m.lote_id === loteId && m.tipo === 'consumo'
  )
  const kgConsumidos = consumos.reduce((s, m) => s + (Number(m.cantidad_kg) || 0), 0)
  const costoPorMoneda = { USD: 0, Bs: 0 }
  for (const c of consumos) {
    const mon = c.moneda === 'Bs' ? 'Bs' : 'USD'
    costoPorMoneda[mon] += Number(c.costo_total) || 0
  }
  return { kgConsumidos, costoPorMoneda, consumos }
}

export function resumenFinancieroLote(loteId, finanzas = [], movimientosInsumos = []) {
  const movsFin = finanzas.filter((f) => f.lote_id === loteId)
  const ingresos = { USD: 0, Bs: 0 }
  const otrosGastos = { USD: 0, Bs: 0 }

  for (const f of movsFin) {
    const mon = f.moneda === 'Bs' ? 'Bs' : 'USD'
    const monto = Number(f.monto) || 0
    if (f.tipo === 'ingreso') ingresos[mon] += monto
    else if (f.tipo === 'gasto') otrosGastos[mon] += monto
  }

  const { kgConsumidos, costoPorMoneda: costoAlimento } = resumenAlimentoLote(
    loteId,
    movimientosInsumos
  )

  const gastosTotales = {
    USD: otrosGastos.USD + costoAlimento.USD,
    Bs: otrosGastos.Bs + costoAlimento.Bs
  }

  const resultado = {
    USD: ingresos.USD - gastosTotales.USD,
    Bs: ingresos.Bs - gastosTotales.Bs
  }

  return {
    ingresos,
    otrosGastos,
    costoAlimento,
    kgConsumidos,
    gastosTotales,
    resultado
  }
}

function sumarDiasISO(fechaISO, dias) {
  const d = new Date(`${fechaISO.slice(0, 10)}T00:00:00`)
  d.setDate(d.getDate() + dias)
  return d.toISOString().slice(0, 10)
}

export function resolverFechasEtapa(etapa, lote) {
  if (etapa.fecha_inicio && etapa.fecha_fin) {
    return { inicio: etapa.fecha_inicio, fin: etapa.fecha_fin }
  }
  const refFecha = lote.fecha_nacimiento || lote.fecha_ingreso
  const offsetIngreso = lote.fecha_nacimiento ? 0 : Number(lote.edad_ingreso_dias) || 0
  if (!refFecha) return { inicio: '', fin: '' }

  const dIni = Number(etapa.edad_inicio_dias) || 0
  const dFin = Number(etapa.edad_fin_dias) || 0
  return {
    inicio: sumarDiasISO(refFecha, Math.max(0, dIni - offsetIngreso)),
    fin: sumarDiasISO(refFecha, Math.max(0, dFin - offsetIngreso))
  }
}

export function evaluarEngordeLote(lote, etapas = [], pesajes = [], hoyISO) {
  const etapasLote = etapas
    .filter((e) => e.lote_id === lote.id)
    .map((e) => ({ ...e, ...resolverFechasEtapa(e, lote) }))
    .sort((a, b) => (a.inicio || '').localeCompare(b.inicio || ''))

  const etapaActual =
    etapasLote.find((e) => e.inicio && e.fin && hoyISO >= e.inicio && hoyISO <= e.fin) || null

  const siguienteEtapa =
    etapasLote.find((e) => e.inicio && e.inicio > hoyISO) || null

  const pesajesLote = pesajes
    .filter((p) => p.lote_id === lote.id)
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))

  const ultimoPesaje = pesajesLote[0] || null
  const metaPesoAlcanzada =
    Boolean(lote.meta_peso_kg) &&
    Boolean(ultimoPesaje) &&
    Number(ultimoPesaje.peso_promedio_kg) >= Number(lote.meta_peso_kg)

  return {
    etapasLote,
    etapaActual,
    siguienteEtapa,
    fechaProximoCambio: siguienteEtapa?.inicio || etapaActual?.fin || '',
    ultimoPesaje,
    metaPesoAlcanzada
  }
}

function diffDiasISO(desdeISO, hastaISO) {
  if (!desdeISO || !hastaISO) return 999
  const a = new Date(`${desdeISO.slice(0, 10)}T00:00:00`).getTime()
  const b = new Date(`${hastaISO.slice(0, 10)}T00:00:00`).getTime()
  return Math.round((b - a) / (24 * 3600 * 1000))
}

export function generarAlertasSistema(data, config, hoyISO, incluirLeidas = false) {
  const alertas = []
  const leidasSet = new Set(Array.isArray(config?.alertas_leidas) ? config.alertas_leidas : [])
  const lotesActivos = (data.lotes || []).filter((l) => l.estado === 'activo')
  const loteById = Object.fromEntries((data.lotes || []).map((l) => [l.id, l]))

  // 1. Inventario por debajo del mínimo
  for (const item of data.insumos || []) {
    if (Number(item.existencia_actual) <= Number(item.stock_minimo || 0)) {
      alertas.push({
        id: `al_inv_${item.id}`,
        tipo: 'inventario_bajo',
        prioridad: 'alta',
        titulo: `Inventario bajo: ${item.nombre}`,
        detalle: `Existencia actual: ${item.existencia_actual} ${item.unidad} (mínimo: ${item.stock_minimo} ${item.unidad})`,
        lote_id: '',
        lote_codigo: 'Almacén',
        fecha: hoyISO,
        ruta: '/insumos'
      })
    }
  }

  // 2. Vacunas o tratamientos programados
  for (const v of data.vacunaciones || []) {
    if (!v.fecha_proxima_dosis) continue
    const dias = diffDiasISO(hoyISO, v.fecha_proxima_dosis)
    if (dias <= 3) {
      alertas.push({
        id: `al_vac_${v.id}`,
        tipo: 'vacuna',
        prioridad: dias <= 0 ? 'alta' : 'media',
        titulo: `Vacuna programada: ${v.vacuna_nombre}`,
        detalle: `${v.torre || 'Torre'} · ${dias < 0 ? `Vencida hace ${Math.abs(dias)} d` : dias === 0 ? 'Para hoy' : `En ${dias} día(s)`}`,
        lote_id: v.lote_id || '',
        lote_codigo: v.lote_id ? loteById[v.lote_id]?.codigo || '' : v.torre || 'General',
        fecha: v.fecha_proxima_dosis,
        ruta: '/vacunacion'
      })
    }
  }

  // 3. Alertas por lote activo
  for (const l of lotesActivos) {
    if (l.tipo_ave === 'engorde') {
      const eng = evaluarEngordeLote(l, data.etapas_alimento || [], data.pesajes || [], hoyISO)

      // Cambio de etapa de alimento
      if (eng.fechaProximoCambio) {
        const diasCambio = diffDiasISO(hoyISO, eng.fechaProximoCambio)
        if (diasCambio <= Number(config.dias_aviso_alimento ?? 2) && diasCambio >= -3) {
          alertas.push({
            id: `al_etapa_${l.id}`,
            tipo: 'cambio_alimento',
            prioridad: diasCambio <= 0 ? 'alta' : 'media',
            titulo: `Cambio de etapa de alimento (${l.codigo})`,
            detalle: eng.siguienteEtapa
              ? `Pasar a ${eng.siguienteEtapa.nombre} (${eng.siguienteEtapa.tipo_alimento})`
              : `Finaliza etapa actual (${eng.etapaActual?.nombre || ''})`,
            lote_id: l.id,
            lote_codigo: l.codigo,
            fecha: eng.fechaProximoCambio,
            ruta: '/lotes'
          })
        }
      }

      // Fecha estimada de beneficio o meta de peso
      if (l.fecha_beneficio_estimada) {
        const diasBen = diffDiasISO(hoyISO, l.fecha_beneficio_estimada)
        if (diasBen <= Number(config.dias_aviso_beneficio ?? 5)) {
          alertas.push({
            id: `al_ben_fecha_${l.id}`,
            tipo: 'beneficio',
            prioridad: diasBen <= 0 ? 'alta' : 'media',
            titulo: `Beneficio próximo (${l.codigo})`,
            detalle: diasBen <= 0 ? 'Fecha estimada de beneficio alcanzada' : `Faltan ${diasBen} día(s) para la fecha estimada`,
            lote_id: l.id,
            lote_codigo: l.codigo,
            fecha: l.fecha_beneficio_estimada,
            ruta: '/lotes'
          })
        }
      }
      if (eng.metaPesoAlcanzada) {
        alertas.push({
          id: `al_ben_peso_${l.id}`,
          tipo: 'beneficio_peso',
          prioridad: 'alta',
          titulo: `Meta de peso alcanzada (${l.codigo})`,
          detalle: `Último pesaje: ${eng.ultimoPesaje.peso_promedio_kg} kg (meta: ${l.meta_peso_kg} kg)`,
          lote_id: l.id,
          lote_codigo: l.codigo,
          fecha: eng.ultimoPesaje.fecha,
          ruta: '/lotes'
        })
      }

      // Pesaje pendiente
      const ultFechaPesaje = eng.ultimoPesaje?.fecha || l.fecha_ingreso
      if (diffDiasISO(ultFechaPesaje, hoyISO) >= Number(config.dias_sin_pesaje ?? 7)) {
        alertas.push({
          id: `al_pesaje_${l.id}`,
          tipo: 'pesaje_pendiente',
          prioridad: 'media',
          titulo: `Pesaje pendiente (${l.codigo})`,
          detalle: `Último pesaje: ${ultFechaPesaje || 'Ninguno'}`,
          lote_id: l.id,
          lote_codigo: l.codigo,
          fecha: hoyISO,
          ruta: '/lotes'
        })
      }
    } else if (l.tipo_ave === 'ponedora') {
      // Producción de huevos pendiente
      const prodsLote = (data.produccion || [])
        .filter((p) => p.lote_id === l.id)
        .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
      const ultProd = prodsLote[0]?.fecha || l.fecha_ingreso
      if (diffDiasISO(ultProd, hoyISO) >= Number(config.dias_sin_produccion ?? 2)) {
        alertas.push({
          id: `al_prod_${l.id}`,
          tipo: 'produccion_pendiente',
          prioridad: 'media',
          titulo: `Registro de huevos pendiente (${l.codigo})`,
          detalle: `Última recolección: ${prodsLote[0]?.fecha || 'Sin registros'}`,
          lote_id: l.id,
          lote_codigo: l.codigo,
          fecha: hoyISO,
          ruta: '/produccion'
        })
      }
    }

    // Lote sin movimientos recientes
    const fechasMov = [
      ...(data.movimientos || []).filter((m) => m.lote_id === l.id).map((m) => m.fecha),
      ...(data.produccion || []).filter((p) => p.lote_id === l.id).map((p) => p.fecha),
      ...(data.pesajes || []).filter((p) => p.lote_id === l.id).map((p) => p.fecha),
      ...(data.movimientos_insumos || []).filter((m) => m.lote_id === l.id).map((m) => m.fecha)
    ].filter(Boolean).sort().reverse()
    const ultMov = fechasMov[0] || l.fecha_ingreso
    if (diffDiasISO(ultMov, hoyISO) >= Number(config.dias_sin_movimientos ?? 7)) {
      alertas.push({
        id: `al_inactivo_${l.id}`,
        tipo: 'sin_movimientos',
        prioridad: 'baja',
        titulo: `Lote sin movimientos recientes (${l.codigo})`,
        detalle: `Última actividad: ${ultMov}`,
        lote_id: l.id,
        lote_codigo: l.codigo,
        fecha: ultMov,
        ruta: '/lotes'
      })
    }
  }

  const filtradas = alertas
    .map((a) => ({ ...a, leida: leidasSet.has(a.id) }))
    .filter((a) => incluirLeidas || !a.leida)

  return filtradas.sort((a, b) => {
    if (a.leida !== b.leida) return a.leida ? 1 : -1
    const p = { alta: 0, media: 1, baja: 2 }
    return (p[a.prioridad] ?? 3) - (p[b.prioridad] ?? 3)
  })
}
