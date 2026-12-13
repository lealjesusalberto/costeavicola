import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getDb, insert, update, remove, registrarAuditoria } from '../services/db'
import { useAuth } from '../context/AuthContext'
import { Modal, Field, Badge, EmptyState } from './ui'
import { hoyISO, formatFecha, calcularEdadLote, formatMoneda } from '../utils/format'
import { calcularEstadisticasLote, resumenFinancieroLote, evaluarEngordeLote, costoPorUnidadBase } from '../utils/avicola'
import {
  Skull,
  ArrowRightLeft,
  Scale,
  DollarSign,
  Lock,
  RotateCcw,
  Syringe,
  Edit2,
  Trash2,
  FileText,
  Package,
  Plus,
  Bell
} from 'lucide-react'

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

const MOV_TONE = {
  ingreso: 'green',
  mortalidad: 'red',
  venta: 'blue',
  beneficio: 'blue',
  descarte: 'orange',
  traslado: 'purple',
  cierre: 'gray'
}

const MOV_LABEL = {
  ingreso: 'Ingreso',
  mortalidad: 'Mortalidad',
  venta: 'Venta',
  beneficio: 'Beneficio / Venta',
  descarte: 'Descarte',
  traslado: 'Traslado',
  cierre: 'Cierre de lote'
}

