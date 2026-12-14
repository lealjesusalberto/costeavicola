import { useMemo, useState, useEffect } from 'react'
import { getDb, getConfig, insert, update, remove, registrarAuditoria } from '../services/db'
import { getTasaActiva } from '../services/tasas'
import { useAuth } from '../context/AuthContext'
import { PageHeader, Modal, Field, Badge, EmptyState, StatCard, Toast } from '../components/ui'
import { hoyISO, formatFecha, formatMoneda } from '../utils/format'
import { costoPorUnidadBase, resumenFinancieroLote } from '../utils/avicola'
import {
  Package,
  Plus,
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Edit2,
  Trash2,
  SlidersHorizontal,
  DollarSign,
  Egg
} from 'lucide-react'

const CATEGORIAS = [
  { id: 'alimento', label: 'Alimento' },
  { id: 'pollo_beneficiado', label: 'Pollo Beneficiado (Preventa)' },
  { id: 'medicamento', label: 'Medicamento' },
  { id: 'vacuna', label: 'Vacuna' },
  { id: 'cartones', label: 'Cartones' },
  { id: 'otro', label: 'Otros insumos' }
]

const MOV_TIPOS = {
  compra: { label: 'Entrada por compra', tone: 'green' },
  consumo: { label: 'Consumo en lote', tone: 'blue' },
  consumo_interno: { label: 'Consumo interno (sin pago)', tone: 'purple' },
  beneficio_entrada: { label: 'Entrada por beneficio (Preventa)', tone: 'blue' },
  venta_inventario: { label: 'Venta de pollo beneficiado', tone: 'green' },
  merma: { label: 'Merma / Ajuste', tone: 'orange' },
  transferencia: { label: 'Transferencia', tone: 'purple' }
}