export default function LoteDetalleModal({ lote, data, onClose, onSaved, onNotify }) {
  const { user, esAdmin } = useAuth()
  const [subTab, setSubTab] = useState('resumen')
  const [accion, setAccion] = useState(null) // 'mortalidad' | 'traslado' | 'pesaje' | 'venta' | 'cierre' | 'editar_mov' | 'etapa'
  const [movEditando, setMovEditando] = useState(null)
  const [etapaEditando, setEtapaEditando] = useState(null)
  const [errorForm, setErrorForm] = useState('')

  const galponById = Object.fromEntries((data.galpones || []).map((g) => [g.id, g]))
  const insumoById = Object.fromEntries((data.insumos || []).map((i) => [i.id, i]))

  const stats = calcularEstadisticasLote(lote, data.movimientos || [])
  const edad = calcularEdadLote(lote)
  const fin = resumenFinancieroLote(lote.id, data.finanzas || [], data.movimientos_insumos || [])

  const movsLote = [...(data.movimientos || [])]
    .filter((m) => m.lote_id === lote.id)
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.created_at || '').localeCompare(a.created_at || ''))

  const pesajesLote = [...(data.pesajes || [])]
    .filter((p) => p.lote_id === lote.id)
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))

  const vacunasLote = (data.vacunaciones || []).filter((v) => v.lote_id === lote.id)
  const consumosLote = [...(data.movimientos_insumos || [])]
    .filter((m) => m.lote_id === lote.id && m.tipo === 'consumo')
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))

  const engordeInfo = evaluarEngordeLote(lote, data.etapas_alimento || [], data.pesajes || [], hoyISO())

  const alimentoSaldoKg = (data.insumos || [])
    .filter((i) => i.categoria === 'alimento')
    .reduce((s, i) => s + (Number(i.existencia_actual) || 0), 0)

  const prodsLote = [...(data.produccion || [])]
    .filter((p) => p.lote_id === lote.id)
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))

  const salidasHuevosLote = (data.movimientos_huevos || []).filter((m) => m.lote_id === lote.id)
  const huevosRecolectadosLote = prodsLote.reduce((s, p) => s + (Number(p.total_huevos) || 0), 0)
  const huevosAptosLote = prodsLote.reduce((s, p) => s + (Number(p.aptos) || 0), 0)
  const huevosVendidosLote = salidasHuevosLote.filter((m) => m.tipo === 'venta').reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
  const huevosOtrasSalidasLote = salidasHuevosLote.filter((m) => m.tipo !== 'venta').reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
  const huevosDisponiblesLote = Math.max(0, huevosAptosLote - huevosVendidosLote - huevosOtrasSalidasLote)

  function sincronizarExistenciasLote(extraCambios = {}) {
    const dbActual = getDb()
    const freshStats = calcularEstadisticasLote(lote, dbActual.movimientos || [])
    const cambios = { existencias: freshStats.vivas, ...extraCambios }
    if (freshStats.vivas === 0 && lote.estado === 'activo' && !extraCambios.estado) {
      cambios.estado = 'finalizado'
    }
    update('lotes', lote.id, cambios)
  }

  function guardarMortalidad(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    const cantidad = Number(f.cantidad)
    if (!cantidad || cantidad < 1) return setErrorForm('Ingresa una cantidad mayor a 0.')
    if (cantidad > stats.vivas) {
      return setErrorForm(`No puedes registrar ${cantidad} bajas. Solo hay ${stats.vivas} aves vivas.`)
    }
    if (f.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')
    if (!f.causa) return setErrorForm('Selecciona la causa.')

    if (!tieneGastoCompraAves && Number(f.costo_compra_cierre) > 0 && f.registrar_gasto_cierre === 'on') {
      registrarCostoAvesEnFinanzas(Number(f.costo_compra_cierre), f.moneda_compra_cierre || 'USD')
    }

    if (Number(f.otro_gasto_monto) > 0) {
      insert('finanzas', {
        fecha: f.fecha,
        tipo: 'gasto',
        categoria: f.otro_gasto_cat || 'Otros',
        descripcion: f.otro_gasto_desc?.trim() || `Otro gasto cierre lote ${lote.codigo}`,
        monto: Number(f.otro_gasto_monto),
        moneda: f.otro_gasto_moneda || 'USD',
        linea: lote.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras',
        lote_id: lote.id,
        usuario_id: user?.id || 'u_admin'
      })
    }

    insert('movimientos', {
      lote_id: lote.id,
      tipo: 'mortalidad',
      cantidad,
      causa: f.causa,
      observaciones: f.observaciones?.trim() || '',
      fecha: f.fecha,
      usuario_id: user?.id || 'u_admin'
    })
    sincronizarExistenciasLote()
    setAccion(null)
    onNotify('✓ Mortalidad registrada')
    onSaved()
  }

  function guardarTraslado(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    if (!f.galpon_destino) return setErrorForm('Selecciona el galpón de destino.')
    if (f.galpon_destino === lote.galpon_id) return setErrorForm('El destino debe ser distinto al galpón actual.')
    if (f.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    const origenNombre = galponById[lote.galpon_id]?.nombre || lote.galpon_id
    const destinoNombre = galponById[f.galpon_destino]?.nombre || f.galpon_destino

    if (!tieneGastoCompraAves && Number(f.costo_compra_cierre) > 0 && f.registrar_gasto_cierre === 'on') {
      registrarCostoAvesEnFinanzas(Number(f.costo_compra_cierre), f.moneda_compra_cierre || 'USD')
    }

    if (Number(f.otro_gasto_monto) > 0) {
      insert('finanzas', {
        fecha: f.fecha,
        tipo: 'gasto',
        categoria: f.otro_gasto_cat || 'Otros',
        descripcion: f.otro_gasto_desc?.trim() || `Otro gasto cierre lote ${lote.codigo}`,
        monto: Number(f.otro_gasto_monto),
        moneda: f.otro_gasto_moneda || 'USD',
        linea: lote.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras',
        lote_id: lote.id,
        usuario_id: user?.id || 'u_admin'
      })
    }

    insert('movimientos', {
      lote_id: lote.id,
      tipo: 'traslado',
      cantidad: stats.vivas,
      galpon_origen: lote.galpon_id,
      galpon_destino: f.galpon_destino,
      causa: `Traslado: ${origenNombre} → ${destinoNombre}`,
      observaciones: f.observaciones?.trim() || '',
      fecha: f.fecha,
      usuario_id: user?.id || 'u_admin'
    })

    update('lotes', lote.id, { galpon_id: f.galpon_destino })
    registrarAuditoria({
      entidad: 'lotes',
      entidad_id: lote.id,
      accion: 'traslado',
      detalle: `Traslado de ${lote.codigo}: ${origenNombre} -> ${destinoNombre}`,
      anterior: { galpon_id: lote.galpon_id },
      nuevo: { galpon_id: f.galpon_destino },
      usuario_id: user?.id
    })

    setAccion(null)
    onNotify('✓ Traslado registrado')
    onSaved()
  }

  function guardarPesaje(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    const avesPesadas = Number(f.aves_pesadas)
    const pesoPromedio = Number(f.peso_promedio_kg)
    if (!avesPesadas || avesPesadas < 1) return setErrorForm('Indica cuántas aves se pesaron.')
    if (!pesoPromedio || pesoPromedio <= 0) return setErrorForm('Indica un peso promedio válido (kg).')
    if (f.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    insert('pesajes', {
      lote_id: lote.id,
      fecha: f.fecha,
      aves_pesadas: avesPesadas,
      peso_promedio_kg: pesoPromedio,
      edad_dias: calcularEdadLote(lote, f.fecha).dias,
      observaciones: f.observaciones?.trim() || '',
      usuario_id: user?.id || 'u_admin'
    })

    setAccion(null)
    onNotify('✓ Pesaje registrado')
    onSaved()
  }

  function guardarVentaOBeneficio(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    const cantidad = Number(f.cantidad)
    const pesoTotal = Number(f.peso_total_kg) || 0
    const precioUnit = Number(f.precio_unitario) || 0
    const monto = Number(f.monto_total) || 0

    if (!cantidad || cantidad < 1) return setErrorForm('Indica la cantidad de aves.')
    if (cantidad > stats.vivas) {
      return setErrorForm(`No puedes retirar ${cantidad} aves. Solo hay ${stats.vivas} vivas.`)
    }
    if (f.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    const tipoMov = f.tipo_operacion === 'beneficio' ? 'beneficio' : f.tipo_operacion === 'descarte' ? 'descarte' : 'venta'
    const linea = lote.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras'
    const enviarAInventario = f.destino_beneficio === 'inventario_preventa'

    if (enviarAInventario && pesoTotal <= 0) {
      return setErrorForm('Para enviar a Inventario (Preventa) debes indicar el peso total en kg.')
    }

    const montoFinal = monto > 0 ? monto : (pesoTotal > 0 && precioUnit > 0 ? Number((pesoTotal * precioUnit).toFixed(2)) : 0)

    const mov = insert('movimientos', {
      lote_id: lote.id,
      tipo: tipoMov,
      cantidad,
      peso_total_kg: pesoTotal,
      precio_unitario: precioUnit,
      monto_total: enviarAInventario ? 0 : montoFinal,
      moneda: f.moneda || 'USD',
      causa: `${MOV_LABEL[tipoMov]} (${cantidad} aves${pesoTotal > 0 ? ` · ${pesoTotal} kg` : ''})${enviarAInventario ? ' → Inventario Preventa' : ''}`,
      observaciones: f.observaciones?.trim() || '',
      fecha: f.fecha,
      usuario_id: user?.id || 'u_admin'
    })

    if (enviarAInventario) {
      const dbAct = getDb()
      const existente = (dbAct.insumos || []).find(
        (i) => i.categoria === 'pollo_beneficiado' && i.lote_id === lote.id
      )
      let insumoId = existente?.id
      if (existente) {
        update('insumos', existente.id, {
          existencia_actual: Number(((Number(existente.existencia_actual) || 0) + pesoTotal).toFixed(3)),
          aves_disponibles: (Number(existente.aves_disponibles) || 0) + cantidad,
          precio_venta_kg: precioUnit || existente.precio_venta_kg || 0,
          costo_compra: precioUnit || existente.costo_compra || 0,
          moneda: f.moneda || existente.moneda || 'USD'
        })
      } else {
        const nuevoProd = insert('insumos', {
          nombre: `Pollo Beneficiado · ${lote.codigo}`,
          categoria: 'pollo_beneficiado',
          unidad: 'kg',
          presentacion_kg: 0,
          existencia_actual: Number(pesoTotal.toFixed(3)),
          aves_disponibles: cantidad,
          stock_minimo: 0,
          costo_compra: precioUnit,
          precio_venta_kg: precioUnit,
          costo_por: 'unidad',
          moneda: f.moneda || 'USD',
          lote_id: lote.id,
          estado_preventa: 'preventa',
          proveedor: `Lote ${lote.codigo}`
        })
        insumoId = nuevoProd.id
      }
      insert('movimientos_insumos', {
        insumo_id: insumoId,
        tipo: 'beneficio_entrada',
        fecha: f.fecha,
        cantidad: pesoTotal,
        cantidad_kg: pesoTotal,
        costo_unitario: precioUnit,
        costo_total: Number((pesoTotal * precioUnit).toFixed(2)),
        moneda: f.moneda || 'USD',
        lote_id: lote.id,
        motivo: `Beneficio lote ${lote.codigo}: ${cantidad} aves (${pesoTotal} kg) en preventa`,
        observaciones: f.observaciones?.trim() || '',
        usuario_id: user?.id || 'u_admin'
      })
    } else if (montoFinal > 0) {
      insert('finanzas', {
        fecha: f.fecha,
        tipo: 'ingreso',
        categoria: lote.tipo_ave === 'engorde' ? 'Venta de pollos' : 'Venta de aves',
        descripcion: `${MOV_LABEL[tipoMov]} lote ${lote.codigo}: ${cantidad} aves${pesoTotal > 0 ? ` (${pesoTotal} kg)` : ''}`,
        monto: montoFinal,
        moneda: f.moneda || 'USD',
        linea,
        lote_id: lote.id,
        movimiento_id: mov.id,
        usuario_id: user?.id || 'u_admin'
      })
    }

    sincronizarExistenciasLote()
    setAccion(null)
    onNotify(enviarAInventario ? `✓ ${pesoTotal} kg de pollo enviados a Inventario (Preventa)` : `✓ ${MOV_LABEL[tipoMov]} registrada`)
    onSaved()
  }

  const consumosAlimento = consumosLote.filter((c) => insumoById[c.insumo_id]?.categoria === 'alimento')
  const consumosVacuna = consumosLote.filter((c) => ['vacuna', 'medicamento'].includes(insumoById[c.insumo_id]?.categoria))
  const faltaAlimentoEnEngorde = lote.tipo_ave === 'engorde' && consumosAlimento.length === 0
  const faltaVacunaEnEngorde = lote.tipo_ave === 'engorde' && vacunasLote.length === 0 && consumosVacuna.length === 0
  const tieneGastoCompraAves = (data.finanzas || []).some(
    (f) => f.lote_id === lote.id && f.tipo === 'gasto' && f.categoria === 'Compra de aves'
  )

  const preventaItems = (data.insumos || []).filter(
    (i) => i.categoria === 'pollo_beneficiado' && i.lote_id === lote.id && Number(i.existencia_actual) > 0
  )
  const preventaKg = preventaItems.reduce((s, i) => s + (Number(i.existencia_actual) || 0), 0)
  const preventaValor = { USD: 0, Bs: 0 }
  for (const it of preventaItems) {
    const mon = it.moneda === 'Bs' ? 'Bs' : 'USD'
    preventaValor[mon] += (Number(it.existencia_actual) || 0) * (Number(it.precio_venta_kg || it.costo_compra) || 0)
  }

  function registrarCostoAvesEnFinanzas(monto, moneda = 'USD') {
    if (!monto || monto <= 0) return
    update('lotes', lote.id, { costo_compra: monto, moneda_compra: moneda })
    insert('finanzas', {
      fecha: lote.fecha_ingreso || hoyISO(),
      tipo: 'gasto',
      categoria: 'Compra de aves',
      descripcion: `Compra lote ${lote.codigo} (${lote.cantidad_inicial} aves)${lote.proveedor ? ` · ${lote.proveedor}` : ''}`,
      monto,
      moneda,
      linea: lote.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras',
      lote_id: lote.id,
      usuario_id: user?.id || 'u_admin'
    })
  }

  function revertirTodosGastosLote() {
    const gastosFin = (data.finanzas || []).filter((f) => f.lote_id === lote.id && f.tipo === 'gasto')
    const consumos = (data.movimientos_insumos || []).filter((m) => m.lote_id === lote.id && m.tipo === 'consumo')
    if (gastosFin.length === 0 && consumos.length === 0) return
    if (
      !confirm(
        `¿Revertir TODOS los gastos del lote ${lote.codigo}? Se eliminarán ${gastosFin.length} gasto(s) en finanzas y ${consumos.length} consumo(s) de alimento/insumos (devolviendo los kg al inventario).`
      )
    ) {
      return
    }

    const dbAct = getDb()
    for (const c of consumos) {
      const prod = (dbAct.insumos || []).find((i) => i.id === c.insumo_id)
      if (prod) {
        const nueva = Number(((Number(prod.existencia_actual) || 0) + (Number(c.cantidad) || 0)).toFixed(3))
        update('insumos', prod.id, { existencia_actual: nueva })
        prod.existencia_actual = nueva
      }
      remove('movimientos_insumos', c.id)
    }

    for (const g of gastosFin) {
      remove('finanzas', g.id)
    }

    registrarAuditoria({
      entidad: 'lotes',
      entidad_id: lote.id,
      accion: 'reversion_gastos',
      detalle: `Reversión total de gastos en lote ${lote.codigo}: ${gastosFin.length} gastos y ${consumos.length} consumos devueltos al inventario`,
      anterior: { gastos: fin.gastosTotales },
      nuevo: { gastos: { USD: 0, Bs: 0 } },
      usuario_id: user?.id
    })

    onNotify(`✓ Gastos y consumos de ${lote.codigo} revertidos`)
    onSaved()
  }

  function revertirPreventaLote() {
    if (
      !confirm(
        `¿Revertir la preventa de ${preventaKg.toFixed(2)} kg en inventario para ${lote.codigo}? Se eliminará el pollo beneficiado en inventario y se devolverán las aves beneficiadas al lote.`
      )
    ) {
      return
    }
    const dbAct = getDb()
    const insIds = new Set(preventaItems.map((i) => i.id))
    const movsIns = (dbAct.movimientos_insumos || []).filter(
      (m) => insIds.has(m.insumo_id) || (m.lote_id === lote.id && ['beneficio_entrada', 'venta_inventario'].includes(m.tipo))
    )
    const movsInsIds = new Set(movsIns.map((m) => m.id))

    for (const f of dbAct.finanzas || []) {
      if (movsInsIds.has(f.movimiento_insumo_id)) remove('finanzas', f.id)
    }
    for (const m of movsIns) {
      remove('movimientos_insumos', m.id)
    }
    for (const item of preventaItems) {
      remove('insumos', item.id)
    }

    const movsBeneficio = (dbAct.movimientos || []).filter((m) => m.lote_id === lote.id && m.tipo === 'beneficio')
    for (const mb of movsBeneficio) {
      ;(dbAct.finanzas || []).filter((f) => f.movimiento_id === mb.id).forEach((f) => remove('finanzas', f.id))
      remove('movimientos', mb.id)
    }

    const dbDespues = getDb()
    const freshStats = calcularEstadisticasLote(lote, dbDespues.movimientos || [])
    update('lotes', lote.id, { estado: 'activo', existencias: freshStats.vivas })

    registrarAuditoria({
      entidad: 'lotes',
      entidad_id: lote.id,
      accion: 'reversion_preventa',
      detalle: `Reversión de preventa (${preventaKg.toFixed(2)} kg) en lote ${lote.codigo}`,
      anterior: { preventaKg },
      nuevo: { preventaKg: 0, existencias: freshStats.vivas },
      usuario_id: user?.id
    })

    onNotify(`✓ Preventa revertida · ${freshStats.vivas} aves vivas en ${lote.codigo}`)
    onSaved()
  }

  function restaurarLote() {
    if (!confirm(`¿Restaurar el lote ${lote.codigo} a estado Activo?`)) return
    const dbActual = getDb()
    const freshStats = calcularEstadisticasLote(lote, dbActual.movimientos || [])
    update('lotes', lote.id, {
      estado: 'activo',
      existencias: freshStats.vivas,
      fecha_cierre: '',
      motivo_cierre: ''
    })
    registrarAuditoria({
      entidad: 'lotes',
      entidad_id: lote.id,
      accion: 'reapertura',
      detalle: `Restauración de lote ${lote.codigo} a estado Activo (${freshStats.vivas} aves vivas)`,
      anterior: { estado: lote.estado, fecha_cierre: lote.fecha_cierre || '' },
      nuevo: { estado: 'activo', existencias: freshStats.vivas },
      usuario_id: user?.id
    })
    onNotify('✓ Lote restaurado a Activo')
    onSaved()
  }

  function guardarConsumoInsumo(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    const prod = insumoById[f.insumo_id]
    if (!prod) return setErrorForm('Selecciona un producto del inventario.')
    if (f.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    let cantidad = Number(f.cantidad) || 0
    if (f.usar_sacos === 'on' && Number(prod.presentacion_kg) > 0) {
      cantidad = cantidad * Number(prod.presentacion_kg)
    }
    if (cantidad <= 0) return setErrorForm('Ingresa una cantidad mayor a 0.')

    const actual = Number(prod.existencia_actual) || 0
    const nuevaExistencia = actual - cantidad
    const costoUnit = costoPorUnidadBase(prod)
    const costoTotal = Number((cantidad * costoUnit).toFixed(2))
    const moneda = prod.moneda || 'USD'

    insert('movimientos_insumos', {
      insumo_id: prod.id,
      tipo: 'consumo',
      fecha: f.fecha,
      cantidad,
      cantidad_kg: prod.categoria === 'alimento' ? cantidad : 0,
      costo_unitario: costoUnit,
      costo_total: costoTotal,
      moneda,
      lote_id: lote.id,
      motivo: `Consumo asignado a lote ${lote.codigo}`,
      observaciones: f.observaciones?.trim() || '',
      usuario_id: user?.id || 'u_admin'
    })

    update('insumos', prod.id, { existencia_actual: Number(nuevaExistencia.toFixed(3)) })
    setAccion(null)
    onNotify(`✓ Consumo de ${prod.nombre} asignado al lote`)
    onSaved()
  }

  function guardarOtroGasto(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    const monto = Number(f.monto)
    if (!monto || monto <= 0) return setErrorForm('Ingresa un monto mayor a 0.')
    if (!f.descripcion.trim()) return setErrorForm('La descripción es obligatoria.')
    if (f.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    insert('finanzas', {
      fecha: f.fecha,
      tipo: 'gasto',
      categoria: f.categoria || 'Otros',
      descripcion: f.descripcion.trim(),
      monto,
      moneda: f.moneda || 'USD',
      linea: lote.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras',
      lote_id: lote.id,
      usuario_id: user?.id || 'u_admin'
    })

    setAccion(null)
    onNotify('✓ Gasto registrado en el lote')
    onSaved()
  }

  function guardarCierre(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    if (!f.motivo.trim()) return setErrorForm('Indica el motivo del cierre.')
    if (f.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    if (lote.tipo_ave === 'engorde' && (faltaAlimentoEnEngorde || faltaVacunaEnEngorde) && f.forzar_cierre !== 'on') {
      const faltantes = [
        faltaAlimentoEnEngorde ? 'consumos de alimento' : null,
        faltaVacunaEnEngorde ? 'vacunas / medicamentos' : null
      ].filter(Boolean).join(' y ')
      return setErrorForm(
        `Antes de cerrar un lote de engorde debes asignarle ${faltantes}. Usa "+ Asignar Alimento / Vacuna" arriba, o marca "Confirmar cierre sin estos registros" si no aplica.`
      )
    }

    if (!tieneGastoCompraAves && Number(f.costo_compra_cierre) > 0 && f.registrar_gasto_cierre === 'on') {
      registrarCostoAvesEnFinanzas(Number(f.costo_compra_cierre), f.moneda_compra_cierre || 'USD')
    }

    if (Number(f.otro_gasto_monto) > 0) {
      insert('finanzas', {
        fecha: f.fecha,
        tipo: 'gasto',
        categoria: f.otro_gasto_cat || 'Otros',
        descripcion: f.otro_gasto_desc?.trim() || `Otro gasto cierre lote ${lote.codigo}`,
        monto: Number(f.otro_gasto_monto),
        moneda: f.otro_gasto_moneda || 'USD',
        linea: lote.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras',
        lote_id: lote.id,
        usuario_id: user?.id || 'u_admin'
      })
    }

    insert('movimientos', {
      lote_id: lote.id,
      tipo: 'cierre',
      cantidad: stats.vivas,
      causa: `Cierre de lote: ${f.motivo.trim()}`,
      observaciones: f.observaciones?.trim() || '',
      fecha: f.fecha,
      usuario_id: user?.id || 'u_admin'
    })

    update('lotes', lote.id, {
      estado: 'cerrado',
      fecha_cierre: f.fecha,
      motivo_cierre: f.motivo.trim()
    })

    registrarAuditoria({
      entidad: 'lotes',
      entidad_id: lote.id,
      accion: 'cierre',
      detalle: `Cierre de lote ${lote.codigo}: ${f.motivo.trim()}`,
      anterior: { estado: lote.estado },
      nuevo: { estado: 'cerrado', fecha_cierre: f.fecha, motivo_cierre: f.motivo.trim() },
      usuario_id: user?.id
    })

    setAccion(null)
    onNotify('✓ Lote cerrado correctamente')
    onSaved()
  }

  function guardarEdicionMovimiento(e) {
    e.preventDefault()
    if (!movEditando) return
    const f = Object.fromEntries(new FormData(e.target).entries())
    const nuevaCantidad = Number(f.cantidad)
    if (!nuevaCantidad || nuevaCantidad < 1) return setErrorForm('La cantidad debe ser mayor a 0.')

    const anterior = { ...movEditando }
    const cambios = {
      fecha: f.fecha,
      cantidad: nuevaCantidad,
      causa: f.causa?.trim() || movEditando.causa,
      observaciones: f.observaciones?.trim() || ''
    }

    update('movimientos', movEditando.id, cambios)
    registrarAuditoria({
      entidad: 'movimientos',
      entidad_id: movEditando.id,
      accion: 'correccion',
      detalle: `Corrección en movimiento (${movEditando.tipo}) del lote ${lote.codigo}`,
      anterior: { fecha: anterior.fecha, cantidad: anterior.cantidad, causa: anterior.causa },
      nuevo: cambios,
      usuario_id: user?.id
    })

    sincronizarExistenciasLote()
    setMovEditando(null)
    setAccion(null)
    onNotify('✓ Movimiento corregido (registrado en historial)')
    onSaved()
  }

  function revertirSalidasLote() {
    const salidas = movsLote.filter((m) => ['venta', 'beneficio', 'descarte'].includes(m.tipo))
    if (salidas.length === 0) return
    if (!confirm(`¿Revertir las salidas de ${stats.retiradas} aves en ${lote.codigo} y devolverlas a aves vivas? También se revertirán los ingresos vinculados a esas salidas.`)) return

    const dbActual = getDb()
    for (const s of salidas) {
      ;(dbActual.finanzas || [])
        .filter((f) => f.movimiento_id === s.id)
        .forEach((f) => remove('finanzas', f.id))
      remove('movimientos', s.id)
    }

    const dbDespues = getDb()
    const freshStats = calcularEstadisticasLote(lote, dbDespues.movimientos || [])
    update('lotes', lote.id, {
      estado: 'activo',
      existencias: freshStats.vivas,
      fecha_cierre: '',
      motivo_cierre: ''
    })

    registrarAuditoria({
      entidad: 'lotes',
      entidad_id: lote.id,
      accion: 'reversion_salidas',
      detalle: `Reversión de salidas en lote ${lote.codigo}: restauradas ${freshStats.vivas} aves vivas`,
      anterior: { retiradas: stats.retiradas, existencias: stats.vivas },
      nuevo: { retiradas: 0, existencias: freshStats.vivas, estado: 'activo' },
      usuario_id: user?.id
    })

    onNotify(`✓ Salidas revertidas · ${freshStats.vivas} aves vivas restauradas`)
    onSaved()
  }

  function eliminarMovimiento(m) {
    if (m.tipo === 'ingreso') return alert('El ingreso inicial no se puede eliminar.')
    if (!confirm(`¿Eliminar este movimiento (${MOV_LABEL[m.tipo] || m.tipo})?`)) return
    const dbActual = getDb()
    ;(dbActual.finanzas || [])
      .filter((f) => f.movimiento_id === m.id)
      .forEach((f) => remove('finanzas', f.id))
    registrarAuditoria({
      entidad: 'movimientos',
      entidad_id: m.id,
      accion: 'eliminacion',
      detalle: `Eliminación de movimiento ${m.tipo} (${m.cantidad} aves) en lote ${lote.codigo}`,
      anterior: m,
      nuevo: null,
      usuario_id: user?.id
    })
    remove('movimientos', m.id)
    sincronizarExistenciasLote()
    onNotify('Movimiento eliminado')
    onSaved()
  }

  function guardarMetaBeneficio(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    update('lotes', lote.id, {
      fecha_beneficio_estimada: f.fecha_beneficio_estimada || '',
      meta_peso_kg: f.meta_peso_kg ? Number(f.meta_peso_kg) : null
    })
    onNotify('✓ Configuración de beneficio actualizada')
    onSaved()
  }

  function guardarEtapa(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    if (!f.nombre.trim()) return setErrorForm('El nombre de la etapa es obligatorio.')
    if (!f.tipo_alimento.trim()) return setErrorForm('Indica el tipo de alimento.')

    const datos = {
      lote_id: lote.id,
      nombre: f.nombre.trim(),
      tipo_alimento: f.tipo_alimento.trim(),
      edad_inicio_dias: f.edad_inicio_dias !== '' ? Number(f.edad_inicio_dias) : null,
      edad_fin_dias: f.edad_fin_dias !== '' ? Number(f.edad_fin_dias) : null,
      fecha_inicio: f.fecha_inicio || '',
      fecha_fin: f.fecha_fin || '',
      consumo_estimado_kg: f.consumo_estimado_kg ? Number(f.consumo_estimado_kg) : null
    }

    if (!datos.fecha_inicio && datos.edad_inicio_dias === null) {
      return setErrorForm('Indica fecha o edad de inicio para la etapa.')
    }

    if (etapaEditando?.id) {
      update('etapas_alimento', etapaEditando.id, datos)
      onNotify('✓ Etapa actualizada')
    } else {
      insert('etapas_alimento', datos)
      onNotify('✓ Etapa agregada')
    }
    setEtapaEditando(null)
    setAccion(null)
    onSaved()
  }

  function eliminarEtapa(etapa) {
    if (!confirm(`¿Eliminar la etapa "${etapa.nombre}"?`)) return
    remove('etapas_alimento', etapa.id)
    onNotify('Etapa eliminada')
    onSaved()
  }

  const ultimoPesaje = pesajesLote[0]

  return (
    <Modal title={`Ficha del Lote · ${lote.codigo}`} onClose={onClose} width="760px">
      {/* Cabecera de ficha */}
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
        <div>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            <Badge tone={lote.tipo_ave === 'engorde' ? 'orange' : 'green'}>
              {lote.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras'}
            </Badge>
            <Badge tone={lote.estado === 'activo' ? 'green' : lote.estado === 'cerrado' ? 'gray' : 'blue'}>
              {lote.estado === 'activo' ? 'Activo' : lote.estado === 'cerrado' ? 'Cerrado' : 'Finalizado'}
            </Badge>
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              {galponById[lote.galpon_id]?.nombre || 'Sin galpón'} · {lote.raza || 'Sin raza'}
            </span>
          </div>
          <div style={{ fontSize: '0.82rem', marginTop: '4px', color: 'var(--text-secondary)' }}>
            <strong>Edad actual:</strong> {edad.texto} · Ingreso: {formatFecha(lote.fecha_ingreso)}
          </div>
        </div>
        {esAdmin && lote.estado !== 'activo' && (
          <button className="btn btn-primary btn-sm" onClick={restaurarLote}>
            <RotateCcw size={14} /> Restaurar a Activo
          </button>
        )}
      </div>

      {/* KPIs del lote */}
      <div className="stat-grid" style={{ marginBottom: '12px' }}>
        <div className="card" style={{ padding: '10px 12px' }}>
          <div className="muted" style={{ fontSize: '0.72rem' }}>Aves Iniciales</div>
          <strong style={{ fontSize: '1.15rem' }}>{stats.inicial.toLocaleString('es-CO')}</strong>
        </div>
        <div className="card" style={{ padding: '10px 12px' }}>
          <div className="muted" style={{ fontSize: '0.72rem' }}>Aves Vivas</div>
          <strong style={{ fontSize: '1.15rem', color: '#047857' }}>{stats.vivas.toLocaleString('es-CO')}</strong>
        </div>
        <div className="card" style={{ padding: '10px 12px' }}>
          <div className="muted" style={{ fontSize: '0.72rem' }}>Bajas / Mortalidad</div>
          <strong style={{ fontSize: '1.15rem', color: '#dc2626' }}>
            {stats.bajas.toLocaleString('es-CO')} ({stats.mortalidadPct.toFixed(1)}%)
          </strong>
        </div>
        <div className="card" style={{ padding: '10px 12px' }}>
          <div className="muted" style={{ fontSize: '0.72rem' }}>Retiradas / Vendidas</div>
          <strong style={{ fontSize: '1.15rem', color: '#2563eb' }}>{stats.retiradas.toLocaleString('es-CO')}</strong>
        </div>
      </div>

      {/* Botones de acción del lote */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '14px' }}>
        {lote.estado === 'activo' && (
          <>
            <button className="btn btn-outline btn-sm" onClick={() => { setErrorForm(''); setAccion('mortalidad') }}>
              <Skull size={14} /> + Mortalidad
            </button>
            <button className="btn btn-outline btn-sm" onClick={() => { setErrorForm(''); setAccion('pesaje') }}>
              <Scale size={14} /> + Pesaje
            </button>
            <button className="btn btn-outline btn-sm" onClick={() => { setErrorForm(''); setAccion('traslado') }}>
              <ArrowRightLeft size={14} /> Traslado
            </button>
            <button className="btn btn-outline btn-sm" onClick={() => { setErrorForm(''); setAccion('venta') }}>
              <DollarSign size={14} /> Venta / Beneficio
            </button>
          </>
        )}
        <button className="btn btn-outline btn-sm" onClick={() => { setErrorForm(''); setAccion('consumo_insumo') }}>
          <Package size={14} /> + Asignar Alimento / Vacuna
        </button>
        <button className="btn btn-outline btn-sm" onClick={() => { setErrorForm(''); setAccion('otro_gasto') }}>
          <DollarSign size={14} /> + Otro Gasto
        </button>
        {esAdmin && stats.retiradas > 0 && (
          <button className="btn btn-outline btn-sm" onClick={revertirSalidasLote}>
            <RotateCcw size={14} /> Revertir salidas ({stats.retiradas} aves)
          </button>
        )}
        {lote.estado === 'activo' && esAdmin && (
          <button className="btn btn-outline btn-sm" onClick={() => { setErrorForm(''); setAccion('cierre') }}>
            <Lock size={14} /> Cerrar Lote
          </button>
        )}
      </div>

      {accion === 'otro_gasto' && (
        <form onSubmit={guardarOtroGasto} className="card" style={{ padding: '14px', marginBottom: '14px', background: 'var(--surface-secondary)' }}>
          <strong style={{ display: 'block', marginBottom: '10px' }}>Registrar Otro Gasto del Lote</strong>
          <div className="form-row">
            <Field label="Fecha">
              <input type="date" name="fecha" defaultValue={hoyISO()} max={hoyISO()} required />
            </Field>
            <Field label="Categoría">
              <select name="categoria" defaultValue="Otros">
                <option value="Medicamentos">Medicamentos</option>
                <option value="Vacunas">Vacunas</option>
                <option value="Transporte">Transporte</option>
                <option value="Sueldos">Sueldos</option>
                <option value="Servicios">Servicios</option>
                <option value="Otros">Otros</option>
              </select>
            </Field>
          </div>
          <div className="form-row">
            <Field label="Descripción">
              <input name="descripcion" placeholder="Ej.: Transporte, hielo, beneficio, etc." required />
            </Field>
            <Field label="Monto">
              <input type="number" step="0.01" min="0.01" name="monto" placeholder="0.00" required />
            </Field>
            <Field label="Moneda">
              <select name="moneda" defaultValue="USD">
                <option value="USD">USD ($)</option>
                <option value="Bs">Bolívares (Bs)</option>
              </select>
            </Field>
          </div>
          {errorForm && <div className="alert alert-error">{errorForm}</div>}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '8px' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAccion(null)}>Cancelar</button>
            <button type="submit" className="btn btn-primary btn-sm">Guardar Gasto</button>
          </div>
        </form>
      )}

      {accion === 'consumo_insumo' && (
        <form onSubmit={guardarConsumoInsumo} className="card" style={{ padding: '14px', marginBottom: '14px', background: 'var(--surface-secondary)' }}>
          <strong style={{ display: 'block', marginBottom: '10px' }}>Asignar Consumo de Alimento / Vacuna / Insumo al Lote</strong>
          <div className="form-row">
            <Field label="Producto del Inventario">
              <select name="insumo_id" required defaultValue="">
                <option value="">Selecciona producto…</option>
                {(data.insumos || []).map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nombre} ({i.categoria} · Disp: {i.existencia_actual} {i.unidad})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Fecha">
              <input type="date" name="fecha" defaultValue={hoyISO()} max={hoyISO()} required />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Cantidad">
              <input type="number" step="0.01" min="0.01" name="cantidad" placeholder="Ej.: 40" required />
            </Field>
            <Field label="Observaciones">
              <input name="observaciones" placeholder="Opcional" />
            </Field>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', marginBottom: '8px' }}>
            <input type="checkbox" name="usar_sacos" />
            Ingresar en sacos (multiplica por kg de presentación)
          </label>
          {errorForm && <div className="alert alert-error">{errorForm}</div>}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '8px' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAccion(null)}>Cancelar</button>
            <button type="submit" className="btn btn-primary btn-sm">Asignar al Lote</button>
          </div>
        </form>
      )}

      {/* Formularios de acción rápida dentro de la ficha */}
      {accion === 'mortalidad' && (
        <form onSubmit={guardarMortalidad} className="card" style={{ padding: '14px', marginBottom: '14px', background: 'var(--surface-secondary)' }}>
          <strong style={{ display: 'block', marginBottom: '10px' }}>Registrar Mortalidad</strong>
          <div className="form-row">
            <Field label="Fecha">
              <input type="date" name="fecha" defaultValue={hoyISO()} max={hoyISO()} required />
            </Field>
            <Field label="Cantidad de bajas">
              <input type="number" name="cantidad" min="1" max={stats.vivas} required />
            </Field>
          </div>
          <Field label="Causa">
            <select name="causa" required defaultValue="">
              <option value="">Selecciona causa…</option>
              {CAUSAS_DECESO.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Observaciones">
            <input name="observaciones" placeholder="Opcional" />
          </Field>
          {errorForm && <div className="alert alert-error">{errorForm}</div>}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '8px' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAccion(null)}>Cancelar</button>
            <button type="submit" className="btn btn-danger btn-sm">Guardar Mortalidad</button>
          </div>
        </form>
      )}

      {accion === 'traslado' && (
        <form onSubmit={guardarTraslado} className="card" style={{ padding: '14px', marginBottom: '14px', background: 'var(--surface-secondary)' }}>
          <strong style={{ display: 'block', marginBottom: '10px' }}>Traslado entre Galpones</strong>
          <div className="form-row">
            <Field label="Fecha">
              <input type="date" name="fecha" defaultValue={hoyISO()} max={hoyISO()} required />
            </Field>
            <Field label="Galpón Destino">
              <select name="galpon_destino" required defaultValue="">
                <option value="">Selecciona destino…</option>
                {(data.galpones || [])
                  .filter((g) => g.id !== lote.galpon_id)
                  .map((g) => <option key={g.id} value={g.id}>{g.codigo} · {g.nombre}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Motivo / Observaciones">
            <input name="observaciones" placeholder="Ej.: Reubicación por densidad" />
          </Field>
          {errorForm && <div className="alert alert-error">{errorForm}</div>}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '8px' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAccion(null)}>Cancelar</button>
            <button type="submit" className="btn btn-primary btn-sm">Confirmar Traslado</button>
          </div>
        </form>
      )}

      {accion === 'pesaje' && (
        <form onSubmit={guardarPesaje} className="card" style={{ padding: '14px', marginBottom: '14px', background: 'var(--surface-secondary)' }}>
          <strong style={{ display: 'block', marginBottom: '10px' }}>Registrar Pesaje</strong>
          <div className="form-row">
            <Field label="Fecha">
              <input type="date" name="fecha" defaultValue={hoyISO()} max={hoyISO()} required />
            </Field>
            <Field label="Aves pesadas (muestra)">
              <input type="number" name="aves_pesadas" min="1" placeholder="Ej.: 20" required />
            </Field>
            <Field label="Peso promedio (kg)">
              <input type="number" step="0.001" min="0.01" name="peso_promedio_kg" placeholder="Ej.: 1.850" required />
            </Field>
          </div>
          <Field label="Observaciones">
            <input name="observaciones" placeholder="Ej.: Muestreo uniforme" />
          </Field>
          {errorForm && <div className="alert alert-error">{errorForm}</div>}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '8px' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAccion(null)}>Cancelar</button>
            <button type="submit" className="btn btn-primary btn-sm">Guardar Pesaje</button>
          </div>
        </form>
      )}

      {accion === 'venta' && (
        <form onSubmit={guardarVentaOBeneficio} className="card" style={{ padding: '14px', marginBottom: '14px', background: 'var(--surface-secondary)' }}>
          <strong style={{ display: 'block', marginBottom: '10px' }}>Registrar Venta / Beneficio / Retiro</strong>
          <div className="form-row">
            <Field label="Tipo de operación">
              <select name="tipo_operacion" defaultValue={lote.tipo_ave === 'engorde' ? 'beneficio' : 'venta'}>
                <option value="beneficio">Beneficio de pollos</option>
                <option value="venta">Venta directa de aves</option>
                <option value="descarte">Descarte / Retiro</option>
              </select>
            </Field>
            <Field label="Destino">
              <select name="destino_beneficio" defaultValue={lote.tipo_ave === 'engorde' ? 'inventario_preventa' : 'venta_directa'}>
                <option value="inventario_preventa">Enviar a Inventario (Preventa antes de vender)</option>
                <option value="venta_directa">Venta directa (Cobro inmediato en Finanzas)</option>
              </select>
            </Field>
            <Field label="Fecha">
              <input type="date" name="fecha" defaultValue={hoyISO()} max={hoyISO()} required />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Cantidad de aves">
              <input type="number" name="cantidad" min="1" max={stats.vivas} required />
            </Field>
            <Field label="Peso total (kg)" hint="Requerido para Inventario Preventa">
              <input type="number" step="0.01" min="0" name="peso_total_kg" placeholder="Ej.: 215.50" />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Precio por kg (Preventa / Venta)">
              <input type="number" step="0.01" min="0" name="precio_unitario" placeholder="Ej.: 3.20" />
            </Field>
            <Field label="Monto recibido (solo venta directa)" hint="Si va a Inventario déjalo en 0">
              <input type="number" step="0.01" min="0" name="monto_total" placeholder="Auto" />
            </Field>
            <Field label="Moneda">
              <select name="moneda" defaultValue="USD">
                <option value="USD">USD ($)</option>
                <option value="Bs">Bolívares (Bs)</option>
              </select>
            </Field>
          </div>
          <Field label="Observaciones / Comprador">
            <input name="observaciones" placeholder="Opcional" />
          </Field>
          {errorForm && <div className="alert alert-error">{errorForm}</div>}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '8px' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAccion(null)}>Cancelar</button>
            <button type="submit" className="btn btn-primary btn-sm">Registrar Operación</button>
          </div>
        </form>
      )}

      {accion === 'cierre' && (
        <form onSubmit={guardarCierre} className="card" style={{ padding: '14px', marginBottom: '14px', background: 'var(--surface-secondary)' }}>
          <strong style={{ display: 'block', marginBottom: '10px' }}>Cerrar Lote</strong>
          <div className="form-row">
            <Field label="Fecha de cierre">
              <input type="date" name="fecha" defaultValue={hoyISO()} max={hoyISO()} required />
            </Field>
            <Field label="Motivo del cierre">
              <input name="motivo" placeholder="Ej.: Fin de ciclo / Venta total" required />
            </Field>
          </div>
          <Field label="Notas finales">
            <input name="observaciones" placeholder="Opcional" />
          </Field>
          {!tieneGastoCompraAves && (
            <div className="card" style={{ padding: '10px', marginTop: '8px', background: 'var(--surface-primary)' }}>
              <strong style={{ fontSize: '0.82rem', display: 'block', marginBottom: '6px' }}>
                Costo de compra de los pollos / aves (aún no reflejado en finanzas)
              </strong>
              <div className="form-row">
                <Field label="Costo total de compra">
                  <input type="number" step="0.01" min="0" name="costo_compra_cierre" defaultValue={lote.costo_compra || ''} placeholder="Ej.: 120.00" />
                </Field>
                <Field label="Moneda">
                  <select name="moneda_compra_cierre" defaultValue={lote.moneda_compra || 'USD'}>
                    <option value="USD">USD ($)</option>
                    <option value="Bs">Bolívares (Bs)</option>
                  </select>
                </Field>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem' }}>
                <input type="checkbox" name="registrar_gasto_cierre" defaultChecked />
                Reflejar este gasto en el Resumen Financiero antes de cerrar
              </label>
            </div>
          )}
          <div className="card" style={{ padding: '10px', marginTop: '8px', background: 'var(--surface-primary)' }}>
            <strong style={{ fontSize: '0.82rem', display: 'block', marginBottom: '6px' }}>
              Otro gasto adicional antes de cerrar (opcional)
            </strong>
            <div className="form-row">
              <Field label="Categoría">
                <select name="otro_gasto_cat" defaultValue="Otros">
                  <option value="Medicamentos">Medicamentos</option>
                  <option value="Vacunas">Vacunas</option>
                  <option value="Transporte">Transporte</option>
                  <option value="Sueldos">Sueldos</option>
                  <option value="Servicios">Servicios</option>
                  <option value="Otros">Otros</option>
                </select>
              </Field>
              <Field label="Descripción">
                <input name="otro_gasto_desc" placeholder="Ej.: Transporte, beneficio, etc." />
              </Field>
            </div>
            <div className="form-row">
              <Field label="Monto">
                <input type="number" step="0.01" min="0" name="otro_gasto_monto" placeholder="0.00" />
              </Field>
              <Field label="Moneda">
                <select name="otro_gasto_moneda" defaultValue="USD">
                  <option value="USD">USD ($)</option>
                  <option value="Bs">Bolívares (Bs)</option>
                </select>
              </Field>
            </div>
          </div>
          {(faltaAlimentoEnEngorde || faltaVacunaEnEngorde) && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', margin: '8px 0', color: '#b45309' }}>
              <input type="checkbox" name="forzar_cierre" />
              Confirmar cierre sin {faltaAlimentoEnEngorde && faltaVacunaEnEngorde ? 'consumos de alimento ni vacunas' : faltaAlimentoEnEngorde ? 'consumos de alimento' : 'vacunas'} asignados
            </label>
          )}
          {errorForm && <div className="alert alert-error">{errorForm}</div>}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '8px' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAccion(null)}>Cancelar</button>
            <button type="submit" className="btn btn-danger btn-sm">Confirmar Cierre</button>
          </div>
        </form>
      )}

      {accion === 'editar_mov' && movEditando && (
        <form onSubmit={guardarEdicionMovimiento} className="card" style={{ padding: '14px', marginBottom: '14px', background: 'var(--surface-secondary)' }}>
          <strong style={{ display: 'block', marginBottom: '10px' }}>Corregir Movimiento ({MOV_LABEL[movEditando.tipo] || movEditando.tipo})</strong>
          <div className="form-row">
            <Field label="Fecha">
              <input type="date" name="fecha" defaultValue={movEditando.fecha} max={hoyISO()} required />
            </Field>
            <Field label="Cantidad">
              <input type="number" name="cantidad" min="1" defaultValue={movEditando.cantidad} required />
            </Field>
          </div>
          <Field label="Causa / Descripción">
            <input name="causa" defaultValue={movEditando.causa || ''} />
          </Field>
          <Field label="Observaciones">
            <input name="observaciones" defaultValue={movEditando.observaciones || ''} />
          </Field>
          {errorForm && <div className="alert alert-error">{errorForm}</div>}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '8px' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setAccion(null); setMovEditando(null) }}>Cancelar</button>
            <button type="submit" className="btn btn-primary btn-sm">Guardar Corrección</button>
          </div>
        </form>
      )}

      {/* Sub-tabs de la ficha */}
      <div className="tabs" style={{ marginBottom: '12px' }}>
        <button className={`tab-btn ${subTab === 'resumen' ? 'active' : ''}`} onClick={() => setSubTab('resumen')}>
          Ficha y Finanzas
        </button>
        {lote.tipo_ave === 'engorde' && (
          <button className={`tab-btn ${subTab === 'engorde' ? 'active' : ''}`} onClick={() => setSubTab('engorde')}>
            Etapas y Beneficio ({engordeInfo.etapasLote.length})
          </button>
        )}
        {lote.tipo_ave === 'ponedora' && (
          <button className={`tab-btn ${subTab === 'ponedora' ? 'active' : ''}`} onClick={() => setSubTab('ponedora')}>
            Postura y Huevos ({prodsLote.length})
          </button>
        )}
        <button className={`tab-btn ${subTab === 'movimientos' ? 'active' : ''}`} onClick={() => setSubTab('movimientos')}>
          Movimientos ({movsLote.length})
        </button>
        <button className={`tab-btn ${subTab === 'pesajes' ? 'active' : ''}`} onClick={() => setSubTab('pesajes')}>
          Pesajes ({pesajesLote.length})
        </button>
        <button className={`tab-btn ${subTab === 'sanidad' ? 'active' : ''}`} onClick={() => setSubTab('sanidad')}>
          Sanidad y Alimento
        </button>
      </div>

      {subTab === 'resumen' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div className="card" style={{ padding: '12px' }}>
            <strong style={{ fontSize: '0.9rem' }}>Datos del Lote</strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', marginTop: '8px', fontSize: '0.82rem' }}>
              <div><span className="muted">Nacimiento:</span> {lote.fecha_nacimiento ? formatFecha(lote.fecha_nacimiento) : 'No registrada'}</div>
              <div><span className="muted">Ingreso:</span> {formatFecha(lote.fecha_ingreso)}</div>
              <div><span className="muted">Edad al ingreso:</span> {lote.edad_ingreso_dias ? `${lote.edad_ingreso_dias} días` : '-'}</div>
              <div><span className="muted">Proveedor:</span> {lote.proveedor || '-'}</div>
              <div><span className="muted">Costo compra:</span> {lote.costo_compra ? formatMoneda(lote.costo_compra, lote.moneda_compra || 'USD') : '-'}</div>
              {lote.tipo_ave === 'engorde' && (
                <div><span className="muted">Último peso prom.:</span> {ultimoPesaje ? `${ultimoPesaje.peso_promedio_kg} kg` : 'Sin pesajes'}</div>
              )}
              {lote.motivo_cierre && (
                <div><span className="muted">Cierre:</span> {formatFecha(lote.fecha_cierre)} · {lote.motivo_cierre}</div>
              )}
            </div>
            {lote.notas && (
              <div style={{ marginTop: '8px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                <FileText size={13} style={{ verticalAlign: 'middle' }} /> <strong>Notas:</strong> {lote.notas}
              </div>
            )}
            {lote.documento_url && (
              <div style={{ marginTop: '4px', fontSize: '0.8rem' }}>
                <strong>Documento:</strong> {lote.documento_url}
              </div>
            )}
          </div>

          <div className="card" style={{ padding: '12px' }}>
            <strong style={{ fontSize: '0.9rem' }}>Resumen Financiero del Lote</strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '8px', fontSize: '0.82rem' }}>
              <div>
                <div className="muted">USD ($)</div>
                <div>Ingresos: <strong style={{ color: '#047857' }}>{formatMoneda(fin.ingresos.USD, 'USD')}</strong></div>
                <div>Alimento consumido: {formatMoneda(fin.costoAlimento.USD, 'USD')} ({fin.kgConsumidos.toFixed(1)} kg)</div>
                <div>Otros gastos: {formatMoneda(fin.otrosGastos.USD, 'USD')}</div>
                <div>Resultado: <strong style={{ color: fin.resultado.USD >= 0 ? '#047857' : '#dc2626' }}>{formatMoneda(fin.resultado.USD, 'USD')}</strong></div>
              </div>
              <div>
                <div className="muted">Bolívares (Bs)</div>
                <div>Ingresos: <strong style={{ color: '#047857' }}>{formatMoneda(fin.ingresos.Bs, 'Bs')}</strong></div>
                <div>Alimento consumido: {formatMoneda(fin.costoAlimento.Bs, 'Bs')}</div>
                <div>Otros gastos: {formatMoneda(fin.otrosGastos.Bs, 'Bs')}</div>
                <div>Resultado: <strong style={{ color: fin.resultado.Bs >= 0 ? '#047857' : '#dc2626' }}>{formatMoneda(fin.resultado.Bs, 'Bs')}</strong></div>
              </div>
            </div>
            {preventaKg > 0 && (
              <div style={{ marginTop: '10px', padding: '10px', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.35)', fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ color: '#b45309' }}>Inventario en Preventa ({preventaKg.toFixed(2)} kg por vender):</strong>
                  {esAdmin && (
                    <button type="button" className="btn btn-danger btn-sm" onClick={revertirPreventaLote}>
                      <RotateCcw size={12} /> Revertir preventa
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '4px' }}>
                  {preventaValor.USD > 0 && (
                    <span>
                      Valor preventa: <strong>{formatMoneda(preventaValor.USD, 'USD')}</strong> · Balance proyectado con preventa:{' '}
                      <strong style={{ color: (fin.resultado.USD + preventaValor.USD) >= 0 ? '#047857' : '#dc2626' }}>
                        {formatMoneda(fin.resultado.USD + preventaValor.USD, 'USD')}
                      </strong>
                    </span>
                  )}
                  {preventaValor.Bs > 0 && (
                    <span>
                      Valor preventa: <strong>{formatMoneda(preventaValor.Bs, 'Bs')}</strong> · Balance proyectado con preventa:{' '}
                      <strong style={{ color: (fin.resultado.Bs + preventaValor.Bs) >= 0 ? '#047857' : '#dc2626' }}>
                        {formatMoneda(fin.resultado.Bs + preventaValor.Bs, 'Bs')}
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            )}
            {!tieneGastoCompraAves && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const fd = Object.fromEntries(new FormData(e.target).entries())
                  const monto = Number(fd.monto)
                  if (!monto || monto <= 0) return
                  registrarCostoAvesEnFinanzas(monto, fd.moneda || 'USD')
                  onNotify('✓ Costo de compra de aves reflejado en finanzas')
                  onSaved()
                }}
                style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: '8px', alignItems: 'flex-end', flexWrap: 'wrap' }}
              >
                <Field label="Reflejar costo de compra de las aves">
                  <input type="number" step="0.01" min="0.01" name="monto" defaultValue={lote.costo_compra || ''} placeholder="Ej.: 120.00" required />
                </Field>
                <Field label="Moneda">
                  <select name="moneda" defaultValue={lote.moneda_compra || 'USD'}>
                    <option value="USD">USD ($)</option>
                    <option value="Bs">Bs</option>
                  </select>
                </Field>
                <button type="submit" className="btn btn-primary btn-sm" style={{ marginBottom: '2px' }}>
                  Reflejar en Finanzas
                </button>
              </form>
            )}
            {esAdmin && (fin.gastosTotales.USD > 0 || fin.gastosTotales.Bs > 0) && (
              <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-danger btn-sm" onClick={revertirTodosGastosLote}>
                  <RotateCcw size={13} /> Revertir todos los gastos del lote
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'engorde' && lote.tipo_ave === 'engorde' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Recordatorio de beneficio si aplica */}
          {engordeInfo.metaPesoAlcanzada && (
            <div className="alert alert-warning" style={{ alignItems: 'center' }}>
              <Bell size={16} />
              <span style={{ fontSize: '0.82rem' }}>
                <strong>Recordatorio de beneficio:</strong> El último pesaje ({engordeInfo.ultimoPesaje.peso_promedio_kg} kg) alcanzó la meta configurada ({lote.meta_peso_kg} kg).
              </span>
            </div>
          )}

          {/* Resumen rápido de engorde */}
          <div className="card" style={{ padding: '12px', fontSize: '0.82rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' }}>
              <div>
                <span className="muted">Etapa actual:</span>{' '}
                <strong>{engordeInfo.etapaActual ? `${engordeInfo.etapaActual.nombre} (${engordeInfo.etapaActual.tipo_alimento})` : 'Sin etapa activa'}</strong>
              </div>
              <div>
                <span className="muted">Próx. cambio alimento:</span>{' '}
                <strong>{engordeInfo.fechaProximoCambio ? formatFecha(engordeInfo.fechaProximoCambio) : 'No programado'}</strong>
              </div>
              <div>
                <span className="muted">Alimento consumido:</span>{' '}
                <strong>{fin.kgConsumidos.toFixed(1)} kg</strong>
              </div>
              <div>
                <span className="muted">Saldo disponible almacén:</span>{' '}
                <strong>{alimentoSaldoKg.toLocaleString('es-CO')} kg</strong>
                {engordeInfo.etapaActual?.consumo_estimado_kg ? (
                  <span className="muted"> (Plan etapa: {engordeInfo.etapaActual.consumo_estimado_kg} kg)</span>
                ) : null}
              </div>
              <div>
                <span className="muted">Fecha prevista beneficio:</span>{' '}
                <strong>{lote.fecha_beneficio_estimada ? formatFecha(lote.fecha_beneficio_estimada) : 'Sin definir'}</strong>
              </div>
            </div>
          </div>

          {/* Configuración editable de beneficio */}
          <form onSubmit={guardarMetaBeneficio} className="card" style={{ padding: '12px' }}>
            <strong style={{ fontSize: '0.88rem', display: 'block', marginBottom: '8px' }}>Meta y Fecha Estimada de Beneficio</strong>
            <div className="form-row">
              <Field label="Fecha estimada de beneficio">
                <input type="date" name="fecha_beneficio_estimada" defaultValue={lote.fecha_beneficio_estimada || ''} />
              </Field>
              <Field label="Meta de peso promedio (kg)">
                <input type="number" step="0.01" min="0" name="meta_peso_kg" defaultValue={lote.meta_peso_kg ?? ''} placeholder="Ej.: 2.40" />
              </Field>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-outline btn-sm">Guardar Meta</button>
            </div>
          </form>

          {/* Etapas de alimentación configurables */}
          <div className="card" style={{ padding: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <strong style={{ fontSize: '0.88rem' }}>Etapas de Alimentación del Lote</strong>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => { setEtapaEditando({}); setErrorForm(''); setAccion('etapa') }}
              >
                <Plus size={13} /> Nueva Etapa
              </button>
            </div>

            {accion === 'etapa' && etapaEditando && (
              <form onSubmit={guardarEtapa} className="card" style={{ padding: '12px', marginBottom: '10px', background: 'var(--surface-secondary)' }}>
                <strong style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem' }}>
                  {etapaEditando.id ? 'Editar Etapa' : 'Agregar Etapa de Alimento'}
                </strong>
                <div className="form-row">
                  <Field label="Nombre de etapa">
                    <input name="nombre" defaultValue={etapaEditando.nombre || ''} placeholder="Ej.: Pre-inicio / Crecimiento" required />
                  </Field>
                  <Field label="Tipo de alimento">
                    <input name="tipo_alimento" defaultValue={etapaEditando.tipo_alimento || ''} placeholder="Ej.: Iniciador 22%" required />
                  </Field>
                </div>
                <div className="form-row">
                  <Field label="Edad inicio (días)" hint="Opcional si usa fechas">
                    <input type="number" min="0" name="edad_inicio_dias" defaultValue={etapaEditando.edad_inicio_dias ?? ''} placeholder="0" />
                  </Field>
                  <Field label="Edad fin (días)">
                    <input type="number" min="0" name="edad_fin_dias" defaultValue={etapaEditando.edad_fin_dias ?? ''} placeholder="14" />
                  </Field>
                  <Field label="Consumo plan (kg)" hint="Opcional">
                    <input type="number" step="0.1" min="0" name="consumo_estimado_kg" defaultValue={etapaEditando.consumo_estimado_kg ?? ''} />
                  </Field>
                </div>
                <div className="form-row">
                  <Field label="Fecha inicio (opcional)" hint="Sobrescribe cálculo por edad">
                    <input type="date" name="fecha_inicio" defaultValue={etapaEditando.fecha_inicio || ''} />
                  </Field>
                  <Field label="Fecha fin (opcional)">
                    <input type="date" name="fecha_fin" defaultValue={etapaEditando.fecha_fin || ''} />
                  </Field>
                </div>
                {errorForm && <div className="alert alert-error">{errorForm}</div>}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => { setAccion(null); setEtapaEditando(null) }}>Cancelar</button>
                  <button type="submit" className="btn btn-primary btn-sm">Guardar Etapa</button>
                </div>
              </form>
            )}

            {engordeInfo.etapasLote.length === 0 ? (
              <EmptyState>No hay etapas configuradas para este lote.</EmptyState>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {engordeInfo.etapasLote.map((et) => {
                  const esActual = engordeInfo.etapaActual?.id === et.id
                  return (
                    <div key={et.id} className="card" style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderColor: esActual ? 'var(--primary)' : undefined }}>
                      <div>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <strong style={{ fontSize: '0.85rem' }}>{et.nombre}</strong>
                          <Badge tone={esActual ? 'green' : 'gray'}>{et.tipo_alimento}</Badge>
                          {esActual && <Badge tone="blue">Actual</Badge>}
                        </div>
                        <div className="muted" style={{ fontSize: '0.76rem' }}>
                          {et.inicio && et.fin ? `${formatFecha(et.inicio)} al ${formatFecha(et.fin)}` : 'Sin fechas'}
                          {et.edad_inicio_dias != null && et.edad_fin_dias != null ? ` · Días ${et.edad_inicio_dias}-${et.edad_fin_dias}` : ''}
                          {et.consumo_estimado_kg ? ` · Plan: ${et.consumo_estimado_kg} kg` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button className="btn btn-outline btn-sm" onClick={() => { setEtapaEditando(et); setErrorForm(''); setAccion('etapa') }}>
                          <Edit2 size={12} />
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => eliminarEtapa(et)}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'ponedora' && lote.tipo_ave === 'ponedora' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div className="card" style={{ padding: '12px', fontSize: '0.82rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
              <div><span className="muted">Recolectados:</span> <strong>{huevosRecolectadosLote.toLocaleString('es-CO')} u.</strong></div>
              <div><span className="muted">Aptos:</span> <strong style={{ color: '#047857' }}>{huevosAptosLote.toLocaleString('es-CO')} u.</strong></div>
              <div><span className="muted">Vendidos (lote):</span> <strong>{huevosVendidosLote.toLocaleString('es-CO')} u.</strong></div>
              <div><span className="muted">Rotos/Desc./Uso:</span> <strong>{huevosOtrasSalidasLote.toLocaleString('es-CO')} u.</strong></div>
              <div><span className="muted">Disponible lote:</span> <strong style={{ color: '#2563eb' }}>{huevosDisponiblesLote.toLocaleString('es-CO')} u.</strong></div>
              <div><span className="muted">Alimento consumido:</span> <strong>{fin.kgConsumidos.toFixed(1)} kg</strong></div>
            </div>
          </div>

          {prodsLote.length === 0 ? (
            <EmptyState>No hay recolecciones de huevos registradas para este lote.</EmptyState>
          ) : (
            prodsLote.slice(0, 30).map((p) => (
              <div key={p.id} className="card" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem' }}>
                <div>
                  <strong>{formatFecha(p.fecha)}</strong> · {p.turno || 'jornada'}
                  {p.observaciones && <div className="muted" style={{ fontSize: '0.76rem' }}>{p.observaciones}</div>}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <strong>{p.total_huevos} huevos</strong>
                  <div className="muted" style={{ fontSize: '0.75rem' }}>
                    Aptos: {p.aptos} · Rotos: {p.rotos} · Sucios: {p.sucios}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'movimientos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {movsLote.length === 0 ? (
            <EmptyState>No hay movimientos registrados para este lote.</EmptyState>
          ) : (
            movsLote.map((m) => (
              <div key={m.id} className="card" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <Badge tone={MOV_TONE[m.tipo] || 'gray'}>{MOV_LABEL[m.tipo] || m.tipo}</Badge>
                    <strong style={{ fontSize: '0.85rem' }}>{formatFecha(m.fecha)}</strong>
                    <span style={{ fontSize: '0.82rem' }}>· {m.cantidad} aves</span>
                  </div>
                  <div className="muted" style={{ fontSize: '0.78rem', marginTop: '2px' }}>
                    {m.causa} {m.observaciones ? `— ${m.observaciones}` : ''}
                  </div>
                </div>
                {esAdmin && m.tipo !== 'ingreso' && (
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => { setMovEditando(m); setErrorForm(''); setAccion('editar_mov') }}
                      title="Corregir movimiento"
                    >
                      <Edit2 size={12} />
                    </button>
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() => eliminarMovimiento(m)}
                      title="Eliminar movimiento"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'pesajes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {pesajesLote.length === 0 ? (
            <EmptyState>No hay pesajes registrados para este lote.</EmptyState>
          ) : (
            pesajesLote.map((p, idx) => {
              const anterior = pesajesLote[idx + 1]
              const diff = anterior ? (Number(p.peso_promedio_kg) - Number(anterior.peso_promedio_kg)).toFixed(3) : null
              return (
                <div key={p.id} className="card" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{formatFecha(p.fecha)}</strong>
                    <span className="muted" style={{ fontSize: '0.78rem', marginLeft: '8px' }}>
                      {p.aves_pesadas} aves pesadas · {p.edad_dias != null ? `Edad: ${p.edad_dias} d` : ''}
                    </span>
                    {p.observaciones && <div className="muted" style={{ fontSize: '0.76rem' }}>{p.observaciones}</div>}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong style={{ fontSize: '1rem', color: '#047857' }}>{Number(p.peso_promedio_kg).toFixed(3)} kg</strong>
                    {diff !== null && (
                      <div style={{ fontSize: '0.74rem', color: Number(diff) >= 0 ? '#047857' : '#dc2626' }}>
                        {Number(diff) >= 0 ? `+${diff}` : diff} kg
                      </div>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {subTab === 'sanidad' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div>
            <strong style={{ fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
              <Syringe size={14} /> Vacunas y Tratamientos ({vacunasLote.length})
            </strong>
            {vacunasLote.length === 0 ? (
              <p className="muted" style={{ fontSize: '0.8rem' }}>
                Sin vacunas asociadas directamente a este lote. <Link to="/vacunacion">Ir a Vacunación</Link>
              </p>
            ) : (
              vacunasLote.map((v) => (
                <div key={v.id} className="card" style={{ padding: '8px 12px', marginBottom: '6px', fontSize: '0.8rem' }}>
                  <strong>{v.vacuna_nombre}</strong> · {formatFecha(v.fecha_aplicacion)} · {v.via_administracion}
                </div>
              ))
            )}
          </div>
          <div>
            <strong style={{ fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
              <Package size={14} /> Alimento Consumido ({consumosLote.length})
            </strong>
            {consumosLote.length === 0 ? (
              <p className="muted" style={{ fontSize: '0.8rem' }}>Sin consumos de alimento registrados aún.</p>
            ) : (
              consumosLote.map((c) => (
                <div key={c.id} className="card" style={{ padding: '8px 12px', marginBottom: '6px', fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between' }}>
                  <span>{formatFecha(c.fecha)} · {insumoById[c.insumo_id]?.nombre || 'Alimento'}</span>
                  <strong>{c.cantidad_kg} kg ({formatMoneda(c.costo_total, c.moneda || 'USD')})</strong>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'engorde' && lote.tipo_ave === 'engorde' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Recordatorio de beneficio si aplica */}
          {engordeInfo.metaPesoAlcanzada && (
            <div className="alert alert-warning" style={{ alignItems: 'center' }}>
              <Bell size={16} />
              <span style={{ fontSize: '0.82rem' }}>
                <strong>Recordatorio de beneficio:</strong> El último pesaje ({engordeInfo.ultimoPesaje.peso_promedio_kg} kg) alcanzó la meta configurada ({lote.meta_peso_kg} kg).
              </span>
            </div>
          )}

          {/* Resumen rápido de engorde */}
          <div className="card" style={{ padding: '12px', fontSize: '0.82rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' }}>
              <div>
                <span className="muted">Etapa actual:</span>{' '}
                <strong>{engordeInfo.etapaActual ? `${engordeInfo.etapaActual.nombre} (${engordeInfo.etapaActual.tipo_alimento})` : 'Sin etapa activa'}</strong>
              </div>
              <div>
                <span className="muted">Próx. cambio alimento:</span>{' '}
                <strong>{engordeInfo.fechaProximoCambio ? formatFecha(engordeInfo.fechaProximoCambio) : 'No programado'}</strong>
              </div>
              <div>
                <span className="muted">Alimento consumido:</span>{' '}
                <strong>{fin.kgConsumidos.toFixed(1)} kg</strong>
              </div>
              <div>
                <span className="muted">Saldo disponible almacén:</span>{' '}
                <strong>{alimentoSaldoKg.toLocaleString('es-CO')} kg</strong>
                {engordeInfo.etapaActual?.consumo_estimado_kg ? (
                  <span className="muted"> (Plan etapa: {engordeInfo.etapaActual.consumo_estimado_kg} kg)</span>
                ) : null}
              </div>
              <div>
                <span className="muted">Fecha prevista beneficio:</span>{' '}
                <strong>{lote.fecha_beneficio_estimada ? formatFecha(lote.fecha_beneficio_estimada) : 'Sin definir'}</strong>
              </div>
            </div>
          </div>

          {/* Configuración editable de beneficio */}
          <form onSubmit={guardarMetaBeneficio} className="card" style={{ padding: '12px' }}>
            <strong style={{ fontSize: '0.88rem', display: 'block', marginBottom: '8px' }}>Meta y Fecha Estimada de Beneficio</strong>
            <div className="form-row">
              <Field label="Fecha estimada de beneficio">
                <input type="date" name="fecha_beneficio_estimada" defaultValue={lote.fecha_beneficio_estimada || ''} />
              </Field>
              <Field label="Meta de peso promedio (kg)">
                <input type="number" step="0.01" min="0" name="meta_peso_kg" defaultValue={lote.meta_peso_kg ?? ''} placeholder="Ej.: 2.40" />
              </Field>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-outline btn-sm">Guardar Meta</button>
            </div>
          </form>

          {/* Etapas de alimentación configurables */}
          <div className="card" style={{ padding: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <strong style={{ fontSize: '0.88rem' }}>Etapas de Alimentación del Lote</strong>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => { setEtapaEditando({}); setErrorForm(''); setAccion('etapa') }}
              >
                <Plus size={13} /> Nueva Etapa
              </button>
            </div>

            {accion === 'etapa' && etapaEditando && (
              <form onSubmit={guardarEtapa} className="card" style={{ padding: '12px', marginBottom: '10px', background: 'var(--surface-secondary)' }}>
                <strong style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem' }}>
                  {etapaEditando.id ? 'Editar Etapa' : 'Agregar Etapa de Alimento'}
                </strong>
                <div className="form-row">
                  <Field label="Nombre de etapa">
                    <input name="nombre" defaultValue={etapaEditando.nombre || ''} placeholder="Ej.: Pre-inicio / Crecimiento" required />
                  </Field>
                  <Field label="Tipo de alimento">
                    <input name="tipo_alimento" defaultValue={etapaEditando.tipo_alimento || ''} placeholder="Ej.: Iniciador 22%" required />
                  </Field>
                </div>
                <div className="form-row">
                  <Field label="Edad inicio (días)" hint="Opcional si usa fechas">
                    <input type="number" min="0" name="edad_inicio_dias" defaultValue={etapaEditando.edad_inicio_dias ?? ''} placeholder="0" />
                  </Field>
                  <Field label="Edad fin (días)">
                    <input type="number" min="0" name="edad_fin_dias" defaultValue={etapaEditando.edad_fin_dias ?? ''} placeholder="14" />
                  </Field>
                  <Field label="Consumo plan (kg)" hint="Opcional">
                    <input type="number" step="0.1" min="0" name="consumo_estimado_kg" defaultValue={etapaEditando.consumo_estimado_kg ?? ''} />
                  </Field>
                </div>
                <div className="form-row">
                  <Field label="Fecha inicio (opcional)" hint="Sobrescribe cálculo por edad">
                    <input type="date" name="fecha_inicio" defaultValue={etapaEditando.fecha_inicio || ''} />
                  </Field>
                  <Field label="Fecha fin (opcional)">
                    <input type="date" name="fecha_fin" defaultValue={etapaEditando.fecha_fin || ''} />
                  </Field>
                </div>
                {errorForm && <div className="alert alert-error">{errorForm}</div>}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => { setAccion(null); setEtapaEditando(null) }}>Cancelar</button>
                  <button type="submit" className="btn btn-primary btn-sm">Guardar Etapa</button>
                </div>
              </form>
            )}

            {engordeInfo.etapasLote.length === 0 ? (
              <EmptyState>No hay etapas configuradas para este lote.</EmptyState>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {engordeInfo.etapasLote.map((et) => {
                  const esActual = engordeInfo.etapaActual?.id === et.id
                  return (
                    <div key={et.id} className="card" style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderColor: esActual ? 'var(--primary)' : undefined }}>
                      <div>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <strong style={{ fontSize: '0.85rem' }}>{et.nombre}</strong>
                          <Badge tone={esActual ? 'green' : 'gray'}>{et.tipo_alimento}</Badge>
                          {esActual && <Badge tone="blue">Actual</Badge>}
                        </div>
                        <div className="muted" style={{ fontSize: '0.76rem' }}>
                          {et.inicio && et.fin ? `${formatFecha(et.inicio)} al ${formatFecha(et.fin)}` : 'Sin fechas'}
                          {et.edad_inicio_dias != null && et.edad_fin_dias != null ? ` · Días ${et.edad_inicio_dias}-${et.edad_fin_dias}` : ''}
                          {et.consumo_estimado_kg ? ` · Plan: ${et.consumo_estimado_kg} kg` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button className="btn btn-outline btn-sm" onClick={() => { setEtapaEditando(et); setErrorForm(''); setAccion('etapa') }}>
                          <Edit2 size={12} />
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => eliminarEtapa(et)}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