export default function Insumos() {
  const { user, esAdmin } = useAuth()
  const [version, setVersion] = useState(0)
  const data = useMemo(() => getDb(), [version])

  const [tab, setTab] = useState('productos')
  const [fCat, setFCat] = useState('')
  const [modalProd, setModalProd] = useState(null)
  const [prodPresKg, setProdPresKg] = useState(40)
  const [prodExistencia, setProdExistencia] = useState(0)
  const [modalMov, setModalMov] = useState(null) // { tipo, insumo_id? }
  const [movPreview, setMovPreview] = useState({ insumo_id: '', cantidad: '', usar_sacos: false, costo_unitario: '', precio_es: 'presentacion', moneda: 'USD' })
  const [modalVentaPollo, setModalVentaPollo] = useState(null)
  const [modalAjusteHuevos, setModalAjusteHuevos] = useState(false)
  const [ajusteHuevosForm, setAjusteHuevosForm] = useState({
    tipo: 'restar',
    presentacion: 'unidades',
    cantidad: '',
    fecha: hoyISO(),
    motivo: ''
  })
  const [ventaForm, setVentaForm] = useState({
    fecha: hoyISO(),
    kg: '',
    precio_kg: '',
    moneda: 'USD',
    fuenteTasa: 'bcv',
    monto_usd: '',
    monto_bs: '',
    observaciones: ''
  })
  const [errorForm, setErrorForm] = useState('')
  const config = getConfig()
  const tasaActiva = getTasaActiva(config)

  const totalAptosHuevos = (data.produccion || []).reduce((s, p) => s + (Number(p.aptos) || 0), 0)
  const totalSalidasHuevos = (data.movimientos_huevos || []).reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
  const huevosDisponibles = Math.max(0, totalAptosHuevos - totalSalidasHuevos)
  const huevosCartones = Math.floor(huevosDisponibles / 30)
  const huevosSueltos = huevosDisponibles % 30

  function abrirModalProd(item = {}) {
    setErrorForm('')
    setProdPresKg(item.presentacion_kg ?? 40)
    setProdExistencia(item.existencia_actual ?? 0)
    setModalProd(item)
  }

  function abrirModalMov(init) {
    setErrorForm('')
    setConfirmarNegativo(false)
    const prod = init.insumo_id ? insumoById[init.insumo_id] : null
    const usarSacosDefault = !init.id && init.tipo === 'compra' && Number(prod?.presentacion_kg) > 0
    setMovPreview({
      insumo_id: init.insumo_id || '',
      cantidad: init.cantidad ?? '',
      usar_sacos: usarSacosDefault,
      costo_unitario: '',
      precio_es: prod?.costo_por || 'presentacion',
      moneda: init.moneda || prod?.moneda || 'USD'
    })
    setModalMov(init)
  }

  function obtenerTasaVenta(fuente) {
    if (fuente === 'usdt') return Number(config.tasa_usdt_binance || config.tasa_paralelo) || 0
    return Number(config.tasa_bcv) || tasaActiva.valor || 0
  }

  function abrirVentaPollo(item) {
    const kgInit = Number(item.existencia_actual) || 0
    const precioInit = Number(item.precio_venta_kg || item.costo_compra) || 0
    const monInit = item.moneda || 'USD'
    const fuenteInit = config.tasa_fuente_activa === 'usdt' ? 'usdt' : 'bcv'
    const tasa = obtenerTasaVenta(fuenteInit)
    const totalUSD = kgInit * precioInit
    const totalBs = tasa > 0 ? totalUSD * tasa : 0
    setErrorForm('')
    setConfirmarNegativo(false)
    setVentaForm({
      fecha: hoyISO(),
      kg: String(kgInit),
      precio_kg: String(precioInit),
      moneda: monInit,
      fuenteTasa: fuenteInit,
      monto_usd: totalUSD.toFixed(2),
      monto_bs: tasa > 0 ? totalBs.toFixed(2) : '',
      observaciones: ''
    })
    setModalVentaPollo(item)
  }

  function actualizarVentaCampo(campo, valor) {
    setVentaForm((prev) => {
      const next = { ...prev, [campo]: valor }
      const kgNum = Number(next.kg) || 0
      const precioNum = Number(next.precio_kg) || 0
      const tasa = obtenerTasaVenta(next.fuenteTasa)

      if (campo === 'kg' || campo === 'precio_kg' || campo === 'fuenteTasa') {
        const baseUSD = kgNum * precioNum
        next.monto_usd = baseUSD.toFixed(2)
        next.monto_bs = tasa > 0 ? (baseUSD * tasa).toFixed(2) : ''
      } else if (campo === 'monto_usd') {
        const usd = Number(valor) || 0
        next.monto_bs = tasa > 0 && valor !== '' ? (usd * tasa).toFixed(2) : ''
        if (kgNum > 0) next.precio_kg = (usd / kgNum).toFixed(2)
      } else if (campo === 'monto_bs') {
        const bs = Number(valor) || 0
        const usd = tasa > 0 ? bs / tasa : 0
        next.monto_usd = tasa > 0 && valor !== '' ? usd.toFixed(2) : ''
        if (kgNum > 0 && tasa > 0) next.precio_kg = (usd / kgNum).toFixed(2)
      }
      return next
    })
  }
  const [toastMsg, setToastMsg] = useState('')
  const [confirmarNegativo, setConfirmarNegativo] = useState(false)

  const bump = () => setVersion((v) => v + 1)

  useEffect(() => {
    const handleSync = () => bump()
    window.addEventListener('avicola_db_synced', handleSync)
    window.addEventListener('storage', handleSync)
    return () => {
      window.removeEventListener('avicola_db_synced', handleSync)
      window.removeEventListener('storage', handleSync)
    }
  }, [])

  const insumos = data.insumos || []
  const movimientos = [...(data.movimientos_insumos || [])].sort(
    (a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.created_at || '').localeCompare(a.created_at || '')
  )
  const insumoById = Object.fromEntries(insumos.map((i) => [i.id, i]))
  const loteById = Object.fromEntries((data.lotes || []).map((l) => [l.id, l]))

  const insumosFiltrados = insumos.filter((i) => !fCat || i.categoria === fCat)
  const bajosStock = insumos.filter((i) => Number(i.existencia_actual) <= Number(i.stock_minimo || 0))
  const totalKgAlimento = insumos
    .filter((i) => i.categoria === 'alimento')
    .reduce((s, i) => s + (Number(i.existencia_actual) || 0), 0)

  function formatExistencia(item) {
    const cant = Number(item.existencia_actual) || 0
    const pres = Number(item.presentacion_kg) || 0
    if (item.categoria === 'alimento' && pres > 0) {
      const sacos = (cant / pres).toFixed(2)
      return `${cant.toLocaleString('es-CO')} ${item.unidad || 'kg'} (${sacos} sacos de ${pres} kg)`
    }
    return `${cant.toLocaleString('es-CO')} ${item.unidad || 'u.'}`
  }

  function guardarProducto(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    if (!f.nombre.trim()) return setErrorForm('El nombre es obligatorio.')

    const datos = {
      nombre: f.nombre.trim(),
      categoria: f.categoria,
      unidad: f.unidad.trim() || (f.categoria === 'alimento' ? 'kg' : 'unidad'),
      presentacion_kg: f.presentacion_kg ? Number(f.presentacion_kg) : 0,
      existencia_actual: Number(f.existencia_actual) || 0,
      stock_minimo: Number(f.stock_minimo) || 0,
      costo_compra: Number(f.costo_compra) || 0,
      costo_por: f.costo_por || 'presentacion',
      moneda: f.moneda || 'USD',
      proveedor: f.proveedor?.trim() || ''
    }

    if (modalProd?.id) {
      if (Number(modalProd.existencia_actual) !== datos.existencia_actual) {
        registrarAuditoria({
          entidad: 'insumos',
          entidad_id: modalProd.id,
          accion: 'ajuste_inventario',
          detalle: `Edición manual de existencia en ${datos.nombre}`,
          anterior: { existencia_actual: modalProd.existencia_actual },
          nuevo: { existencia_actual: datos.existencia_actual },
          usuario_id: user?.id
        })
      }
      update('insumos', modalProd.id, datos)
      setToastMsg('✓ Producto actualizado')
    } else {
      insert('insumos', datos)
      setToastMsg('✓ Producto agregado al inventario')
    }
    setModalProd(null)
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

  function eliminarProducto(item) {
    if (!confirm(`¿Eliminar "${item.nombre}" del inventario?`)) return
    remove('insumos', item.id)
    setToastMsg('Producto eliminado')
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

  function guardarMovimiento(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    const prod = insumoById[f.insumo_id]
    if (!prod) return setErrorForm('Selecciona un producto.')
    if (f.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    const tipo = f.tipo
    let cantidad = Number(f.cantidad) || 0
    if (f.usar_sacos === 'on' && Number(prod.presentacion_kg) > 0) {
      cantidad = cantidad * Number(prod.presentacion_kg)
    }

    if (cantidad <= 0 && tipo !== 'merma') {
      return setErrorForm('La cantidad debe ser mayor a 0.')
    }
    if (tipo === 'merma' && cantidad === 0) {
      return setErrorForm('Indica la cantidad del ajuste o merma.')
    }
    if (tipo === 'consumo' && !f.lote_id) {
      return setErrorForm('Selecciona el lote que consume este insumo.')
    }
    if (tipo === 'merma' && !f.motivo?.trim()) {
      return setErrorForm('El motivo es obligatorio para mermas o ajustes.')
    }

    const actual = Number(prod.existencia_actual) || 0
    const deltaSigno = (t, dir) => (t === 'compra' || (t === 'merma' && dir === 'entrada') ? 1 : -1)

    let nuevaExistencia = actual
    if (modalMov?.id) {
      // Revertir efecto anterior y aplicar el nuevo
      const prevEfecto = Number(modalMov.cantidad) * deltaSigno(modalMov.tipo, modalMov.direccion_ajuste)
      const nuevoEfecto = cantidad * deltaSigno(tipo, f.direccion_ajuste)
      nuevaExistencia = actual - prevEfecto + nuevoEfecto
    } else {
      nuevaExistencia = actual + cantidad * deltaSigno(tipo, f.direccion_ajuste)
    }

    if (nuevaExistencia < 0 && !confirmarNegativo) {
      setConfirmarNegativo(true)
      return setErrorForm(
        `Advertencia: este movimiento dejará el inventario en negativo (${nuevaExistencia.toFixed(2)} ${prod.unidad}). Presiona Guardar nuevamente si deseas continuar.`
      )
    }

    const costoBaseRef = costoPorUnidadBase(prod)
    const precioEs = f.precio_es || prod.costo_por || (prod.categoria === 'alimento' && Number(prod.presentacion_kg) > 0 ? 'presentacion' : 'unidad')
    let costoUnit = Number(f.costo_unitario) || 0
    if (costoUnit > 0 && precioEs === 'presentacion' && Number(prod.presentacion_kg) > 0) {
      costoUnit = costoUnit / Number(prod.presentacion_kg)
    } else if (!costoUnit) {
      costoUnit = costoBaseRef
    }
    if (tipo === 'consumo_interno') costoUnit = 0
    const costoTotal = tipo === 'consumo_interno' ? 0 : (Number(f.costo_total) || Number((cantidad * costoUnit).toFixed(2)))
    const moneda = f.moneda || prod.moneda || 'USD'

    if (modalMov?.id) {
      const cambios = {
        fecha: f.fecha,
        cantidad,
        cantidad_kg: prod.categoria === 'alimento' ? cantidad : 0,
        costo_unitario: costoUnit,
        costo_total: costoTotal,
        moneda,
        lote_id: f.lote_id || '',
        direccion_ajuste: f.direccion_ajuste || modalMov.direccion_ajuste || 'salida',
        motivo: f.motivo?.trim() || '',
        observaciones: f.observaciones?.trim() || ''
      }
      update('movimientos_insumos', modalMov.id, cambios)
      update('insumos', prod.id, { existencia_actual: Number(nuevaExistencia.toFixed(3)) })
      const finVinculada = (data.finanzas || []).find((fin) => fin.movimiento_insumo_id === modalMov.id)
      if (finVinculada) {
        update('finanzas', finVinculada.id, {
          monto: costoTotal,
          moneda,
          fecha: f.fecha,
          descripcion: `${modalMov.tipo === 'venta_inventario' ? 'Venta' : 'Compra inventario'}: ${prod.nombre} (${cantidad} ${prod.unidad})`
        })
      }
      registrarAuditoria({
        entidad: 'movimientos_insumos',
        entidad_id: modalMov.id,
        accion: 'correccion',
        detalle: `Corrección movimiento inventario (${prod.nombre}): ${modalMov.cantidad} -> ${cantidad} ${prod.unidad}`,
        anterior: { cantidad: modalMov.cantidad, fecha: modalMov.fecha, motivo: modalMov.motivo },
        nuevo: { cantidad, fecha: cambios.fecha, motivo: cambios.motivo },
        usuario_id: user?.id
      })
      setConfirmarNegativo(false)
      setModalMov(null)
      setToastMsg('✓ Movimiento corregido (guardado en historial)')
      bump()
      setTimeout(() => setToastMsg(''), 3500)
      return
    }

    const mov = insert('movimientos_insumos', {
      insumo_id: prod.id,
      tipo,
      fecha: f.fecha,
      cantidad,
      cantidad_kg: prod.categoria === 'alimento' ? cantidad : 0,
      costo_unitario: costoUnit,
      costo_total: costoTotal,
      moneda,
      lote_id: f.lote_id || '',
      direccion_ajuste: f.direccion_ajuste || 'salida',
      motivo: f.motivo?.trim() || '',
      observaciones: f.observaciones?.trim() || '',
      usuario_id: user?.id || 'u_admin'
    })

    update('insumos', prod.id, {
      existencia_actual: Number(nuevaExistencia.toFixed(3)),
      ...(tipo === 'compra' && Number(f.costo_unitario) > 0
        ? {
          costo_compra: Number(f.costo_unitario),
          costo_por: precioEs,
          moneda
        }
        : {})
    })

    if (tipo === 'merma') {
      registrarAuditoria({
        entidad: 'insumos',
        entidad_id: prod.id,
        accion: 'ajuste_inventario',
        detalle: `Merma/Ajuste en ${prod.nombre}: ${f.motivo.trim()}`,
        anterior: { existencia_actual: actual },
        nuevo: { existencia_actual: nuevaExistencia },
        usuario_id: user?.id
      })
    }

    // Compra de inventario: registrar salida de dinero marcada como compra de inventario (no costo directo de lote)
    if (tipo === 'compra' && costoTotal > 0 && f.registrar_finanzas === 'on') {
      insert('finanzas', {
        fecha: f.fecha,
        tipo: 'gasto',
        categoria: prod.categoria === 'alimento' ? 'Compra de alimento (Inventario)' : `Compra de ${prod.categoria}`,
        descripcion: `Compra inventario: ${prod.nombre} (${cantidad} ${prod.unidad})`,
        monto: costoTotal,
        moneda,
        linea: 'General',
        lote_id: '',
        es_compra_inventario: true,
        movimiento_insumo_id: mov.id,
        usuario_id: user?.id || 'u_admin'
      })
    }

    setConfirmarNegativo(false)
    setModalMov(null)
    setToastMsg('✓ Movimiento de inventario registrado')
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function abrirAjusteHuevos() {
    setErrorForm('')
    setConfirmarNegativo(false)
    setAjusteHuevosForm({
      tipo: 'restar',
      presentacion: 'unidades',
      cantidad: '',
      fecha: hoyISO(),
      motivo: ''
    })
    setModalAjusteHuevos(true)
  }

  function guardarAjusteHuevos(e) {
    e.preventDefault()
    const cantInput = Number(ajusteHuevosForm.cantidad)
    if (!cantInput || cantInput <= 0) return setErrorForm('Ingresa una cantidad mayor a 0.')
    if (!ajusteHuevosForm.motivo.trim()) return setErrorForm('El motivo del ajuste es obligatorio.')
    if (ajusteHuevosForm.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    const factor = ajusteHuevosForm.presentacion === 'carton' ? 30 : ajusteHuevosForm.presentacion === 'medio_carton' ? 15 : 1
    const unidades = Math.round(cantInput * factor)
    const esResta = ajusteHuevosForm.tipo === 'restar'

    if (esResta && unidades > huevosDisponibles && !confirmarNegativo) {
      setConfirmarNegativo(true)
      return setErrorForm(
        `Advertencia: este ajuste descontaría ${unidades} u., dejando el inventario por debajo de 0 (disponible actual: ${huevosDisponibles} u.). Vuelve a pulsar "Guardar Ajuste" para confirmar.`
      )
    }

    const cantidadMov = esResta ? unidades : -unidades
    const presLabel =
      ajusteHuevosForm.presentacion === 'carton'
        ? `${cantInput} cartón(es)`
        : ajusteHuevosForm.presentacion === 'medio_carton'
          ? `${cantInput} medio cartón(es)`
          : `${unidades} u.`

    const mov = insert('movimientos_huevos', {
      fecha: ajusteHuevosForm.fecha,
      tipo: esResta ? 'ajuste_resta' : 'ajuste_suma',
      cantidad: cantidadMov,
      presentacion: ajusteHuevosForm.presentacion,
      cantidad_presentacion: cantInput,
      observaciones: `Ajuste inventario (${esResta ? '-' : '+'}${presLabel}): ${ajusteHuevosForm.motivo.trim()}`,
      usuario_id: user?.id || 'u_admin'
    })

    registrarAuditoria({
      entidad: 'movimientos_huevos',
      entidad_id: mov.id,
      accion: 'ajuste_inventario_huevos',
      detalle: `Ajuste de huevos (${esResta ? '-' : '+'}${unidades} u.): ${ajusteHuevosForm.motivo.trim()}`,
      anterior: { huevos_disponibles: huevosDisponibles },
      nuevo: { huevos_disponibles: Math.max(0, huevosDisponibles - cantidadMov) },
      usuario_id: user?.id
    })

    setModalAjusteHuevos(false)
    setConfirmarNegativo(false)
    setToastMsg(`✓ Ajuste de huevos registrado (${esResta ? '-' : '+'}${unidades} u.)`)
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function guardarVentaPollo(e) {
    e.preventDefault()
    if (!modalVentaPollo) return
    const kgVender = Number(ventaForm.kg) || 0
    const precioKg = Number(ventaForm.precio_kg) || 0
    const moneda = ventaForm.moneda || 'USD'
    const montoTotal = moneda === 'Bs' ? (Number(ventaForm.monto_bs) || 0) : (Number(ventaForm.monto_usd) || 0)
    if (kgVender <= 0) return setErrorForm('Ingresa los kg a vender.')
    if (ventaForm.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    const actualKg = Number(modalVentaPollo.existencia_actual) || 0
    if (kgVender > actualKg && !confirmarNegativo) {
      setConfirmarNegativo(true)
      return setErrorForm(`Advertencia: estás vendiendo ${kgVender} kg pero solo hay ${actualKg} kg disponibles. Presiona Confirmar Venta nuevamente si deseas continuar.`)
    }

    const nuevoKg = Number((actualKg - kgVender).toFixed(3))

    const mov = insert('movimientos_insumos', {
      insumo_id: modalVentaPollo.id,
      tipo: 'venta_inventario',
      fecha: ventaForm.fecha,
      cantidad: kgVender,
      cantidad_kg: kgVender,
      costo_unitario: precioKg,
      costo_total: montoTotal,
      moneda,
      lote_id: modalVentaPollo.lote_id || '',
      motivo: `Venta pollo beneficiado (${kgVender} kg)`,
      observaciones: ventaForm.observaciones?.trim() || '',
      usuario_id: user?.id || 'u_admin'
    })

    update('insumos', modalVentaPollo.id, {
      existencia_actual: nuevoKg,
      estado_preventa: nuevoKg <= 0 ? 'vendido' : 'preventa'
    })

    if (montoTotal > 0) {
      insert('finanzas', {
        fecha: ventaForm.fecha,
        tipo: 'ingreso',
        categoria: 'Venta de pollos',
        descripcion: `Venta ${modalVentaPollo.nombre}: ${kgVender} kg (${formatMoneda(precioKg, 'USD')}/kg)${ventaForm.observaciones ? ` · ${ventaForm.observaciones.trim()}` : ''}`,
        monto: montoTotal,
        moneda,
        linea: 'Engorde',
        lote_id: modalVentaPollo.lote_id || '',
        movimiento_insumo_id: mov.id,
        usuario_id: user?.id || 'u_admin'
      })
    }

    setConfirmarNegativo(false)
    setModalVentaPollo(null)
    setToastMsg('✓ Venta registrada en Inventario y Finanzas')
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function abrirAjusteHuevos() {
    setErrorForm('')
    setConfirmarNegativo(false)
    setAjusteHuevosForm({
      tipo: 'restar',
      presentacion: 'unidades',
      cantidad: '',
      fecha: hoyISO(),
      motivo: ''
    })
    setModalAjusteHuevos(true)
  }

  function guardarAjusteHuevos(e) {
    e.preventDefault()
    const cantInput = Number(ajusteHuevosForm.cantidad)
    if (!cantInput || cantInput <= 0) return setErrorForm('Ingresa una cantidad mayor a 0.')
    if (!ajusteHuevosForm.motivo.trim()) return setErrorForm('El motivo del ajuste es obligatorio.')
    if (ajusteHuevosForm.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    const factor = ajusteHuevosForm.presentacion === 'carton' ? 30 : ajusteHuevosForm.presentacion === 'medio_carton' ? 15 : 1
    const unidades = Math.round(cantInput * factor)
    const esResta = ajusteHuevosForm.tipo === 'restar'

    if (esResta && unidades > huevosDisponibles && !confirmarNegativo) {
      setConfirmarNegativo(true)
      return setErrorForm(
        `Advertencia: este ajuste descontaría ${unidades} u., dejando el inventario por debajo de 0 (disponible actual: ${huevosDisponibles} u.). Vuelve a pulsar "Guardar Ajuste" para confirmar.`
      )
    }

    const cantidadMov = esResta ? unidades : -unidades
    const presLabel =
      ajusteHuevosForm.presentacion === 'carton'
        ? `${cantInput} cartón(es)`
        : ajusteHuevosForm.presentacion === 'medio_carton'
          ? `${cantInput} medio cartón(es)`
          : `${unidades} u.`

    const mov = insert('movimientos_huevos', {
      fecha: ajusteHuevosForm.fecha,
      tipo: esResta ? 'ajuste_resta' : 'ajuste_suma',
      cantidad: cantidadMov,
      presentacion: ajusteHuevosForm.presentacion,
      cantidad_presentacion: cantInput,
      observaciones: `Ajuste inventario (${esResta ? '-' : '+'}${presLabel}): ${ajusteHuevosForm.motivo.trim()}`,
      usuario_id: user?.id || 'u_admin'
    })

    registrarAuditoria({
      entidad: 'movimientos_huevos',
      entidad_id: mov.id,
      accion: 'ajuste_inventario_huevos',
      detalle: `Ajuste de huevos (${esResta ? '-' : '+'}${unidades} u.): ${ajusteHuevosForm.motivo.trim()}`,
      anterior: { huevos_disponibles: huevosDisponibles },
      nuevo: { huevos_disponibles: Math.max(0, huevosDisponibles - cantidadMov) },
      usuario_id: user?.id
    })

    setModalAjusteHuevos(false)
    setConfirmarNegativo(false)
    setToastMsg(`✓ Ajuste de huevos registrado (${esResta ? '-' : '+'}${unidades} u.)`)
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function eliminarMovimientoInsumo(m) {
    const prod = insumoById[m.insumo_id]
    if (!confirm(`¿Eliminar este movimiento (${MOV_TIPOS[m.tipo]?.label || m.tipo})? Se revertirá el inventario y el balance vinculado.`)) return
    if (prod) {
      const deltaSigno = (t, dir) => (t === 'compra' || t === 'beneficio_entrada' || (t === 'merma' && dir === 'entrada') ? 1 : -1)
      const revertido = (Number(prod.existencia_actual) || 0) - (Number(m.cantidad) || 0) * deltaSigno(m.tipo, m.direccion_ajuste)
      update('insumos', prod.id, { existencia_actual: Number(revertido.toFixed(3)) })
    }
    ; (data.finanzas || [])
      .filter((fin) => fin.movimiento_insumo_id === m.id)
      .forEach((fin) => remove('finanzas', fin.id))
    registrarAuditoria({
      entidad: 'movimientos_insumos',
      entidad_id: m.id,
      accion: 'eliminacion',
      detalle: `Eliminación movimiento inventario (${prod?.nombre || m.insumo_id}): ${m.cantidad} ${prod?.unidad || ''}`,
      anterior: m,
      nuevo: null,
      usuario_id: user?.id
    })
    remove('movimientos_insumos', m.id)
    setToastMsg('Movimiento eliminado y balance ajustado')
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

  function revertirGastosDeLoteDesdeInventario(loteId, nombreLote) {
    const gastosFin = (data.finanzas || []).filter((f) => f.lote_id === loteId && f.tipo === 'gasto')
    const consumos = (data.movimientos_insumos || []).filter((m) => m.lote_id === loteId && m.tipo === 'consumo')
    if (gastosFin.length === 0 && consumos.length === 0) return
    if (
      !confirm(
        `¿Revertir TODOS los gastos de ${nombreLote}? Se eliminarán ${gastosFin.length} gasto(s) y ${consumos.length} consumo(s) de alimento/insumos (devolviendo los kg al inventario).`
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
      entidad_id: loteId,
      accion: 'reversion_gastos',
      detalle: `Reversión total de gastos en ${nombreLote} desde Inventario`,
      anterior: { gastos: gastosFin.length, consumos: consumos.length },
      nuevo: { gastos: 0, consumos: 0 },
      usuario_id: user?.id
    })
    setToastMsg(`✓ Gastos de ${nombreLote} revertidos`)
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function abrirAjusteHuevos() {
    setErrorForm('')
    setConfirmarNegativo(false)
    setAjusteHuevosForm({
      tipo: 'restar',
      presentacion: 'unidades',
      cantidad: '',
      fecha: hoyISO(),
      motivo: ''
    })
    setModalAjusteHuevos(true)
  }

  function guardarAjusteHuevos(e) {
    e.preventDefault()
    const cantInput = Number(ajusteHuevosForm.cantidad)
    if (!cantInput || cantInput <= 0) return setErrorForm('Ingresa una cantidad mayor a 0.')
    if (!ajusteHuevosForm.motivo.trim()) return setErrorForm('El motivo del ajuste es obligatorio.')
    if (ajusteHuevosForm.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    const factor = ajusteHuevosForm.presentacion === 'carton' ? 30 : ajusteHuevosForm.presentacion === 'medio_carton' ? 15 : 1
    const unidades = Math.round(cantInput * factor)
    const esResta = ajusteHuevosForm.tipo === 'restar'

    if (esResta && unidades > huevosDisponibles && !confirmarNegativo) {
      setConfirmarNegativo(true)
      return setErrorForm(
        `Advertencia: este ajuste descontaría ${unidades} u., dejando el inventario por debajo de 0 (disponible actual: ${huevosDisponibles} u.). Vuelve a pulsar "Guardar Ajuste" para confirmar.`
      )
    }

    const cantidadMov = esResta ? unidades : -unidades
    const presLabel =
      ajusteHuevosForm.presentacion === 'carton'
        ? `${cantInput} cartón(es)`
        : ajusteHuevosForm.presentacion === 'medio_carton'
          ? `${cantInput} medio cartón(es)`
          : `${unidades} u.`

    const mov = insert('movimientos_huevos', {
      fecha: ajusteHuevosForm.fecha,
      tipo: esResta ? 'ajuste_resta' : 'ajuste_suma',
      cantidad: cantidadMov,
      presentacion: ajusteHuevosForm.presentacion,
      cantidad_presentacion: cantInput,
      observaciones: `Ajuste inventario (${esResta ? '-' : '+'}${presLabel}): ${ajusteHuevosForm.motivo.trim()}`,
      usuario_id: user?.id || 'u_admin'
    })

    registrarAuditoria({
      entidad: 'movimientos_huevos',
      entidad_id: mov.id,
      accion: 'ajuste_inventario_huevos',
      detalle: `Ajuste de huevos (${esResta ? '-' : '+'}${unidades} u.): ${ajusteHuevosForm.motivo.trim()}`,
      anterior: { huevos_disponibles: huevosDisponibles },
      nuevo: { huevos_disponibles: Math.max(0, huevosDisponibles - cantidadMov) },
      usuario_id: user?.id
    })

    setModalAjusteHuevos(false)
    setConfirmarNegativo(false)
    setToastMsg(`✓ Ajuste de huevos registrado (${esResta ? '-' : '+'}${unidades} u.)`)
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  return (
    <>
      <Toast message={toastMsg} onClose={() => setToastMsg('')} />
      <PageHeader
        title="Inventario de Insumos"
        subtitle="Alimentos, medicamentos, vacunas, cartones y control de existencias"
        tag="Almacén y Suministros"
        bgImage="./images/header_inventario.jpg"
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              className="btn btn-outline btn-sm"
              style={{ borderColor: 'rgba(255,255,255,0.4)', color: '#fff', background: 'rgba(16,185,129,0.28)' }}
              onClick={() => abrirModalMov({ tipo: 'compra' })}
            >
              <ArrowDownCircle size={15} /> + Compra
            </button>
            <button
              className="btn btn-outline btn-sm"
              style={{ borderColor: 'rgba(255,255,255,0.4)', color: '#fff', background: 'rgba(59,130,246,0.28)' }}
              onClick={() => abrirModalMov({ tipo: 'consumo' })}
            >
              <ArrowUpCircle size={15} /> + Consumo Lote
            </button>
            <button
              className="btn btn-outline btn-sm"
              style={{ borderColor: 'rgba(255,255,255,0.4)', color: '#fff', background: 'rgba(139,92,246,0.32)' }}
              onClick={() => abrirModalMov({ tipo: 'consumo_interno' })}
            >
              <ArrowUpCircle size={15} /> + Consumo Interno
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => abrirModalProd({})}
            >
              <Plus size={15} /> Nuevo Producto
            </button>
          </div>
        }
      />

      <div className="stat-grid">
        <StatCard label="Productos" value={insumos.length} hint="En catálogo" tone="blue" icon={Package} />
        <StatCard
          label="Alimento Disponible"
          value={`${totalKgAlimento.toLocaleString('es-CO')} kg`}
          hint="Stock total de alimento"
          tone="green"
          icon={Package}
        />
        <StatCard
          label="Huevos Disponibles"
          value={`${huevosDisponibles.toLocaleString('es-CO')} u.`}
          hint={`${huevosCartones} cartones (30u) + ${huevosSueltos} sueltos`}
          tone="gold"
          icon={Egg}
        />
        <StatCard
          label="Stock Bajo Mínimo"
          value={bajosStock.length}
          hint={bajosStock.length > 0 ? 'Requiere reposición' : 'Niveles óptimos'}
          tone={bajosStock.length > 0 ? 'red' : ''}
          icon={AlertTriangle}
        />
      </div>

      <div className="tabs">
        <button className={`tab-btn ${tab === 'productos' ? 'active' : ''}`} onClick={() => setTab('productos')}>
          Productos ({insumosFiltrados.length})
        </button>
        <button className={`tab-btn ${tab === 'movimientos' ? 'active' : ''}`} onClick={() => setTab('movimientos')}>
          Movimientos ({movimientos.length})
        </button>
      </div>

      {tab === 'productos' && (
        <>
          <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
            <select value={fCat} onChange={(e) => setFCat(e.target.value)} style={{ width: 'auto', padding: '7px 10px' }}>
              <option value="">Todas las categorías</option>
              <option value="huevos">Huevos recolectados</option>
              {CATEGORIAS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </div>

          {(!fCat || fCat === 'huevos') && (
            <div className="card" style={{ padding: '14px 16px', marginBottom: '10px', borderLeft: '4px solid #d97706' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <Egg size={16} style={{ color: '#d97706' }} />
                    <strong style={{ fontSize: '1rem' }}>Huevos Comerciales Aptos (Recolección)</strong>
                    <Badge tone="gold">Inventario Automático</Badge>
                  </div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#047857', marginTop: '6px' }}>
                    {huevosDisponibles.toLocaleString('es-CO')} unidades · ({huevosCartones} cartones de 30u + {huevosSueltos} u.)
                  </div>
                  <div className="muted" style={{ fontSize: '0.8rem', marginTop: '4px' }}>
                    Recolectados aptos: <strong>{totalAptosHuevos.toLocaleString('es-CO')} u.</strong> · Salidas (ventas/consumos): <strong>{totalSalidasHuevos.toLocaleString('es-CO')} u.</strong>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button className="btn btn-outline btn-sm" onClick={abrirAjusteHuevos}>
                    <SlidersHorizontal size={13} /> Ajustar
                  </button>
                </div>
              </div>
            </div>
          )}

          {fCat !== 'huevos' && insumosFiltrados.length === 0 ? (
            <EmptyState>No hay productos registrados en el inventario.</EmptyState>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {insumosFiltrados.map((item) => {
                const bajo = Number(item.existencia_actual) <= Number(item.stock_minimo || 0)
                const esPollo = item.categoria === 'pollo_beneficiado'
                const precioPreventa = Number(item.precio_venta_kg || item.costo_compra) || 0
                const valorPreventa = Number(item.existencia_actual || 0) * precioPreventa
                const monItem = item.moneda || 'USD'
                const finLote = esPollo && item.lote_id
                  ? resumenFinancieroLote(item.lote_id, data.finanzas || [], data.movimientos_insumos || [])
                  : null
                const gastosLoteMon = finLote ? (finLote.gastosTotales[monItem] || 0) : 0
                const ingresosLoteMon = finLote ? (finLote.ingresos[monItem] || 0) : 0
                const balanceComparado = valorPreventa + ingresosLoteMon - gastosLoteMon

                return (
                  <div key={item.id} className="card" style={{ padding: '14px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '1rem' }}>{item.nombre}</strong>
                          <Badge tone={esPollo ? 'orange' : 'blue'}>{CATEGORIAS.find((c) => c.id === item.categoria)?.label || item.categoria}</Badge>
                          {esPollo && Number(item.existencia_actual) > 0 && <Badge tone="gold">Modo Preventa</Badge>}
                          {!esPollo && bajo && <Badge tone="red">Bajo mínimo ({item.stock_minimo} {item.unidad})</Badge>}
                        </div>
                        <div style={{ fontSize: '1.15rem', fontWeight: 700, color: !esPollo && bajo ? '#dc2626' : '#047857', marginTop: '6px' }}>
                          {formatExistencia(item)}
                          {esPollo && item.aves_disponibles > 0 ? ` · (${item.aves_disponibles} pollos)` : ''}
                        </div>
                        {esPollo ? (
                          <div style={{ fontSize: '0.8rem', marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <div>
                              Precio preventa: <strong>{formatMoneda(precioPreventa, monItem)}/kg</strong> · Valor en inventario: <strong style={{ color: '#047857' }}>{formatMoneda(valorPreventa, monItem)}</strong>
                            </div>
                            {finLote && (
                              <div className="muted">
                                Comparativa balance del lote → Gastos lote: <strong>{formatMoneda(gastosLoteMon, monItem)}</strong> · Resultado proyectado con preventa:{' '}
                                <strong style={{ color: balanceComparado >= 0 ? '#047857' : '#dc2626' }}>
                                  {formatMoneda(balanceComparado, monItem)}
                                </strong>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="muted" style={{ fontSize: '0.78rem', marginTop: '2px' }}>
                            {item.presentacion_kg > 0 && (item.costo_por === 'presentacion' || (item.costo_por !== 'unidad' && item.categoria === 'alimento'))
                              ? `Costo ref.: ${formatMoneda(item.costo_compra, item.moneda || 'USD')} / saco de ${item.presentacion_kg} kg (${formatMoneda(costoPorUnidadBase(item), item.moneda || 'USD')}/${item.unidad})`
                              : `Costo ref.: ${formatMoneda(item.costo_compra, item.moneda || 'USD')} / ${item.unidad}`}
                            {item.proveedor ? ` · Prov.: ${item.proveedor}` : ''}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {esPollo && Number(item.existencia_actual) > 0 && (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => abrirVentaPollo(item)}
                          >
                            <DollarSign size={13} /> Vender
                          </button>
                        )}
                        {esPollo && item.lote_id && esAdmin && gastosLoteMon > 0 && (
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => revertirGastosDeLoteDesdeInventario(item.lote_id, loteById[item.lote_id]?.codigo || item.nombre)}
                          >
                            Revertir gastos lote
                          </button>
                        )}
                        {!esPollo && (
                          <>
                            <button
                              className="btn btn-outline btn-sm"
                              onClick={() => abrirModalMov({ tipo: 'compra', insumo_id: item.id })}
                            >
                              + Compra
                            </button>
                            <button
                              className="btn btn-outline btn-sm"
                              onClick={() => abrirModalMov({ tipo: 'consumo', insumo_id: item.id })}
                            >
                              - Consumo
                            </button>
                          </>
                        )}
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => abrirModalMov({ tipo: 'consumo_interno', insumo_id: item.id })}
                        >
                          Consumo Interno
                        </button>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => { setErrorForm(''); setConfirmarNegativo(false); setModalMov({ tipo: 'merma', insumo_id: item.id }) }}
                        >
                          <SlidersHorizontal size={13} /> Ajuste
                        </button>
                        {esAdmin && (
                          <>
                            <button className="btn btn-outline btn-sm" onClick={() => abrirModalProd(item)}>
                              <Edit2 size={13} />
                            </button>
                            <button className="btn btn-danger btn-sm" onClick={() => eliminarProducto(item)}>
                              <Trash2 size={13} />
                            </button>
                            {modalVentaPollo && (
                              <Modal title={`Vender ${modalVentaPollo.nombre}`} onClose={() => setModalVentaPollo(null)}>
                                <form onSubmit={guardarVentaPollo}>
                                  <div className="form-row">
                                    <Field label="Fecha">
                                      <input
                                        type="date"
                                        value={ventaForm.fecha}
                                        max={hoyISO()}
                                        onChange={(e) => actualizarVentaCampo('fecha', e.target.value)}
                                        required
                                      />
                                    </Field>
                                    <Field label="Kg vendidos" hint={`Disponible: ${modalVentaPollo.existencia_actual} kg`}>
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0.01"
                                        value={ventaForm.kg}
                                        onChange={(e) => actualizarVentaCampo('kg', e.target.value)}
                                        required
                                      />
                                    </Field>
                                  </div>
                                  <div className="form-row">
                                    <Field label="Precio por kg (USD)" hint="Ej.: 4.50 o 5.50">
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={ventaForm.precio_kg}
                                        onChange={(e) => actualizarVentaCampo('precio_kg', e.target.value)}
                                        required
                                      />
                                    </Field>
                                    <Field label="Moneda de cobro">
                                      <select value={ventaForm.moneda} onChange={(e) => actualizarVentaCampo('moneda', e.target.value)}>
                                        <option value="USD">USD ($)</option>
                                        <option value="Bs">Bolívares (Bs)</option>
                                      </select>
                                    </Field>
                                    <Field label={`Precio total (${ventaForm.moneda})`} hint="Calculado automático (editable)">
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={ventaForm.monto_total}
                                        onChange={(e) => actualizarVentaCampo('monto_total', e.target.value)}
                                        required
                                      />
                                    </Field>
                                  </div>

                                  <div className="card" style={{ padding: '10px 12px', marginBottom: '10px', background: 'var(--surface-secondary)', fontSize: '0.82rem' }}>
                                    <div>
                                      <strong>Total calculado:</strong> {formatMoneda(ventaForm.monto_total, ventaForm.moneda)}
                                      {tasaActiva.valor > 0 && ventaForm.moneda === 'USD' && (
                                        <span className="muted" style={{ marginLeft: '8px' }}>
                                          (≈ {formatMoneda((Number(ventaForm.monto_total) || 0) * tasaActiva.valor, 'Bs')} a tasa {tasaActiva.fuente})
                                        </span>
                                      )}
                                      {tasaActiva.valor > 0 && ventaForm.moneda === 'Bs' && (
                                        <span className="muted" style={{ marginLeft: '8px' }}>
                                          (≈ {formatMoneda((Number(ventaForm.monto_total) || 0) / tasaActiva.valor, 'USD')} a tasa {tasaActiva.fuente})
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <Field label="Cliente / Observaciones">
                                    <input
                                      value={ventaForm.observaciones}
                                      onChange={(e) => actualizarVentaCampo('observaciones', e.target.value)}
                                      placeholder="Opcional"
                                    />
                                  </Field>
                                  {errorForm && <div className="alert alert-error">{errorForm}</div>}
                                  <div className="modal-foot">
                                    <button type="button" className="btn btn-outline" onClick={() => setModalVentaPollo(null)}>Cancelar</button>
                                    <button type="submit" className="btn btn-primary">Confirmar Venta</button>
                                  </div>
                                </form>
                              </Modal>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          {modalVentaPollo && (
            <Modal title={`Vender ${modalVentaPollo.nombre}`} onClose={() => setModalVentaPollo(null)}>
              <form onSubmit={guardarVentaPollo}>
                <div className="form-row">
                  <Field label="Fecha">
                    <input
                      type="date"
                      value={ventaForm.fecha}
                      max={hoyISO()}
                      onChange={(e) => actualizarVentaCampo('fecha', e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="Kg vendidos" hint={`Disponible: ${modalVentaPollo.existencia_actual} kg`}>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={ventaForm.kg}
                      onChange={(e) => actualizarVentaCampo('kg', e.target.value)}
                      required
                    />
                  </Field>
                </div>
                <div className="form-row">
                  <Field label="Precio por kg (USD)" hint="Ej.: 4.50 o 5.50">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={ventaForm.precio_kg}
                      onChange={(e) => actualizarVentaCampo('precio_kg', e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="Moneda de cobro">
                    <select value={ventaForm.moneda} onChange={(e) => actualizarVentaCampo('moneda', e.target.value)}>
                      <option value="USD">USD ($)</option>
                      <option value="Bs">Bolívares (Bs)</option>
                    </select>
                  </Field>
                  <Field label={`Precio total (${ventaForm.moneda})`} hint="Calculado automático (editable)">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={ventaForm.monto_total}
                      onChange={(e) => actualizarVentaCampo('monto_total', e.target.value)}
                      required
                    />
                  </Field>
                </div>

                <div className="card" style={{ padding: '10px 12px', marginBottom: '10px', background: 'var(--surface-secondary)', fontSize: '0.82rem' }}>
                  <div>
                    <strong>Total calculado:</strong> {formatMoneda(ventaForm.monto_total, ventaForm.moneda)}
                    {tasaActiva.valor > 0 && ventaForm.moneda === 'USD' && (
                      <span className="muted" style={{ marginLeft: '8px' }}>
                        (≈ {formatMoneda((Number(ventaForm.monto_total) || 0) * tasaActiva.valor, 'Bs')} a tasa {tasaActiva.fuente})
                      </span>
                    )}
                    {tasaActiva.valor > 0 && ventaForm.moneda === 'Bs' && (
                      <span className="muted" style={{ marginLeft: '8px' }}>
                        (≈ {formatMoneda((Number(ventaForm.monto_total) || 0) / tasaActiva.valor, 'USD')} a tasa {tasaActiva.fuente})
                      </span>
                    )}
                  </div>
                </div>

                <Field label="Cliente / Observaciones">
                  <input
                    value={ventaForm.observaciones}
                    onChange={(e) => actualizarVentaCampo('observaciones', e.target.value)}
                    placeholder="Opcional"
                  />
                </Field>
                {errorForm && <div className="alert alert-error">{errorForm}</div>}
                <div className="modal-foot">
                  <button type="button" className="btn btn-outline" onClick={() => setModalVentaPollo(null)}>Cancelar</button>
                  <button type="submit" className="btn btn-primary">Confirmar Venta</button>
                </div>
              </form>
            </Modal>
          )}
        </>
      )}

      {tab === 'movimientos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {movimientos.length === 0 ? (
            <EmptyState>No hay movimientos de inventario registrados.</EmptyState>
          ) : (
            movimientos.map((m) => {
              const prod = insumoById[m.insumo_id]
              const lote = m.lote_id ? loteById[m.lote_id] : null
              const meta = MOV_TIPOS[m.tipo] || { label: m.tipo, tone: 'gray' }
              return (
                <div key={m.id} className="card" style={{ padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <strong>{prod?.nombre || 'Insumo'}</strong>
                      <span className="muted" style={{ fontSize: '0.8rem' }}>{formatFecha(m.fecha)}</span>
                    </div>
                    <div className="muted" style={{ fontSize: '0.78rem', marginTop: '2px' }}>
                      {lote ? `Lote: ${lote.codigo} · ` : ''}
                      {m.motivo || m.observaciones || ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{ textAlign: 'right' }}>
                      <strong>{m.cantidad} {prod?.unidad || 'u.'}</strong>
                      {m.costo_total > 0 && (
                        <div className="muted" style={{ fontSize: '0.78rem' }}>
                          {formatMoneda(m.costo_total, m.moneda || 'USD')}
                        </div>
                      )}
                    </div>
                    {esAdmin && (
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          className="btn btn-outline btn-sm"
                          title="Corregir movimiento"
                          onClick={() => { setErrorForm(''); setConfirmarNegativo(false); setModalMov(m) }}
                        >
                          <Edit2 size={12} />
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          title="Eliminar movimiento"
                          onClick={() => eliminarMovimientoInsumo(m)}
                        >
                          <Trash2 size={12} />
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

      {/* Modal Producto */}
      {modalProd && (
        <Modal title={modalProd.id ? `Editar ${modalProd.nombre}` : 'Nuevo Producto de Inventario'} onClose={() => setModalProd(null)}>
          <form onSubmit={guardarProducto}>
            <div className="form-row">
              <Field label="Nombre del producto">
                <input name="nombre" defaultValue={modalProd.nombre || ''} placeholder="Ej.: Alimento Iniciador" required />
              </Field>
              <Field label="Categoría">
                <select name="categoria" defaultValue={modalProd.categoria || 'alimento'} required>
                  {CATEGORIAS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </Field>
            </div>
            <div className="form-row">
              <Field label="Unidad de medida">
                <input name="unidad" defaultValue={modalProd.unidad || 'kg'} placeholder="kg, unidad, frasco" required />
              </Field>
              <Field label="Kg por saco (si aplica)" hint="Para ver alimento en sacos y kg">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  name="presentacion_kg"
                  value={prodPresKg}
                  onChange={(e) => setProdPresKg(e.target.value)}
                />
              </Field>
            </div>
            <div className="form-row">
              {Number(prodPresKg) > 0 && (
                <Field label="Cantidad en sacos (auto-calcula kg)" hint={`Multiplica × ${prodPresKg} kg`}>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Ej.: 10"
                    onChange={(e) => {
                      const sacos = Number(e.target.value)
                      if (!Number.isNaN(sacos)) {
                        setProdExistencia(Number((sacos * (Number(prodPresKg) || 0)).toFixed(2)))
                      }
                    }}
                  />
                </Field>
              )}
              <Field label="Existencia actual (kg / u.)">
                <input
                  type="number"
                  step="0.01"
                  name="existencia_actual"
                  value={prodExistencia}
                  onChange={(e) => setProdExistencia(e.target.value)}
                  required
                />
              </Field>
              <Field label="Nivel mínimo (alerta)">
                <input type="number" step="0.01" min="0" name="stock_minimo" defaultValue={modalProd.stock_minimo ?? 0} required />
              </Field>
            </div>
            <div className="form-row">
              <Field label="Costo de compra" hint="Ej.: precio del saco o por kg">
                <input type="number" step="0.01" min="0" name="costo_compra" defaultValue={modalProd.costo_compra ?? 0} />
              </Field>
              <Field label="El costo corresponde a">
                <select name="costo_por" defaultValue={modalProd.costo_por || (modalProd.categoria === 'alimento' || !modalProd.id ? 'presentacion' : 'unidad')}>
                  <option value="presentacion">Por saco / presentación (se divide entre kg)</option>
                  <option value="unidad">Por unidad base (kg / u.)</option>
                </select>
              </Field>
              <Field label="Moneda">
                <select name="moneda" defaultValue={modalProd.moneda || 'USD'}>
                  <option value="USD">USD ($)</option>
                  <option value="Bs">Bolívares (Bs)</option>
                </select>
              </Field>
            </div>
            <Field label="Proveedor (opcional)">
              <input name="proveedor" defaultValue={modalProd.proveedor || ''} placeholder="Nombre del proveedor" />
            </Field>
            {errorForm && <div className="alert alert-error">{errorForm}</div>}
            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => setModalProd(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Guardar Producto</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal Movimiento */}
      {modalMov && (
        <Modal title={modalMov.id ? `Corregir ${MOV_TIPOS[modalMov.tipo]?.label || 'Movimiento'}` : (MOV_TIPOS[modalMov.tipo]?.label || 'Movimiento de Inventario')} onClose={() => setModalMov(null)}>
          <form onSubmit={guardarMovimiento}>
            <div className="form-row">
              <Field label="Tipo de movimiento">
                <select
                  name="tipo"
                  value={modalMov.tipo}
                  disabled={Boolean(modalMov.id)}
                  onChange={(e) => { setConfirmarNegativo(false); setModalMov({ ...modalMov, tipo: e.target.value }) }}
                >
                  <option value="compra">Entrada por compra</option>
                  <option value="consumo">Consumo asignado a lote</option>
                  <option value="consumo_interno">Consumo interno (sin pago)</option>
                  <option value="merma">Merma o ajuste</option>
                  <option value="transferencia">Transferencia</option>
                </select>
                {modalMov.id && <input type="hidden" name="tipo" value={modalMov.tipo} />}
              </Field>
              <Field label="Fecha">
                <input type="date" name="fecha" defaultValue={modalMov.fecha || hoyISO()} max={hoyISO()} required />
              </Field>
            </div>

            <Field label="Producto">
              <select
                name="insumo_id"
                value={movPreview.insumo_id}
                disabled={Boolean(modalMov.id)}
                onChange={(e) => {
                  const p = insumoById[e.target.value]
                  setMovPreview((prev) => ({
                    ...prev,
                    insumo_id: e.target.value,
                    usar_sacos: !modalMov.id && modalMov.tipo === 'compra' && Number(p?.presentacion_kg) > 0,
                    precio_es: p?.costo_por || 'presentacion',
                    moneda: p?.moneda || prev.moneda
                  }))
                }}
                required
              >
                <option value="">Selecciona producto…</option>
                {insumos.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nombre} (Disp: {i.existencia_actual} {i.unidad}{i.presentacion_kg ? ` · ${i.presentacion_kg}kg/saco` : ''})
                  </option>
                ))}
              </select>
              {modalMov.id && <input type="hidden" name="insumo_id" value={modalMov.insumo_id} />}
            </Field>

            {modalMov.tipo === 'consumo' && (
              <Field label="Lote que consume">
                <select name="lote_id" required defaultValue={modalMov.lote_id || ''}>
                  <option value="">Selecciona lote…</option>
                  {(data.lotes || []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.codigo} ({l.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras'}{l.estado !== 'activo' ? ` · ${l.estado}` : ''})
                    </option>
                  ))}
                </select>
              </Field>
            )}

            {modalMov.tipo === 'merma' && (
              <Field label="Tipo de ajuste">
                <select name="direccion_ajuste" defaultValue={modalMov.direccion_ajuste || 'salida'}>
                  <option value="salida">Merma / Descuento (-)</option>
                  <option value="entrada">Ajuste positivo (+)</option>
                </select>
              </Field>
            )}

            <div className="form-row">
              <Field label={movPreview.usar_sacos ? 'Cantidad (en sacos)' : 'Cantidad'}>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  name="cantidad"
                  value={movPreview.cantidad}
                  onChange={(e) => setMovPreview((prev) => ({ ...prev, cantidad: e.target.value }))}
                  required
                />
              </Field>
              {modalMov.tipo !== 'consumo_interno' && (
                <>
                  <Field label="Precio (saco o unidad)" hint="Déjalo vacío para usar el costo ref. del producto">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      name="costo_unitario"
                      value={movPreview.costo_unitario}
                      onChange={(e) => setMovPreview((prev) => ({ ...prev, costo_unitario: e.target.value }))}
                      placeholder="Auto"
                    />
                  </Field>
                  <Field label="Ese precio es">
                    <select
                      name="precio_es"
                      value={movPreview.precio_es}
                      onChange={(e) => setMovPreview((prev) => ({ ...prev, precio_es: e.target.value }))}
                    >
                      <option value="presentacion">Por saco (divide ÷ kg)</option>
                      <option value="unidad">Por kg / unidad base</option>
                    </select>
                  </Field>
                  <Field label="Moneda">
                    <select
                      name="moneda"
                      value={movPreview.moneda}
                      onChange={(e) => setMovPreview((prev) => ({ ...prev, moneda: e.target.value }))}
                    >
                      <option value="USD">USD ($)</option>
                      <option value="Bs">Bolívares (Bs)</option>
                    </select>
                  </Field>
                </>
              )}
            </div>

            {!modalMov.id && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', marginBottom: '10px' }}>
                <input
                  type="checkbox"
                  name="usar_sacos"
                  checked={Boolean(movPreview.usar_sacos)}
                  onChange={(e) => setMovPreview((prev) => ({ ...prev, usar_sacos: e.target.checked }))}
                />
                Ingresar cantidad en sacos (multiplica automáticamente por kg por saco)
              </label>
            )}

            {(() => {
              const pSel = insumoById[movPreview.insumo_id]
              const cantNum = Number(movPreview.cantidad) || 0
              if (!pSel || cantNum <= 0) return null
              const pres = Number(pSel.presentacion_kg) || 0
              const totalBase = movPreview.usar_sacos && pres > 0 ? cantNum * pres : cantNum
              const costoRef = costoPorUnidadBase(pSel)
              let cUnit = Number(movPreview.costo_unitario) || 0
              if (cUnit > 0 && movPreview.precio_es === 'presentacion' && pres > 0) cUnit = cUnit / pres
              else if (!cUnit) cUnit = costoRef
              const cTotal = totalBase * cUnit
              return (
                <div className="card" style={{ padding: '10px 12px', marginBottom: '10px', background: 'var(--surface-secondary)', fontSize: '0.82rem' }}>
                  <strong>Total calculado para inventario y reportes:</strong>{' '}
                  <span style={{ color: '#047857', fontWeight: 700 }}>{totalBase.toLocaleString('es-CO')} {pSel.unidad}</span>
                  {movPreview.usar_sacos && pres > 0 && (
                    <span className="muted"> ({cantNum} sacos × {pres} kg)</span>
                  )}
                  {modalMov.tipo === 'consumo_interno' ? (
                    <span className="muted"> · Consumo interno sin pago (no genera ingreso en finanzas)</span>
                  ) : (
                    cTotal > 0 && (
                      <span className="muted"> · Monto total: <strong>{formatMoneda(cTotal, movPreview.moneda)}</strong></span>
                    )
                  )}
                </div>
              )
            })()}

            {modalMov.tipo === 'compra' && !modalMov.id && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', marginBottom: '10px' }}>
                <input type="checkbox" name="registrar_finanzas" defaultChecked />
                Registrar desembolso en Ingresos y Gastos (como compra de inventario)
              </label>
            )}

            <Field label={modalMov.tipo === 'merma' ? 'Motivo (obligatorio)' : 'Motivo / Observaciones'}>
              <input name="motivo" defaultValue={modalMov.motivo || modalMov.observaciones || ''} required={modalMov.tipo === 'merma'} placeholder="Detalles del movimiento" />
            </Field>

            {errorForm && <div className="alert alert-error">{errorForm}</div>}
            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => setModalMov(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Guardar Movimiento</button>
            </div>
          </form>
        </Modal>
      )}
      {modalVentaPollo && (
        <Modal title={`Vender ${modalVentaPollo.nombre}`} onClose={() => setModalVentaPollo(null)}>
          <form onSubmit={guardarVentaPollo}>
            <div className="form-row">
              <Field label="Fecha">
                <input
                  type="date"
                  value={ventaForm.fecha}
                  max={hoyISO()}
                  onChange={(e) => actualizarVentaCampo('fecha', e.target.value)}
                  required
                />
              </Field>
              <Field label="Kg vendidos" hint={`Disponible: ${modalVentaPollo.existencia_actual} kg`}>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={ventaForm.kg}
                  onChange={(e) => actualizarVentaCampo('kg', e.target.value)}
                  required
                />
              </Field>
            </div>
            <div className="form-row">
              <Field label="Precio por kg (USD)" hint="Ej.: 4.50 o 5.50">
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={ventaForm.precio_kg}
                  onChange={(e) => actualizarVentaCampo('precio_kg', e.target.value)}
                  required
                />
              </Field>
              <Field label="Tasa de referencia (API)">
                <select value={ventaForm.fuenteTasa} onChange={(e) => actualizarVentaCampo('fuenteTasa', e.target.value)}>
                  <option value="bcv">BCV Oficial ({config.tasa_bcv ? `Bs ${Number(config.tasa_bcv).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Sin tasa'})</option>
                  <option value="usdt">USDT Binance ({(config.tasa_usdt_binance || config.tasa_paralelo) ? `Bs ${Number(config.tasa_usdt_binance || config.tasa_paralelo).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Sin tasa'})</option>
                </select>
              </Field>
              <Field label="Moneda de cobro">
                <select value={ventaForm.moneda} onChange={(e) => actualizarVentaCampo('moneda', e.target.value)}>
                  <option value="USD">USD ($)</option>
                  <option value="Bs">Bolívares (Bs)</option>
                </select>
              </Field>
            </div>

            <div className="form-row">
              <Field label="Precio total (USD)" hint={ventaForm.moneda === 'USD' ? 'Se registrará en USD' : 'Equivalente en USD'}>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={ventaForm.monto_usd}
                  onChange={(e) => actualizarVentaCampo('monto_usd', e.target.value)}
                  required={ventaForm.moneda === 'USD'}
                />
              </Field>
              <Field label="Precio total (Bs)" hint={ventaForm.moneda === 'Bs' ? 'Se registrará en Bs' : 'Equivalente en Bs'}>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={ventaForm.monto_bs}
                  onChange={(e) => actualizarVentaCampo('monto_bs', e.target.value)}
                  required={ventaForm.moneda === 'Bs'}
                />
              </Field>
            </div>

            <div className="card" style={{ padding: '10px 12px', marginBottom: '10px', background: 'var(--surface-secondary)', fontSize: '0.82rem' }}>
              <strong>Cobro a registrar ({ventaForm.moneda}):</strong>{' '}
              {ventaForm.moneda === 'Bs' ? formatMoneda(ventaForm.monto_bs, 'Bs') : formatMoneda(ventaForm.monto_usd, 'USD')}
              <span className="muted" style={{ marginLeft: '8px' }}>
                ({ventaForm.moneda === 'Bs' ? `≈ ${formatMoneda(ventaForm.monto_usd, 'USD')}` : `≈ ${formatMoneda(ventaForm.monto_bs, 'Bs')}`})
              </span>
            </div>

            <Field label="Cliente / Observaciones">
              <input
                value={ventaForm.observaciones}
                onChange={(e) => actualizarVentaCampo('observaciones', e.target.value)}
                placeholder="Opcional"
              />
            </Field>
            {errorForm && <div className="alert alert-error">{errorForm}</div>}
            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => setModalVentaPollo(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Confirmar Venta</button>
            </div>
          </form>
        </Modal>
      )}

      {modalAjusteHuevos && (
        <Modal
          open={modalAjusteHuevos}
          onClose={() => { setModalAjusteHuevos(false); setConfirmarNegativo(false) }}
          title="Ajustar Inventario de Huevos"
        >
          <form onSubmit={guardarAjusteHuevos}>
            <div className="card" style={{ padding: '10px 12px', marginBottom: '12px', background: 'var(--surface-secondary)', fontSize: '0.84rem' }}>
              Existencia actual: <strong>{huevosDisponibles.toLocaleString('es-CO')} unidades</strong> ({huevosCartones} cartones + {huevosSueltos} u.)
            </div>

            <div className="form-row">
              <Field label="Tipo de ajuste">
                <select
                  value={ajusteHuevosForm.tipo}
                  onChange={(e) => { setConfirmarNegativo(false); setAjusteHuevosForm((p) => ({ ...p, tipo: e.target.value })) }}
                >
                  <option value="restar">Descontar (Merma / Rotura / Ajuste −)</option>
                  <option value="sumar">Sumar (Corrección de conteo +)</option>
                </select>
              </Field>
              <Field label="Fecha">
                <input
                  type="date"
                  value={ajusteHuevosForm.fecha}
                  onChange={(e) => setAjusteHuevosForm((p) => ({ ...p, fecha: e.target.value }))}
                  max={hoyISO()}
                  required
                />
              </Field>
            </div>

            <div className="form-row">
              <Field label="Presentación">
                <select
                  value={ajusteHuevosForm.presentacion}
                  onChange={(e) => { setConfirmarNegativo(false); setAjusteHuevosForm((p) => ({ ...p, presentacion: e.target.value })) }}
                >
                  <option value="unidades">Unidades sueltas (1 u.)</option>
                  <option value="carton">Cartones (30 u.)</option>
                  <option value="medio_carton">Medio cartón (15 u.)</option>
                </select>
              </Field>
              <Field label="Cantidad">
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={ajusteHuevosForm.cantidad}
                  onChange={(e) => { setConfirmarNegativo(false); setAjusteHuevosForm((p) => ({ ...p, cantidad: e.target.value })) }}
                  placeholder="Ej.: 1"
                  required
                />
              </Field>
            </div>

            {Number(ajusteHuevosForm.cantidad) > 0 && (() => {
              const factor = ajusteHuevosForm.presentacion === 'carton' ? 30 : ajusteHuevosForm.presentacion === 'medio_carton' ? 15 : 1
              const u = Math.round(Number(ajusteHuevosForm.cantidad) * factor)
              const nuevoSaldo = ajusteHuevosForm.tipo === 'restar' ? huevosDisponibles - u : huevosDisponibles + u
              return (
                <div className="card" style={{ padding: '10px 12px', marginBottom: '12px', background: 'rgba(16, 185, 129, 0.08)', fontSize: '0.84rem' }}>
                  Ajuste: <strong>{ajusteHuevosForm.tipo === 'restar' ? `-${u}` : `+${u}`} unidades</strong> · Nuevo saldo estimado:{' '}
                  <strong style={{ color: nuevoSaldo < 0 ? '#dc2626' : '#047857' }}>
                    {nuevoSaldo.toLocaleString('es-CO')} u. ({Math.floor(Math.max(0, nuevoSaldo) / 30)} cartones + {Math.max(0, nuevoSaldo) % 30} u.)
                  </strong>
                </div>
              )
            })()}

            <Field label="Motivo del ajuste">
              <input
                value={ajusteHuevosForm.motivo}
                onChange={(e) => setAjusteHuevosForm((p) => ({ ...p, motivo: e.target.value }))}
                placeholder="Ej.: Huevos rotos en almacén, corrección de conteo físico, etc."
                required
              />
            </Field>

            {errorForm && <div className="alert alert-error">{errorForm}</div>}
            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => { setModalAjusteHuevos(false); setConfirmarNegativo(false) }}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Guardar Ajuste</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
