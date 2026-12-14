import { useMemo, useState, useEffect } from 'react'
import { getDb, remove, registrarAuditoria } from '../services/db'
import { useAuth } from '../context/AuthContext'
import { PageHeader, StatCard, Badge, EmptyState, DateRangeFilter } from '../components/ui'
import ReportesIntegrales, { calcularResumenIntegral } from '../components/ReportesIntegrales'
import { hoyISO, isoRelativo, inicioMesISO, formatFecha, formatMoneda, calcularEdadLote } from '../utils/format'
import { calcularEstadisticasLote, resumenFinancieroLote } from '../utils/avicola'
import {
  FileText,
  Calendar,
  Layers,
  Egg,
  TrendingUp,
  Download,
  Printer,
  BarChart3,
  CheckCircle,
  AlertCircle,
  Trash2,
  DollarSign
} from 'lucide-react'

export default function Reportes() {
  const { user, esAdmin, misGalpones: authGalpones } = useAuth()
  const misGalpones = authGalpones || user?.galpones || ['g1', 'g2', 'g3']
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

  const [tab, setTab] = useState('general') // 'general' | 'por_linea' | 'por_lote' | 'diario' | 'semanal' | 'mensual' | 'rango'
  const [fechaDiaria, setFechaDiaria] = useState(hoyISO())
  const [fechaSemanal, setFechaSemanal] = useState(hoyISO())
  const [mesSeleccionado, setMesSeleccionado] = useState(hoyISO().slice(0, 7))
  const [verTodosMeses, setVerTodosMeses] = useState(true)
  const [mesDesde, setMesDesde] = useState('')
  const [mesHasta, setMesHasta] = useState('')
  const [rangoDesde, setRangoDesde] = useState(inicioMesISO())
  const [rangoHasta, setRangoHasta] = useState(hoyISO())
  const [loteReporteId, setLoteReporteId] = useState('')
  const [filtrarLotePorFecha, setFiltrarLotePorFecha] = useState(false)
  const [lineaFinReporte, setLineaFinReporte] = useState('todas')

  const galponById = useMemo(
    () => Object.fromEntries((data?.galpones || []).map((g) => [g.id, g])),
    [data?.galpones]
  )
  const loteById = useMemo(
    () => Object.fromEntries((data?.lotes || []).map((l) => [l.id, l])),
    [data?.lotes]
  )

  // Análisis global de todas las recolecciones (excluyendo lotes eliminados/huérfanos o en 0)
  const produccionesPermitidas = useMemo(() => {
    return (data?.produccion || []).filter((p) => {
      if ((Number(p.total_huevos) || 0) <= 0) return false
      if (p.lote_id) {
        const lote = loteById[p.lote_id]
        if (!lote || lote.eliminado) return false
      }
      return true
    })
  }, [data?.produccion, loteById])

  /* -------------------------------------------------------------
   * REPORTE DIARIO
   * ----------------------------------------------------------- */
  const prodsDia = useMemo(() => {
    return produccionesPermitidas.filter((p) => p.fecha === fechaDiaria)
  }, [produccionesPermitidas, fechaDiaria])

  // Día anterior para comparativa
  const diaAnteriorISO = useMemo(() => {
    const d = new Date(fechaDiaria + 'T00:00:00')
    d.setDate(d.getDate() - 1)
    return d.toISOString().slice(0, 10)
  }, [fechaDiaria])

  const prodsDiaAnterior = useMemo(() => {
    return produccionesPermitidas.filter((p) => p.fecha === diaAnteriorISO)
  }, [produccionesPermitidas, diaAnteriorISO])

  const totalHuevosDia = prodsDia.reduce((s, p) => s + (p.total_huevos || 0), 0)
  const aptosDia = prodsDia.reduce((s, p) => s + (p.aptos || 0), 0)
  const rotosDia = prodsDia.reduce((s, p) => s + (p.rotos || 0), 0)
  const suciosDia = prodsDia.reduce((s, p) => s + (p.sucios || 0), 0)
  const totalHuevosAyer = prodsDiaAnterior.reduce((s, p) => s + (p.total_huevos || 0), 0)

  const diffAyerPct = totalHuevosAyer > 0
    ? (((totalHuevosDia - totalHuevosAyer) / totalHuevosAyer) * 100).toFixed(1)
    : null

  const cubetasDia = Math.floor(totalHuevosDia / 30)
  const pctAptosDia = totalHuevosDia > 0 ? Math.round((aptosDia / totalHuevosDia) * 100) : 0

  // Postura Hen-Day del día
  const gallinasPonedorasActivas = useMemo(() => {
    return (data?.lotes || [])
      .filter((l) => l.tipo_ave === 'ponedora' && l.estado === 'activo' && (esAdmin || misGalpones.includes(l.galpon_id)))
      .reduce((s, l) => s + (Number(l.existencias) || 0), 0)
  }, [data?.lotes, esAdmin, misGalpones])

  const posturaDiaPct = gallinasPonedorasActivas > 0
    ? ((totalHuevosDia / gallinasPonedorasActivas) * 100).toFixed(1)
    : '0'

  /* -------------------------------------------------------------
   * REPORTE SEMANAL (Últimos 7 días a partir de la fecha seleccionada)
   * ----------------------------------------------------------- */
  const diasSemana = useMemo(() => {
    const arr = []
    const ref = new Date(fechaSemanal + 'T00:00:00')
    for (let i = 6; i >= 0; i--) {
      const d = new Date(ref)
      d.setDate(d.getDate() - i)
      const fStr = d.toISOString().slice(0, 10)
      const prods = produccionesPermitidas.filter((p) => p.fecha === fStr)
      const total = prods.reduce((s, p) => s + p.total_huevos, 0)
      const aptos = prods.reduce((s, p) => s + p.aptos, 0)
      const mermas = prods.reduce((s, p) => s + (p.rotos + p.sucios), 0)
      const postura = gallinasPonedorasActivas > 0
        ? ((total / gallinasPonedorasActivas) * 100).toFixed(1)
        : '0'
      arr.push({ fecha: fStr, total, aptos, mermas, postura, cubetas: Math.floor(total / 30) })
    }
    return arr
  }, [fechaSemanal, produccionesPermitidas, gallinasPonedorasActivas])

  const totalSemana = diasSemana.reduce((s, d) => s + d.total, 0)
  const aptosSemana = diasSemana.reduce((s, d) => s + d.aptos, 0)
  const cubetasSemana = Math.floor(totalSemana / 30)
  const promedioDiarioSemana = Math.round(totalSemana / 7)
  const maxDiaSemana = Math.max(...diasSemana.map((d) => d.total), 1)
  const mejorDiaSemana = [...diasSemana].sort((a, b) => b.total - a.total)[0]

  const engordeLotesSemana = useMemo(() => {
    const semInicio = diasSemana[0]?.fecha || fechaSemanal
    const semFin = diasSemana[6]?.fecha || fechaSemanal
    const lotesEngorde = (data?.lotes || []).filter((l) => !l.eliminado && l.tipo_ave === 'engorde')
    const finSem = (data?.finanzas || []).filter((f) => f.fecha >= semInicio && f.fecha <= semFin)
    const insSem = (data?.movimientos_insumos || []).filter((m) => m.fecha >= semInicio && m.fecha <= semFin)

    return lotesEngorde
      .filter((l) => {
        const ing = l.fecha_ingreso || ''
        const cie = l.fecha_cierre || ''
        const tieneMovSem = (data?.movimientos || []).some((m) => m.lote_id === l.id && m.fecha >= semInicio && m.fecha <= semFin)
        const tieneFinSem = finSem.some((f) => f.lote_id === l.id)
        const tieneInsSem = insSem.some((m) => m.lote_id === l.id)
        if (tieneMovSem || tieneFinSem || tieneInsSem) return true
        if (ing && ing > semFin) return false
        if (l.estado === 'cerrado' && cie && cie < semInicio) return false
        return true
      })
      .map((l) => {
        const statsAcum = calcularEstadisticasLote(l, data?.movimientos || [])
        const movsSemLote = (data?.movimientos || []).filter((m) => m.lote_id === l.id && m.fecha >= semInicio && m.fecha <= semFin)
        const bajasSem = movsSemLote.filter((m) => m.tipo === 'mortalidad').reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
        const retiradasSem = movsSemLote.filter((m) => ['beneficio', 'venta', 'descarte'].includes(m.tipo)).reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
        const kgBeneficioSem = movsSemLote.filter((m) => ['beneficio', 'venta'].includes(m.tipo)).reduce((s, m) => s + (Number(m.peso_total_kg) || 0), 0)
        const fin = resumenFinancieroLote(l.id, finSem, insSem)
        const pesajes = (data?.pesajes || [])
          .filter((p) => p.lote_id === l.id && (p.fecha || '') <= semFin)
          .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
        return {
          lote: l,
          galpon: galponById[l.galpon_id],
          edad: calcularEdadLote(l, semFin),
          statsAcum,
          bajasSem,
          retiradasSem,
          kgBeneficioSem,
          ultimoPeso: pesajes[0]?.peso_promedio_kg || null,
          fin
        }
      })
  }, [data, diasSemana, fechaSemanal, galponById])

  /* -------------------------------------------------------------
   * REPORTE MENSUAL
   * ----------------------------------------------------------- */
  const prodsMes = useMemo(() => {
    return produccionesPermitidas.filter((p) => p.fecha.startsWith(mesSeleccionado))
  }, [produccionesPermitidas, mesSeleccionado])

  const totalMes = prodsMes.reduce((s, p) => s + p.total_huevos, 0)
  const aptosMes = prodsMes.reduce((s, p) => s + p.aptos, 0)
  const rotosMes = prodsMes.reduce((s, p) => s + p.rotos, 0)
  const suciosMes = prodsMes.reduce((s, p) => s + p.sucios, 0)
  const cubetasMes = Math.floor(totalMes / 30)

  // Días únicos con producción en el mes
  const diasUnicosMes = new Set(prodsMes.map((p) => p.fecha)).size || 1
  const promedioDiarioMes = Math.round(totalMes / diasUnicosMes)
  const pctMermaMes = totalMes > 0 ? (((rotosMes + suciosMes) / totalMes) * 100).toFixed(1) : '0'

  // Rendimiento mensual por Lote
  const rendimientoLotesMes = useMemo(() => {
    const lotesMap = {}
    prodsMes.forEach((p) => {
      if (!lotesMap[p.lote_id]) {
        lotesMap[p.lote_id] = { total: 0, aptos: 0, rotos: 0, sucios: 0, count: 0 }
      }
      lotesMap[p.lote_id].total += p.total_huevos
      lotesMap[p.lote_id].aptos += p.aptos
      lotesMap[p.lote_id].rotos += p.rotos
      lotesMap[p.lote_id].sucios += p.sucios
      lotesMap[p.lote_id].count += 1
    })
    return Object.entries(lotesMap).map(([id, val]) => {
      const lote = loteById[id]
      const galpon = galponById[lote?.galpon_id]
      const posturaMedia = lote && lote.existencias > 0
        ? ((val.total / (lote.existencias * val.count)) * 100).toFixed(1)
        : '0'
      const pctDelTotal = totalMes > 0 ? ((val.total / totalMes) * 100).toFixed(1) : '0'
      return { id, lote, galpon, ...val, posturaMedia, pctDelTotal }
    })
  }, [prodsMes, loteById, galponById, totalMes])

  /* -------------------------------------------------------------
   * COMPARATIVA GLOBAL TODOS LOS MESES
   * ----------------------------------------------------------- */
  const comparativaMeses = useMemo(() => {
    const mapa = {}
    for (const p of produccionesPermitidas) {
      const mes = (p.fecha || '').slice(0, 7)
      if (!mes) continue
      if (mesDesde && mes < mesDesde) continue
      if (mesHasta && mes > mesHasta) continue
      if (!mapa[mes]) {
        mapa[mes] = { mes, total: 0, aptos: 0, rotos: 0, sucios: 0, dias: new Set(), lotes: new Set() }
      }
      mapa[mes].total += Number(p.total_huevos) || 0
      mapa[mes].aptos += Number(p.aptos) || 0
      mapa[mes].rotos += Number(p.rotos) || 0
      mapa[mes].sucios += Number(p.sucios) || 0
      mapa[mes].dias.add(p.fecha)
      if (p.lote_id) mapa[mes].lotes.add(p.lote_id)
    }
    const lista = Object.values(mapa)
      .sort((a, b) => a.mes.localeCompare(b.mes))
      .map((m, idx, arr) => {
        const prev = idx > 0 ? arr[idx - 1] : null
        const diffPct = prev && prev.total > 0 ? (((m.total - prev.total) / prev.total) * 100).toFixed(1) : null
        const diasUnicos = m.dias.size || 1
        const promDiario = Math.round(m.total / diasUnicos)
        const posturaDiariaPct = gallinasPonedorasActivas > 0
          ? ((promDiario / gallinasPonedorasActivas) * 100).toFixed(1)
          : '0.0'
        const finMes = calcularResumenIntegral(data, `${m.mes}-01`, `${m.mes}-31`)
        return {
          mes: m.mes,
          lotesCodigos: [...m.lotes].map((id) => loteById[id]?.codigo || id),
          total: m.total,
          aptos: m.aptos,
          rotos: m.rotos,
          sucios: m.sucios,
          mermas: m.rotos + m.sucios,
          cubetas: Math.floor(m.total / 30),
          promedioDiario: promDiario,
          posturaDiariaPct,
          gastosUSD: finMes.gastosTotalesReales.USD + finMes.comprasInventario.USD,
          gastosBs: finMes.gastosTotalesReales.Bs + finMes.comprasInventario.Bs,
          comprasUSD: finMes.comprasInventario.USD,
          ingresosUSD: finMes.ingresos.USD,
          pctAptos: m.total > 0 ? ((m.aptos / m.total) * 100).toFixed(1) : '0.0',
          diffPct
        }
      })
    return lista
  }, [produccionesPermitidas, mesDesde, mesHasta, gallinasPonedorasActivas, data])

  function eliminarMesProduccion(mes) {
    const regs = (data?.produccion || []).filter((p) => (p.fecha || '').startsWith(mes))
    if (regs.length === 0) return
    if (!confirm(`¿Eliminar los ${regs.length} registro(s) de recolección del mes ${mes}? Esta acción limpiará ese mes del reporte.`)) return
    for (const r of regs) {
      remove('produccion', r.id)
    }
    registrarAuditoria({
      entidad: 'produccion',
      entidad_id: mes,
      accion: 'limpieza_mes',
      detalle: `Eliminación de ${regs.length} registros de producción del mes ${mes}`,
      anterior: { registros: regs.length },
      nuevo: null,
      usuario_id: user?.id
    })
    setVersion((v) => v + 1)
  }

  const totalGlobalHuevos = comparativaMeses.reduce((s, m) => s + m.total, 0)
  const aptosGlobalHuevos = comparativaMeses.reduce((s, m) => s + m.aptos, 0)
  const totalGlobalGastosUSD = comparativaMeses.reduce((s, m) => s + (m.gastosUSD || 0), 0)
  const maxMesGlobal = Math.max(...comparativaMeses.map((m) => m.total), 1)

  const finMesSeleccionado = useMemo(
    () => calcularResumenIntegral(data, `${mesSeleccionado}-01`, `${mesSeleccionado}-31`),
    [data, mesSeleccionado]
  )
  const listaGastosMes = useMemo(() => {
    return (data?.finanzas || [])
      .filter((f) => f.tipo === 'gasto' && (f.fecha || '').startsWith(mesSeleccionado))
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
  }, [data?.finanzas, mesSeleccionado])

  /* -------------------------------------------------------------
   * ENGORDE EN REPORTE MENSUAL CONSOLIDADO
   * ----------------------------------------------------------- */
  const engordeComparativaMeses = useMemo(() => {
    const lotesEngorde = (data?.lotes || []).filter((l) => !l.eliminado && l.tipo_ave === 'engorde')
    if (lotesEngorde.length === 0) return []
    const idsEngorde = new Set(lotesEngorde.map((l) => l.id))
    const mesesSet = new Set()

    for (const l of lotesEngorde) {
      const mIng = (l.fecha_ingreso || '').slice(0, 7)
      if (mIng) mesesSet.add(mIng)
      const mCierre = (l.fecha_cierre || '').slice(0, 7)
      if (mCierre) mesesSet.add(mCierre)
    }
    for (const m of data?.movimientos || []) {
      if (idsEngorde.has(m.lote_id) && m.fecha) mesesSet.add(m.fecha.slice(0, 7))
    }
    for (const c of data?.movimientos_insumos || []) {
      if (c.tipo === 'consumo' && idsEngorde.has(c.lote_id) && c.fecha) mesesSet.add(c.fecha.slice(0, 7))
    }
    for (const f of data?.finanzas || []) {
      if ((idsEngorde.has(f.lote_id) || f.linea === 'Engorde') && f.fecha) mesesSet.add(f.fecha.slice(0, 7))
    }

    return [...mesesSet]
      .filter((mes) => (!mesDesde || mes >= mesDesde) && (!mesHasta || mes <= mesHasta))
      .sort((a, b) => a.localeCompare(b))
      .map((mes) => {
        const finMes = calcularResumenIntegral(data, `${mes}-01`, `${mes}-31`)
        const movsMes = (data?.movimientos || []).filter((m) => idsEngorde.has(m.lote_id) && (m.fecha || '').startsWith(mes))
        const bajas = movsMes.filter((m) => m.tipo === 'mortalidad').reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
        const retiradas = movsMes.filter((m) => ['beneficio', 'venta', 'descarte'].includes(m.tipo)).reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
        const kgBeneficio = movsMes.filter((m) => ['beneficio', 'venta'].includes(m.tipo)).reduce((s, m) => s + (Number(m.peso_total_kg) || 0), 0)
        const consumosMes = (data?.movimientos_insumos || []).filter((c) => c.tipo === 'consumo' && idsEngorde.has(c.lote_id) && (c.fecha || '').startsWith(mes))
        const kgAlimento = consumosMes.reduce((s, c) => s + (Number(c.cantidad_kg) || 0), 0)
        const lotesActivosMes = lotesEngorde.filter((l) => {
          const ing = (l.fecha_ingreso || '').slice(0, 7)
          const cie = (l.fecha_cierre || '').slice(0, 7)
          const tieneMovMes = movsMes.some((m) => m.lote_id === l.id)
          const tieneConsMes = consumosMes.some((c) => c.lote_id === l.id)
          const tieneFinMes = (data?.finanzas || []).some((f) => f.lote_id === l.id && (f.fecha || '').startsWith(mes))
          if (tieneMovMes || tieneConsMes || tieneFinMes) return true
          if (ing && ing > mes) return false
          if (l.estado === 'cerrado' && cie && cie < mes) return false
          return true
        })

        return {
          mes,
          lotesEnMes: lotesActivosMes.length,
          lotesLista: lotesActivosMes.map((l) => ({
            id: l.id,
            codigo: l.codigo,
            estado: l.estado,
            galpon: galponById[l.galpon_id]?.nombre || ''
          })),
          bajas,
          retiradas,
          kgBeneficio,
          kgAlimento,
          ingresosUSD: finMes.engorde.ingresos.USD,
          ingresosBs: finMes.engorde.ingresos.Bs,
          gastosUSD: finMes.engorde.gastos.USD,
          gastosBs: finMes.engorde.gastos.Bs,
          resultadoUSD: finMes.engorde.resultado.USD,
          resultadoBs: finMes.engorde.resultado.Bs
        }
      })
  }, [data, mesDesde, mesHasta])

  const engordeLotesMes = useMemo(() => {
    const lotesEngorde = (data?.lotes || []).filter((l) => !l.eliminado && l.tipo_ave === 'engorde')
    const finMes = (data?.finanzas || []).filter((f) => (f.fecha || '').startsWith(mesSeleccionado))
    const insMes = (data?.movimientos_insumos || []).filter((m) => (m.fecha || '').startsWith(mesSeleccionado))

    return lotesEngorde
      .filter((l) => {
        const ing = (l.fecha_ingreso || '').slice(0, 7)
        const cie = (l.fecha_cierre || '').slice(0, 7)
        const tieneMovMes = (data?.movimientos || []).some((m) => m.lote_id === l.id && (m.fecha || '').startsWith(mesSeleccionado))
        const tieneFinMes = finMes.some((f) => f.lote_id === l.id)
        const tieneInsMes = insMes.some((m) => m.lote_id === l.id)
        if (tieneMovMes || tieneFinMes || tieneInsMes) return true
        if (ing && ing > mesSeleccionado) return false
        if (l.estado === 'cerrado' && cie && cie < mesSeleccionado) return false
        return true
      })
      .map((l) => {
        const statsAcum = calcularEstadisticasLote(l, data?.movimientos || [])
        const movsMesLote = (data?.movimientos || []).filter((m) => m.lote_id === l.id && (m.fecha || '').startsWith(mesSeleccionado))
        const bajasMes = movsMesLote.filter((m) => m.tipo === 'mortalidad').reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
        const retiradasMes = movsMesLote.filter((m) => ['beneficio', 'venta', 'descarte'].includes(m.tipo)).reduce((s, m) => s + (Number(m.cantidad) || 0), 0)
        const kgBeneficioMes = movsMesLote.filter((m) => ['beneficio', 'venta'].includes(m.tipo)).reduce((s, m) => s + (Number(m.peso_total_kg) || 0), 0)
        const fin = resumenFinancieroLote(l.id, finMes, insMes)
        const pesajes = (data?.pesajes || [])
          .filter((p) => p.lote_id === l.id && (p.fecha || '') <= `${mesSeleccionado}-31`)
          .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
        return {
          lote: l,
          galpon: galponById[l.galpon_id],
          edad: calcularEdadLote(l),
          statsAcum,
          bajasMes,
          retiradasMes,
          kgBeneficioMes,
          ultimoPeso: pesajes[0]?.peso_promedio_kg || null,
          fin
        }
      })
  }, [data, mesSeleccionado, galponById])

  /* -------------------------------------------------------------
   * REPORTE MENSUAL DE INGRESOS Y EGRESOS CON %
   * ----------------------------------------------------------- */
  const reporteIngresosEgresosMensual = useMemo(() => {
    const mesesSet = new Set()
    for (const f of data?.finanzas || []) {
      const mes = (f.fecha || '').slice(0, 7)
      if (mes) mesesSet.add(mes)
    }
    for (const m of data?.movimientos_insumos || []) {
      if (m.tipo !== 'consumo') continue
      const mes = (m.fecha || '').slice(0, 7)
      if (mes) mesesSet.add(mes)
    }

    const mesesOrdenados = [...mesesSet]
      .filter((mes) => (!mesDesde || mes >= mesDesde) && (!mesHasta || mes <= mesHasta))
      .sort((a, b) => a.localeCompare(b))

    const catIngMap = {}
    const catEgrMap = {}

    const filasBase = mesesOrdenados.map((mes) => {
      const finMes = (data?.finanzas || []).filter((f) => {
        if (!(f.fecha || '').startsWith(mes)) return false
        if (lineaFinReporte !== 'todas') {
          const lin = f.linea || 'General'
          if (lin !== lineaFinReporte) return false
        }
        return true
      })

      const consumosMes = (data?.movimientos_insumos || []).filter((m) => {
        if (m.tipo !== 'consumo' || !(m.fecha || '').startsWith(mes)) return false
        if (lineaFinReporte !== 'todas') {
          const lote = loteById[m.lote_id]
          const lin = lote ? (lote.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras') : 'General'
          if (lin !== lineaFinReporte) return false
        }
        return true
      })

      let ingresosUSD = 0
      let ingresosBs = 0
      let otrosGastosUSD = 0
      let otrosGastosBs = 0
      let comprasUSD = 0
      let comprasBs = 0

      for (const f of finMes) {
        const mon = f.moneda === 'Bs' ? 'Bs' : 'USD'
        const monto = Number(f.monto) || 0
        const cat = f.categoria || (f.tipo === 'ingreso' ? 'Otros ingresos' : 'Otros gastos')
        if (f.tipo === 'ingreso') {
          if (mon === 'Bs') ingresosBs += monto
          else ingresosUSD += monto
          if (!catIngMap[cat]) catIngMap[cat] = { categoria: cat, USD: 0, Bs: 0 }
          catIngMap[cat][mon] += monto
        } else {
          if (f.es_compra_inventario) {
            if (mon === 'Bs') comprasBs += monto
            else comprasUSD += monto
          } else {
            if (mon === 'Bs') otrosGastosBs += monto
            else otrosGastosUSD += monto
            if (!catEgrMap[cat]) catEgrMap[cat] = { categoria: cat, USD: 0, Bs: 0 }
            catEgrMap[cat][mon] += monto
          }
        }
      }

      let alimentoUSD = 0
      let alimentoBs = 0
      for (const c of consumosMes) {
        const mon = c.moneda === 'Bs' ? 'Bs' : 'USD'
        const costo = Number(c.costo_total) || 0
        if (mon === 'Bs') alimentoBs += costo
        else alimentoUSD += costo
        if (!catEgrMap['Alimento / Insumos consumidos']) {
          catEgrMap['Alimento / Insumos consumidos'] = { categoria: 'Alimento / Insumos consumidos', USD: 0, Bs: 0 }
        }
        catEgrMap['Alimento / Insumos consumidos'][mon] += costo
      }

      const egresosUSD = otrosGastosUSD + alimentoUSD
      const egresosBs = otrosGastosBs + alimentoBs
      const resultadoUSD = ingresosUSD - egresosUSD
      const resultadoBs = ingresosBs - egresosBs

      return {
        mes,
        ingresosUSD,
        ingresosBs,
        egresosUSD,
        egresosBs,
        alimentoUSD,
        alimentoBs,
        otrosGastosUSD,
        otrosGastosBs,
        comprasUSD,
        comprasBs,
        resultadoUSD,
        resultadoBs
      }
    })

    const totalIngresosUSD = filasBase.reduce((s, r) => s + r.ingresosUSD, 0)
    const totalIngresosBs = filasBase.reduce((s, r) => s + r.ingresosBs, 0)
    const totalEgresosUSD = filasBase.reduce((s, r) => s + r.egresosUSD, 0)
    const totalEgresosBs = filasBase.reduce((s, r) => s + r.egresosBs, 0)
    const totalComprasUSD = filasBase.reduce((s, r) => s + r.comprasUSD, 0)
    const totalComprasBs = filasBase.reduce((s, r) => s + r.comprasBs, 0)
    const totalAlimentoUSD = filasBase.reduce((s, r) => s + r.alimentoUSD, 0)
    const totalOtrosGastosUSD = filasBase.reduce((s, r) => s + r.otrosGastosUSD, 0)
    const totalResultadoUSD = totalIngresosUSD - totalEgresosUSD
    const totalResultadoBs = totalIngresosBs - totalEgresosBs

    const filas = filasBase.map((r, idx, arr) => {
      const prev = idx > 0 ? arr[idx - 1] : null
      const pctDelTotalIngresos = totalIngresosUSD > 0 ? (r.ingresosUSD / totalIngresosUSD) * 100 : 0
      const pctDelTotalEgresos = totalEgresosUSD > 0 ? (r.egresosUSD / totalEgresosUSD) * 100 : 0
      const varIngresosPct = prev && prev.ingresosUSD > 0 ? ((r.ingresosUSD - prev.ingresosUSD) / prev.ingresosUSD) * 100 : null
      const varEgresosPct = prev && prev.egresosUSD > 0 ? ((r.egresosUSD - prev.egresosUSD) / prev.egresosUSD) * 100 : null
      const margenPct = r.ingresosUSD > 0 ? (r.resultadoUSD / r.ingresosUSD) * 100 : null
      const ratioEgresoIngresoPct = r.ingresosUSD > 0 ? (r.egresosUSD / r.ingresosUSD) * 100 : null
      return {
        ...r,
        pctDelTotalIngresos,
        pctDelTotalEgresos,
        varIngresosPct,
        varEgresosPct,
        margenPct,
        ratioEgresoIngresoPct
      }
    })

    const maxMontoBar = Math.max(
      ...filas.map((f) => Math.max(f.ingresosUSD, f.egresosUSD)),
      1
    )

    const categoriasIngresos = Object.values(catIngMap)
      .sort((a, b) => b.USD - a.USD)
      .map((c) => ({
        ...c,
        pct: totalIngresosUSD > 0 ? (c.USD / totalIngresosUSD) * 100 : 0
      }))

    const categoriasEgresos = Object.values(catEgrMap)
      .sort((a, b) => b.USD - a.USD)
      .map((c) => ({
        ...c,
        pct: totalEgresosUSD > 0 ? (c.USD / totalEgresosUSD) * 100 : 0
      }))

    return {
      filas,
      totalIngresosUSD,
      totalIngresosBs,
      totalEgresosUSD,
      totalEgresosBs,
      totalComprasUSD,
      totalComprasBs,
      totalAlimentoUSD,
      totalOtrosGastosUSD,
      totalResultadoUSD,
      totalResultadoBs,
      margenTotalPct: totalIngresosUSD > 0 ? (totalResultadoUSD / totalIngresosUSD) * 100 : 0,
      ratioTotalPct: totalIngresosUSD > 0 ? (totalEgresosUSD / totalIngresosUSD) * 100 : 0,
      maxMontoBar,
      categoriasIngresos,
      categoriasEgresos
    }
  }, [data?.finanzas, data?.movimientos_insumos, mesDesde, mesHasta, lineaFinReporte, loteById])

  /* -------------------------------------------------------------
   * REPORTE RANGO PERSONALIZADO (Desde - Hasta)
   * ----------------------------------------------------------- */
  const prodsRango = useMemo(() => {
    return produccionesPermitidas.filter((p) => {
      if (rangoDesde && p.fecha < rangoDesde) return false
      if (rangoHasta && p.fecha > rangoHasta) return false
      return true
    })
  }, [produccionesPermitidas, rangoDesde, rangoHasta])

  const totalHuevosRango = prodsRango.reduce((s, p) => s + (p.total_huevos || 0), 0)
  const aptosRango = prodsRango.reduce((s, p) => s + (p.aptos || 0), 0)
  const rotosRango = prodsRango.reduce((s, p) => s + (p.rotos || 0), 0)
  const suciosRango = prodsRango.reduce((s, p) => s + (p.sucios || 0), 0)
  const cubetasRango = Math.floor(totalHuevosRango / 30)
  const pctAptosRango = totalHuevosRango > 0 ? Math.round((aptosRango / totalHuevosRango) * 100) : 0

  const diasEnRango = useMemo(() => {
    const mapa = {}
    prodsRango.forEach((p) => {
      if (!mapa[p.fecha]) {
        mapa[p.fecha] = { fecha: p.fecha, total: 0, aptos: 0, rotos: 0, sucios: 0, count: 0 }
      }
      mapa[p.fecha].total += p.total_huevos || 0
      mapa[p.fecha].aptos += p.aptos || 0
      mapa[p.fecha].rotos += p.rotos || 0
      mapa[p.fecha].sucios += p.sucios || 0
      mapa[p.fecha].count += 1
    })
    return Object.values(mapa).sort((a, b) => b.fecha.localeCompare(a.fecha))
  }, [prodsRango])

  const rendimientoLotesRango = useMemo(() => {
    const agrupado = {}
    prodsRango.forEach((p) => {
      if (!agrupado[p.lote_id]) {
        agrupado[p.lote_id] = { total: 0, aptos: 0, rotos: 0, sucios: 0, count: 0 }
      }
      agrupado[p.lote_id].total += p.total_huevos || 0
      agrupado[p.lote_id].aptos += p.aptos || 0
      agrupado[p.lote_id].rotos += p.rotos || 0
      agrupado[p.lote_id].sucios += p.sucios || 0
      agrupado[p.lote_id].count += 1
    })
    return Object.entries(agrupado)
      .map(([id, val]) => {
        const lote = loteById[id]
        const galpon = galponById[lote?.galpon_id]
        const pctDelTotal = totalHuevosRango > 0 ? ((val.total / totalHuevosRango) * 100).toFixed(1) : '0'
        return { id, lote, galpon, ...val, pctDelTotal }
      })
      .sort((a, b) => b.total - a.total)
  }, [prodsRango, loteById, galponById, totalHuevosRango])

  /* -------------------------------------------------------------
   * EXPORTAR CSV
   * ----------------------------------------------------------- */
  function exportarCSV() {
    let filas = []
    let nombreArchivo = `reporte_recoleccion_${tab}_${hoyISO()}.csv`

    if (tab === 'por_lote') {
      const lotesBase = (data.lotes || []).filter((l) => !l.eliminado)
      const lotesExport = loteReporteId ? lotesBase.filter((l) => l.id === loteReporteId) : lotesBase
      const finFilt = filtrarLotePorFecha
        ? (data.finanzas || []).filter((f) => (!rangoDesde || f.fecha >= rangoDesde) && (!rangoHasta || f.fecha <= rangoHasta))
        : (data.finanzas || [])
      const insFilt = filtrarLotePorFecha
        ? (data.movimientos_insumos || []).filter((m) => (!rangoDesde || m.fecha >= rangoDesde) && (!rangoHasta || m.fecha <= rangoHasta))
        : (data.movimientos_insumos || [])
      nombreArchivo = filtrarLotePorFecha
        ? `reporte_lotes_${rangoDesde || 'inicio'}_al_${rangoHasta || 'hoy'}.csv`
        : `reporte_lotes_historico_${hoyISO()}.csv`
      filas = [
        ['Lote', 'Linea', 'Estado', 'Edad', 'Inicial', 'Vivas', 'Bajas', 'Mortalidad %', 'Retiradas', 'Alimento (kg)', 'Costo Alimento (USD)', 'Otros Gastos (USD)', 'Ingresos (USD)', 'Resultado (USD)', 'Ingresos (Bs)', 'Gastos (Bs)', 'Resultado (Bs)']
      ]
      for (const l of lotesExport) {
        const st = calcularEstadisticasLote(l, data.movimientos || [])
        const edad = calcularEdadLote(l)
        const fin = resumenFinancieroLote(l.id, finFilt, insFilt)
        filas.push([
          l.codigo,
          l.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras',
          l.estado,
          edad.texto,
          st.inicial,
          st.vivas,
          st.bajas,
          `${st.mortalidadPct.toFixed(1)}%`,
          st.retiradas,
          fin.kgConsumidos.toFixed(1),
          fin.costoAlimento.USD.toFixed(2),
          fin.otrosGastos.USD.toFixed(2),
          fin.ingresos.USD.toFixed(2),
          fin.resultado.USD.toFixed(2),
          fin.ingresos.Bs.toFixed(2),
          fin.gastosTotales.Bs.toFixed(2),
          fin.resultado.Bs.toFixed(2)
        ])
      }
    } else if (tab === 'general' || tab === 'por_linea') {
      const res = calcularResumenIntegral(data, rangoDesde, rangoHasta)
      nombreArchivo = `reporte_${tab}_${rangoDesde || 'inicio'}_al_${rangoHasta || 'hoy'}.csv`
      filas = [
        ['Concepto', 'USD', 'Bs'],
        ['Ingresos Totales', res.ingresos.USD.toFixed(2), res.ingresos.Bs.toFixed(2)],
        ['Gastos Operativos', res.gastosOperativos.USD.toFixed(2), res.gastosOperativos.Bs.toFixed(2)],
        ['Costo Alimento Consumido', res.costoAlimentoConsumido.USD.toFixed(2), res.costoAlimentoConsumido.Bs.toFixed(2)],
        ['Compras de Inventario', res.comprasInventario.USD.toFixed(2), res.comprasInventario.Bs.toFixed(2)],
        ['Resultado Neto', res.resultadoNeto.USD.toFixed(2), res.resultadoNeto.Bs.toFixed(2)],
        ['Resultado Engorde', res.engorde.resultado.USD.toFixed(2), res.engorde.resultado.Bs.toFixed(2)],
        ['Resultado Ponedoras', res.ponedoras.resultado.USD.toFixed(2), res.ponedoras.resultado.Bs.toFixed(2)]
      ]
    } else if (tab === 'diario') {
      filas = [
        ['Fecha', 'Lote', 'Galpon', 'Total Huevos', 'Aptos', 'Rotos', 'Sucios', 'Panales (30u)']
      ]
      prodsDia.forEach((p) => {
        const l = loteById[p.lote_id]
        filas.push([
          p.fecha,
          l?.codigo || p.lote_id,
          galponById[l?.galpon_id]?.nombre || '',
          p.total_huevos,
          p.aptos,
          p.rotos,
          p.sucios,
          Math.floor(p.total_huevos / 30)
        ])
      })
    } else if (tab === 'semanal') {
      filas = [['Fecha', 'Total Huevos', 'Aptos', 'Mermas', 'Panales (30u)', '% Postura']]
      diasSemana.forEach((d) => {
        filas.push([d.fecha, d.total, d.aptos, d.mermas, d.cubetas, `${d.postura}%`])
      })
    } else if (tab === 'rango') {
      nombreArchivo = `reporte_rango_${rangoDesde || 'inicio'}_al_${rangoHasta || 'hoy'}.csv`
      filas = [['Fecha', 'Total Huevos', 'Aptos', 'Rotos + Sucios', 'Panales (30u)', '% Aptos']]
      diasEnRango.forEach((d) => {
        filas.push([
          formatFecha(d.fecha),
          d.total,
          d.aptos,
          d.rotos + d.sucios,
          Math.floor(d.total / 30),
          d.total > 0 ? `${Math.round((d.aptos / d.total) * 100)}%` : '0%'
        ])
      })
    } else if (tab === 'ingresos_egresos') {
      nombreArchivo = `reporte_ingresos_egresos_mensual_${hoyISO()}.csv`
      filas = [
        ['Mes', 'Ingresos (USD)', '% Ingresos del Periodo', 'Var % Ingresos vs Mes Ant.', 'Egresos Reales (USD)', '% Egresos del Periodo', 'Var % Egresos vs Mes Ant.', 'Compras Inventario (USD)', 'Resultado Neto (USD)', 'Margen %', 'Egreso/Ingreso %', 'Ingresos (Bs)', 'Egresos (Bs)', 'Resultado (Bs)']
      ]
      reporteIngresosEgresosMensual.filas.forEach((r) => {
        filas.push([
          r.mes,
          r.ingresosUSD.toFixed(2),
          `${r.pctDelTotalIngresos.toFixed(1)}%`,
          r.varIngresosPct !== null ? `${r.varIngresosPct.toFixed(1)}%` : '-',
          r.egresosUSD.toFixed(2),
          `${r.pctDelTotalEgresos.toFixed(1)}%`,
          r.varEgresosPct !== null ? `${r.varEgresosPct.toFixed(1)}%` : '-',
          r.comprasUSD.toFixed(2),
          r.resultadoUSD.toFixed(2),
          r.margenPct !== null ? `${r.margenPct.toFixed(1)}%` : '-',
          r.ratioEgresoIngresoPct !== null ? `${r.ratioEgresoIngresoPct.toFixed(1)}%` : '-',
          r.ingresosBs.toFixed(2),
          r.egresosBs.toFixed(2),
          r.resultadoBs.toFixed(2)
        ])
      })
    } else if (tab === 'mensual' && verTodosMeses) {
      nombreArchivo = `comparativa_mensual_ponedoras_${hoyISO()}.csv`
      filas = [['Mes', 'Total Huevos', 'Aptos', '% Aptos', 'Rotos', 'Sucios', 'Cartones (30u)', 'Promedio Diario', '% Postura Mensual', 'Gastos (USD)', 'Gastos (Bs)', 'Variacion vs Mes Anterior']]
      comparativaMeses.forEach((m) => {
        filas.push([
          m.mes,
          m.total,
          m.aptos,
          `${m.pctAptos}%`,
          m.rotos,
          m.sucios,
          m.cubetas,
          m.promedioDiario,
          `${m.posturaDiariaPct}%`,
          (m.gastosUSD || 0).toFixed(2),
          (m.gastosBs || 0).toFixed(2),
          m.diffPct !== null ? `${m.diffPct}%` : '-'
        ])
      })
    } else {
      filas = [
        ['Lote', 'Galpon', 'Total Huevos', 'Aptos', 'Mermas', 'Panales (30u)', '% Del Total', '% Postura Media']
      ]
      rendimientoLotesMes.forEach((r) => {
        filas.push([
          r.lote?.codigo || r.id,
          r.galpon?.nombre || '',
          r.total,
          r.aptos,
          r.rotos + r.sucios,
          Math.floor(r.total / 30),
          `${r.pctDelTotal}%`,
          `${r.posturaMedia}%`
        ])
      })
    }

    const contenidoCSV = '\uFEFF' + filas.map((e) => e.join(';')).join('\n')
    const blob = new Blob([contenidoCSV], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', nombreArchivo)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <>
      <PageHeader
        title="Reportes de Producción"
        subtitle="Métricas consolidadas, análisis de rendimiento de postura y exportación"
        tag="Analítica y Rendimiento Hen-Day"
        bgImage="./images/header_reportes.jpg"
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              className="btn btn-outline"
              style={{ color: '#ffffff', borderColor: 'rgba(255, 255, 255, 0.4)', background: 'rgba(255, 255, 255, 0.15)' }}
              onClick={exportarCSV}
            >
              <Download size={16} /> Exportar CSV
            </button>
            <button className="btn btn-secondary" onClick={() => window.print()}>
              <Printer size={16} /> Imprimir / PDF
            </button>
          </div>
        }
      />

      <div className="tabs">
        <button className={`tab-btn ${tab === 'general' ? 'active' : ''}`} onClick={() => setTab('general')}>
          <BarChart3 size={16} /> General
        </button>
        <button className={`tab-btn ${tab === 'por_linea' ? 'active' : ''}`} onClick={() => setTab('por_linea')}>
          <Layers size={16} /> Por Línea
        </button>
        <button className={`tab-btn ${tab === 'por_lote' ? 'active' : ''}`} onClick={() => setTab('por_lote')}>
          <FileText size={16} /> Por Lote
        </button>
        <button
          className={`tab-btn ${tab === 'diario' ? 'active' : ''}`}
          onClick={() => setTab('diario')}
        >
          <Calendar size={16} /> Huevos Diario
        </button>
        <button
          className={`tab-btn ${tab === 'semanal' ? 'active' : ''}`}
          onClick={() => setTab('semanal')}
        >
          <BarChart3 size={18} /> Reporte Semanal
        </button>
        <button
          className={`tab-btn ${tab === 'mensual' ? 'active' : ''}`}
          onClick={() => setTab('mensual')}
        >
          <TrendingUp size={18} /> Reporte Mensual Consolidado
        </button>
        <button
          className={`tab-btn ${tab === 'ingresos_egresos' ? 'active' : ''}`}
          onClick={() => setTab('ingresos_egresos')}
        >
          <DollarSign size={16} /> Ingresos y Egresos (%)
        </button>
        <button
          className={`tab-btn ${tab === 'rango' ? 'active' : ''}`}
          onClick={() => setTab('rango')}
        >
          <Calendar size={18} /> Rango Desde - Hasta
        </button>
      </div>

      {(tab === 'general' || tab === 'por_linea' || tab === 'por_lote') && (
        <ReportesIntegrales
          modo={tab}
          data={data}
          desde={rangoDesde}
          setDesde={setRangoDesde}
          hasta={rangoHasta}
          setHasta={setRangoHasta}
          loteId={loteReporteId}
          setLoteId={setLoteReporteId}
          filtrarLotePorFecha={filtrarLotePorFecha}
          setFiltrarLotePorFecha={setFiltrarLotePorFecha}
        />
      )}

      {/* ==================== REPORTE DIARIO ==================== */}
      {tab === 'diario' && (
        <>
          <div className="card" style={{ marginBottom: '20px', padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span className="muted">Seleccionar Fecha:</span>
              <input
                type="date"
                value={fechaDiaria}
                onChange={(e) => setFechaDiaria(e.target.value)}
                max={hoyISO()}
                style={{ width: 'auto' }}
              />
              <span className="badge badge-gray">{formatFecha(fechaDiaria)}</span>
            </div>
          </div>

          <div className="stat-grid">
            <StatCard
              label="Huevos Recolectados"
              value={`${totalHuevosDia.toLocaleString('es-CO')} u.`}
              hint={
                diffAyerPct !== null
                  ? `${Number(diffAyerPct) >= 0 ? '+' : ''}${diffAyerPct}% vs ayer (${totalHuevosAyer.toLocaleString('es-CO')} u.)`
                  : 'Sin registro del día anterior'
              }
              tone="green"
              icon={Egg}
            />
            <StatCard
              label="Panales / Cubetas (30u)"
              value={`${cubetasDia} cubetas`}
              hint={`Sobrante: ${totalHuevosDia % 30} unidades`}
              tone="gold"
              icon={Layers}
            />
            <StatCard
              label="% Huevos Aptos (Comerciales)"
              value={`${pctAptosDia}%`}
              hint={`Aptos: ${aptosDia.toLocaleString('es-CO')} · Mermas: ${rotosDia + suciosDia}`}
              tone="blue"
              icon={CheckCircle}
            />
            <StatCard
              label="Tasa de Postura Hen-Day"
              value={`${posturaDiaPct}%`}
              hint={`Base: ${gallinasPonedorasActivas.toLocaleString('es-CO')} gallinas activas`}
              tone="purple"
              icon={TrendingUp}
            />
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <h3>Detalle de Recolección del Día ({formatFecha(fechaDiaria)})</h3>
            </div>
            <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
              <table>
                <thead>
                  <tr>
                    <th>Lote</th>
                    <th>Galpón</th>
                    <th style={{ textAlign: 'right' }}>Gallinas Activas</th>
                    <th style={{ textAlign: 'right' }}>Total Huevos</th>
                    <th style={{ textAlign: 'right' }}>Cubetas (30u)</th>
                    <th style={{ textAlign: 'right' }}>Aptos</th>
                    <th style={{ textAlign: 'right' }}>Rotos</th>
                    <th style={{ textAlign: 'right' }}>Sucios</th>
                    <th style={{ textAlign: 'center' }}>% Postura Lote</th>
                    <th>Observaciones</th>
                  </tr>
                </thead>
                <tbody>
                  {prodsDia.length === 0 ? (
                    <tr>
                      <td colSpan={10}>
                        <EmptyState>No hay recolección registrada para esta fecha ({formatFecha(fechaDiaria)}).</EmptyState>
                      </td>
                    </tr>
                  ) : (
                    prodsDia.map((p) => {
                      const lote = loteById[p.lote_id]
                      const posturaLote = lote && lote.existencias > 0
                        ? ((p.total_huevos / lote.existencias) * 100).toFixed(1)
                        : null

                      return (
                        <tr key={p.id}>
                          <td><strong>{lote?.codigo || p.lote_id}</strong> ({lote?.raza || 'Ponedora'})</td>
                          <td>{galponById[lote?.galpon_id]?.nombre || '-'}</td>
                          <td style={{ textAlign: 'right' }}>{(lote?.existencias ?? 0).toLocaleString('es-CO')}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700, fontSize: '1rem' }}>
                            {(p.total_huevos || 0).toLocaleString('es-CO')}
                          </td>
                          <td style={{ textAlign: 'right', color: 'var(--accent-gold)' }}>
                            <strong>{Math.floor((p.total_huevos || 0) / 30)}</strong>
                          </td>
                          <td style={{ textAlign: 'right', color: '#047857' }}>{(p.aptos || 0).toLocaleString('es-CO')}</td>
                          <td style={{ textAlign: 'right', color: (p.rotos || 0) > 0 ? 'var(--accent-red)' : 'inherit' }}>
                            {p.rotos || 0}
                          </td>
                          <td style={{ textAlign: 'right', color: (p.sucios || 0) > 0 ? 'var(--accent-orange)' : 'inherit' }}>
                            {p.sucios || 0}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            {posturaLote ? (
                              <Badge tone={Number(posturaLote) >= 80 ? 'green' : 'gold'}>
                                {posturaLote}%
                              </Badge>
                            ) : '-'}
                          </td>
                          <td>
                            <span className="muted">{p.observaciones || '-'}</span>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: '20px' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <h3>Lotes de Engorde en la Semana ({formatFecha(diasSemana[0]?.fecha)} — {formatFecha(diasSemana[6]?.fecha)})</h3>
            </div>
            <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
              <table>
                <thead>
                  <tr>
                    <th>Lote</th>
                    <th>Galpón / Estado</th>
                    <th style={{ textAlign: 'right' }}>Inicial / Vivas</th>
                    <th style={{ textAlign: 'right' }}>Bajas (Sem. / Acum.)</th>
                    <th style={{ textAlign: 'right' }}>Benef. / Vend. (Sem.)</th>
                    <th style={{ textAlign: 'right' }}>Últ. Peso Prom.</th>
                    <th style={{ textAlign: 'right' }}>Alimento (Sem.)</th>
                    <th style={{ textAlign: 'right' }}>Otros Gastos</th>
                    <th style={{ textAlign: 'right' }}>Ingresos</th>
                    <th style={{ textAlign: 'right' }}>Resultado Sem.</th>
                  </tr>
                </thead>
                <tbody>
                  {engordeLotesSemana.length === 0 ? (
                    <tr>
                      <td colSpan={10}>
                        <EmptyState>No hubo lotes de engorde activos ni movimientos en esta semana.</EmptyState>
                      </td>
                    </tr>
                  ) : (
                    engordeLotesSemana.map((item) => (
                      <tr key={item.lote.id}>
                        <td>
                          <strong>{item.lote.codigo}</strong>
                          <div className="muted" style={{ fontSize: '0.72rem' }}>{item.lote.raza || 'Engorde'} · {item.edad.texto}</div>
                        </td>
                        <td>
                          {item.galpon?.nombre || '-'}
                          <div><Badge tone={item.lote.estado === 'activo' ? 'green' : 'gray'}>{item.lote.estado}</Badge></div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <strong>{item.statsAcum.vivas.toLocaleString('es-CO')}</strong> / {item.statsAcum.inicial.toLocaleString('es-CO')}
                        </td>
                        <td style={{ textAlign: 'right', color: item.bajasSem > 0 ? '#dc2626' : 'inherit' }}>
                          {item.bajasSem} <span className="muted" style={{ fontSize: '0.72rem' }}>({item.statsAcum.bajas} · {item.statsAcum.mortalidadPct.toFixed(1)}%)</span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {item.retiradasSem}
                          {item.kgBeneficioSem > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{item.kgBeneficioSem.toFixed(1)} kg</div>}
                        </td>
                        <td style={{ textAlign: 'right' }}>{item.ultimoPeso ? `${item.ultimoPeso} kg` : '-'}</td>
                        <td style={{ textAlign: 'right' }}>
                          {item.fin.kgConsumidos.toFixed(1)} kg
                          <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(item.fin.costoAlimento.USD, 'USD')}</div>
                        </td>
                        <td style={{ textAlign: 'right' }}>{formatMoneda(item.fin.otrosGastos.USD, 'USD')}</td>
                        <td style={{ textAlign: 'right', color: '#047857', fontWeight: 600 }}>{formatMoneda(item.fin.ingresos.USD, 'USD')}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: item.fin.resultado.USD >= 0 ? '#047857' : '#dc2626' }}>
                          {formatMoneda(item.fin.resultado.USD, 'USD')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ==================== REPORTE SEMANAL ==================== */}
      {tab === 'semanal' && (
        <>
          <div className="card" style={{ marginBottom: '20px', padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span className="muted">Semana que finaliza en:</span>
              <input
                type="date"
                value={fechaSemanal}
                onChange={(e) => setFechaSemanal(e.target.value)}
                max={hoyISO()}
                style={{ width: 'auto' }}
              />
              <span className="badge badge-blue">
                Período: {formatFecha(diasSemana[0]?.fecha)} — {formatFecha(diasSemana[6]?.fecha)}
              </span>
            </div>
          </div>

          <div className="stat-grid">
            <StatCard
              label="Total Huevos de la Semana"
              value={`${totalSemana.toLocaleString('es-CO')} u.`}
              hint={`Cubetas: ${cubetasSemana} panales`}
              tone="green"
              icon={Egg}
            />
            <StatCard
              label="Promedio Diario Semanal"
              value={`${promedioDiarioSemana.toLocaleString('es-CO')} u.`}
              hint="Media de postura por día"
              tone="gold"
              icon={BarChart3}
            />
            <StatCard
              label="Día Pico de Recolección"
              value={mejorDiaSemana ? `${mejorDiaSemana.total.toLocaleString('es-CO')} u.` : '0'}
              hint={mejorDiaSemana ? formatFecha(mejorDiaSemana.fecha) : '-'}
              tone="blue"
              icon={TrendingUp}
            />
            <StatCard
              label="% Aptos Semanales"
              value={totalSemana > 0 ? `${Math.round((aptosSemana / totalSemana) * 100)}%` : '0%'}
              hint={`Mermas de la semana: ${(totalSemana - aptosSemana).toLocaleString('es-CO')} u.`}
              tone="purple"
              icon={CheckCircle}
            />
          </div>

          {/* Gráfico de Barras de la Semana */}
          <div className="card" style={{ marginBottom: '24px' }}>
            <h2>Evolución de Recolección Diaria en la Semana</h2>
            <div className="chart-bar-wrap" style={{ height: '200px' }}>
              {diasSemana.map((d) => (
                <div key={d.fecha} className="chart-bar-item">
                  <span className="chart-value-tip">{d.total > 0 ? d.total : ''}</span>
                  <div
                    className="chart-bar-fill"
                    style={{
                      height: `${Math.max(6, Math.round((d.total / maxDiaSemana) * 100))}%`
                    }}
                    title={`${formatFecha(d.fecha)}: ${d.total} huevos (${d.postura}% postura)`}
                  />
                  <span className="chart-label">{formatFecha(d.fecha).slice(0, 5)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <h3>Tabla Resumen Diario de la Semana</h3>
            </div>
            <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
              <table>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th style={{ textAlign: 'right' }}>Total Huevos</th>
                    <th style={{ textAlign: 'right' }}>Cubetas (30u)</th>
                    <th style={{ textAlign: 'right' }}>Huevos Aptos</th>
                    <th style={{ textAlign: 'right' }}>Mermas (Rotos + Sucios)</th>
                    <th style={{ textAlign: 'center' }}>% Postura Diaria</th>
                  </tr>
                </thead>
                <tbody>
                  {diasSemana.map((d) => (
                    <tr key={d.fecha}>
                      <td><strong>{formatFecha(d.fecha)}</strong></td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{d.total.toLocaleString('es-CO')}</td>
                      <td style={{ textAlign: 'right', color: 'var(--accent-gold)' }}>{d.cubetas}</td>
                      <td style={{ textAlign: 'right', color: '#047857' }}>{d.aptos.toLocaleString('es-CO')}</td>
                      <td style={{ textAlign: 'right', color: d.mermas > 0 ? 'var(--accent-red)' : 'inherit' }}>
                        {d.mermas}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <Badge tone={Number(d.postura) >= 80 ? 'green' : Number(d.postura) > 0 ? 'gold' : 'gray'}>
                          {d.postura}%
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: '20px' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <h3>Lotes de Engorde en la Semana ({formatFecha(diasSemana[0]?.fecha)} — {formatFecha(diasSemana[6]?.fecha)})</h3>
            </div>
            <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
              <table>
                <thead>
                  <tr>
                    <th>Lote</th>
                    <th>Galpón / Estado</th>
                    <th style={{ textAlign: 'right' }}>Inicial / Vivas</th>
                    <th style={{ textAlign: 'right' }}>Bajas (Sem. / Acum.)</th>
                    <th style={{ textAlign: 'right' }}>Benef. / Vend. (Sem.)</th>
                    <th style={{ textAlign: 'right' }}>Últ. Peso Prom.</th>
                    <th style={{ textAlign: 'right' }}>Alimento (Sem.)</th>
                    <th style={{ textAlign: 'right' }}>Otros Gastos</th>
                    <th style={{ textAlign: 'right' }}>Ingresos</th>
                    <th style={{ textAlign: 'right' }}>Resultado Sem.</th>
                  </tr>
                </thead>
                <tbody>
                  {engordeLotesSemana.length === 0 ? (
                    <tr>
                      <td colSpan={10}>
                        <EmptyState>No hubo lotes de engorde activos ni movimientos en esta semana.</EmptyState>
                      </td>
                    </tr>
                  ) : (
                    engordeLotesSemana.map((item) => (
                      <tr key={item.lote.id}>
                        <td>
                          <strong>{item.lote.codigo}</strong>
                          <div className="muted" style={{ fontSize: '0.72rem' }}>{item.lote.raza || 'Engorde'} · {item.edad.texto}</div>
                        </td>
                        <td>
                          {item.galpon?.nombre || '-'}
                          <div><Badge tone={item.lote.estado === 'activo' ? 'green' : 'gray'}>{item.lote.estado}</Badge></div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <strong>{item.statsAcum.vivas.toLocaleString('es-CO')}</strong> / {item.statsAcum.inicial.toLocaleString('es-CO')}
                        </td>
                        <td style={{ textAlign: 'right', color: item.bajasSem > 0 ? '#dc2626' : 'inherit' }}>
                          {item.bajasSem} <span className="muted" style={{ fontSize: '0.72rem' }}>({item.statsAcum.bajas} · {item.statsAcum.mortalidadPct.toFixed(1)}%)</span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {item.retiradasSem}
                          {item.kgBeneficioSem > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{item.kgBeneficioSem.toFixed(1)} kg</div>}
                        </td>
                        <td style={{ textAlign: 'right' }}>{item.ultimoPeso ? `${item.ultimoPeso} kg` : '-'}</td>
                        <td style={{ textAlign: 'right' }}>
                          {item.fin.kgConsumidos.toFixed(1)} kg
                          <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(item.fin.costoAlimento.USD, 'USD')}</div>
                        </td>
                        <td style={{ textAlign: 'right' }}>{formatMoneda(item.fin.otrosGastos.USD, 'USD')}</td>
                        <td style={{ textAlign: 'right', color: '#047857', fontWeight: 600 }}>{formatMoneda(item.fin.ingresos.USD, 'USD')}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: item.fin.resultado.USD >= 0 ? '#047857' : '#dc2626' }}>
                          {formatMoneda(item.fin.resultado.USD, 'USD')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ==================== REPORTE MENSUAL ==================== */}
      {tab === 'mensual' && (
        <>
          <div className="card" style={{ marginBottom: '20px', padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${verTodosMeses ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setVerTodosMeses(true)}
                >
                  Todos los meses (Comparativa Global)
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${!verTodosMeses ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setVerTodosMeses(false)}
                >
                  Mes específico
                </button>
              </div>
              {verTodosMeses ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="muted" style={{ fontSize: '0.82rem' }}>Desde:</span>
                  <input type="month" value={mesDesde} onChange={(e) => setMesDesde(e.target.value)} style={{ width: 'auto' }} />
                  <span className="muted" style={{ fontSize: '0.82rem' }}>Hasta:</span>
                  <input type="month" value={mesHasta} onChange={(e) => setMesHasta(e.target.value)} style={{ width: 'auto' }} />
                  {(mesDesde || mesHasta) && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => { setMesDesde(''); setMesHasta('') }}>
                      Limpiar
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="muted">Seleccionar Mes:</span>
                  <input
                    type="month"
                    value={mesSeleccionado}
                    onChange={(e) => setMesSeleccionado(e.target.value)}
                    style={{ width: 'auto' }}
                  />
                  <span className="badge badge-gold">
                    {new Date(mesSeleccionado + '-02').toLocaleDateString('es-CO', {
                      month: 'long',
                      year: 'numeric'
                    })}
                  </span>
                </div>
              )}
            </div>
          </div>

          {verTodosMeses ? (
            <>
              <div className="stat-grid">
                <StatCard
                  label="Producción Global Histórica"
                  value={`${totalGlobalHuevos.toLocaleString('es-CO')} u.`}
                  hint={`${Math.floor(totalGlobalHuevos / 30).toLocaleString('es-CO')} cartones totales`}
                  tone="green"
                  icon={Egg}
                />
                <StatCard
                  label="Meses Registrados"
                  value={comparativaMeses.length}
                  hint={comparativaMeses.length > 0 ? `Promedio: ${Math.round(totalGlobalHuevos / comparativaMeses.length).toLocaleString('es-CO')} u./mes` : 'Sin datos'}
                  tone="blue"
                  icon={Calendar}
                />
                <StatCard
                  label="% Aptos Global"
                  value={totalGlobalHuevos > 0 ? `${((aptosGlobalHuevos / totalGlobalHuevos) * 100).toFixed(1)}%` : '0%'}
                  hint={`${aptosGlobalHuevos.toLocaleString('es-CO')} huevos comerciales`}
                  tone="gold"
                  icon={CheckCircle}
                />
                <StatCard
                  label="Gastos Totales (USD)"
                  value={formatMoneda(totalGlobalGastosUSD, 'USD')}
                  hint="Suma de gastos en meses listados"
                  tone="red"
                  icon={AlertCircle}
                />
              </div>

              {comparativaMeses.length > 0 && (
                <div className="card" style={{ marginBottom: '20px' }}>
                  <h2 style={{ marginBottom: '12px' }}>Comparativa Mensual de Producción</h2>
                  <div className="chart-bar-wrap" style={{ height: '200px' }}>
                    {comparativaMeses.map((m) => (
                      <div key={m.mes} className="chart-bar-item">
                        <span className="chart-value-tip">{m.total > 0 ? m.total.toLocaleString('es-CO') : ''}</span>
                        <div
                          className="chart-bar-fill"
                          style={{ height: `${Math.max(6, Math.round((m.total / maxMesGlobal) * 100))}%` }}
                          title={`${m.mes}: ${m.total} huevos (${m.cubetas} cartones)`}
                        />
                        <span className="chart-label">{m.mes}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
                  <h3>Tabla Comparativa Global por Mes</h3>
                </div>
                <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Mes</th>
                        <th>Lotes</th>
                        <th style={{ textAlign: 'right' }}>Total Huevos</th>
                        <th style={{ textAlign: 'right' }}>Cartones (30u)</th>
                        <th style={{ textAlign: 'right' }}>Aptos</th>
                        <th style={{ textAlign: 'right' }}>Mermas</th>
                        <th style={{ textAlign: 'right' }}>Prom. Diario</th>
                        <th style={{ textAlign: 'center' }}>% Postura Mensual</th>
                        <th style={{ textAlign: 'right' }}>Gastos del Mes</th>
                        <th style={{ textAlign: 'center' }}>vs. Mes Anterior</th>
                        {esAdmin && <th style={{ textAlign: 'right' }}>Acción</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {comparativaMeses.length === 0 ? (
                        <tr>
                          <td colSpan={esAdmin ? 9 : 8}><EmptyState>No hay registros de producción aún.</EmptyState></td>
                        </tr>
                      ) : (
                        [...comparativaMeses].reverse().map((m) => (
                          <tr key={m.mes}>
                            <td>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ padding: '2px 8px', fontWeight: 700 }}
                                onClick={() => { setMesSeleccionado(m.mes); setVerTodosMeses(false) }}
                                title="Ver detalle del mes"
                              >
                                {m.mes}
                              </button>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                {(m.lotesCodigos || []).length > 0
                                  ? m.lotesCodigos.map((cod) => (
                                    <Badge key={cod} tone="green">{cod}</Badge>
                                  ))
                                  : '-'}
                              </div>
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>{m.total.toLocaleString('es-CO')}</td>
                            <td style={{ textAlign: 'right' }}>{m.cubetas.toLocaleString('es-CO')}</td>
                            <td style={{ textAlign: 'right', color: '#047857' }}>{m.aptos.toLocaleString('es-CO')} ({m.pctAptos}%)</td>
                            <td style={{ textAlign: 'right', color: '#dc2626' }}>{m.mermas.toLocaleString('es-CO')}</td>
                            <td style={{ textAlign: 'right' }}>{m.promedioDiario.toLocaleString('es-CO')} u./d</td>
                            <td style={{ textAlign: 'center' }}>
                              <Badge tone={Number(m.posturaDiariaPct) >= 80 ? 'green' : 'gold'}>
                                {m.posturaDiariaPct}%
                              </Badge>
                            </td>
                            <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>
                              {formatMoneda(m.gastosUSD || 0, 'USD')}
                              {m.gastosBs > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(m.gastosBs, 'Bs')}</div>}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              {m.diffPct !== null ? (
                                <Badge tone={Number(m.diffPct) >= 0 ? 'green' : 'red'}>
                                  {Number(m.diffPct) >= 0 ? `+${m.diffPct}%` : `${m.diffPct}%`}
                                </Badge>
                              ) : '-'}
                            </td>
                            {esAdmin && (
                              <td style={{ textAlign: 'right' }}>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  title={`Eliminar registros de ${m.mes}`}
                                  onClick={() => eliminarMesProduccion(m.mes)}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: '20px' }}>
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
                  <h3>Consolidado Mensual de Lotes de Engorde</h3>
                </div>
                <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Mes</th>
                        <th>Lotes Identificados</th>
                        <th style={{ textAlign: 'right' }}>Bajas</th>
                        <th style={{ textAlign: 'right' }}>Beneficiadas / Vendidas</th>
                        <th style={{ textAlign: 'right' }}>Alimento (kg)</th>
                        <th style={{ textAlign: 'right' }}>Ingresos</th>
                        <th style={{ textAlign: 'right' }}>Gastos</th>
                        <th style={{ textAlign: 'right' }}>Resultado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {engordeComparativaMeses.length === 0 ? (
                        <tr>
                          <td colSpan={8}><EmptyState>No hay actividad registrada en lotes de engorde.</EmptyState></td>
                        </tr>
                      ) : (
                        [...engordeComparativaMeses].reverse().map((e) => (
                          <tr key={e.mes}>
                            <td>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ padding: '2px 8px', fontWeight: 700 }}
                                onClick={() => { setMesSeleccionado(e.mes); setVerTodosMeses(false) }}
                                title="Ver detalle del mes"
                              >
                                {e.mes}
                              </button>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' }}>
                                {(e.lotesLista || []).length > 0 ? (
                                  e.lotesLista.map((l) => (
                                    <Badge key={l.id} tone={l.estado === 'activo' ? 'gold' : 'gray'}>
                                      {l.codigo}{l.galpon ? ` (${l.galpon})` : ''}
                                    </Badge>
                                  ))
                                ) : (
                                  <span className="muted">{e.lotesEnMes} lote(s)</span>
                                )}
                              </div>
                            </td>
                            <td style={{ textAlign: 'right', color: e.bajas > 0 ? '#dc2626' : 'inherit' }}>{e.bajas.toLocaleString('es-CO')}</td>
                            <td style={{ textAlign: 'right' }}>
                              {e.retiradas.toLocaleString('es-CO')} aves
                              {e.kgBeneficio > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{e.kgBeneficio.toFixed(1)} kg</div>}
                            </td>
                            <td style={{ textAlign: 'right' }}>{e.kgAlimento.toFixed(1)} kg</td>
                            <td style={{ textAlign: 'right', color: '#047857', fontWeight: 600 }}>
                              {formatMoneda(e.ingresosUSD, 'USD')}
                              {e.ingresosBs > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(e.ingresosBs, 'Bs')}</div>}
                            </td>
                            <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>
                              {formatMoneda(e.gastosUSD, 'USD')}
                              {e.gastosBs > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(e.gastosBs, 'Bs')}</div>}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: e.resultadoUSD >= 0 ? '#047857' : '#dc2626' }}>
                              {formatMoneda(e.resultadoUSD, 'USD')}
                              {e.resultadoBs !== 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(e.resultadoBs, 'Bs')}</div>}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <>

              <div className="stat-grid">
                <StatCard
                  label="Producción Total del Mes"
                  value={`${totalMes.toLocaleString('es-CO')} u.`}
                  hint={`Panales totales: ${cubetasMes} cubetas`}
                  tone="green"
                  icon={Egg}
                />
                <StatCard
                  label="Promedio Diario y % Postura Mensual"
                  value={`${promedioDiarioMes.toLocaleString('es-CO')} u./día (${gallinasPonedorasActivas > 0 ? ((promedioDiarioMes / gallinasPonedorasActivas) * 100).toFixed(1) : '0.0'}%)`}
                  hint={`% postura mensual sobre ${diasUnicosMes} días · ${gallinasPonedorasActivas.toLocaleString('es-CO')} ponedoras`}
                  tone="gold"
                  icon={BarChart3}
                />
                <StatCard
                  label="Huevos Comerciales Aptos"
                  value={`${aptosMes.toLocaleString('es-CO')} u.`}
                  hint={totalMes > 0 ? `${((aptosMes / totalMes) * 100).toFixed(1)}% de rendimiento útil` : '-'}
                  tone="blue"
                  icon={CheckCircle}
                />
                <StatCard
                  label="% Merma Acumulada del Mes"
                  value={`${pctMermaMes}%`}
                  hint={`Rotos: ${rotosMes} · Sucios: ${suciosMes}`}
                  tone="red"
                  icon={AlertCircle}
                />
              </div>

              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
                  <h3>Aporte y Rendimiento Acumulado por Lote en el Mes</h3>
                </div>
                <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Lote</th>
                        <th>Galpón</th>
                        <th>Raza</th>
                        <th style={{ textAlign: 'right' }}>Total Huevos</th>
                        <th style={{ textAlign: 'right' }}>Cubetas (30u)</th>
                        <th style={{ textAlign: 'right' }}>Aptos</th>
                        <th style={{ textAlign: 'right' }}>Mermas</th>
                        <th style={{ textAlign: 'right' }}>% Aporte Granja</th>
                        <th style={{ textAlign: 'center' }}>% Postura Media</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rendimientoLotesMes.length === 0 ? (
                        <tr>
                          <td colSpan={9}>
                            <EmptyState>No se registraron recolecciones en el mes seleccionado.</EmptyState>
                          </td>
                        </tr>
                      ) : (
                        rendimientoLotesMes.map((r) => (
                          <tr key={r.id}>
                            <td><strong>{r.lote?.codigo || r.id}</strong></td>
                            <td>{r.galpon?.nombre || '-'}</td>
                            <td>{r.lote?.raza || '-'}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>{(r.total || 0).toLocaleString('es-CO')}</td>
                            <td style={{ textAlign: 'right', color: 'var(--accent-gold)' }}>
                              <strong>{Math.floor((r.total || 0) / 30)}</strong>
                            </td>
                            <td style={{ textAlign: 'right', color: '#047857' }}>{(r.aptos || 0).toLocaleString('es-CO')}</td>
                            <td style={{ textAlign: 'right', color: ((r.rotos || 0) + (r.sucios || 0)) > 0 ? 'var(--accent-red)' : 'inherit' }}>
                              {(r.rotos || 0) + (r.sucios || 0)}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <span style={{ fontWeight: 600 }}>{r.pctDelTotal || '0'}%</span>
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <Badge tone={Number(r.posturaMedia) >= 80 ? 'green' : 'gold'}>
                                {r.posturaMedia}%
                              </Badge>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: '20px' }}>
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
                  <h3>Lotes de Engorde en el Mes ({mesSeleccionado})</h3>
                </div>
                <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Lote</th>
                        <th>Galpón / Estado</th>
                        <th style={{ textAlign: 'right' }}>Inicial / Vivas</th>
                        <th style={{ textAlign: 'right' }}>Bajas (Mes / Acum.)</th>
                        <th style={{ textAlign: 'right' }}>Benef. / Vend. (Mes)</th>
                        <th style={{ textAlign: 'right' }}>Últ. Peso Prom.</th>
                        <th style={{ textAlign: 'right' }}>Alimento (Mes)</th>
                        <th style={{ textAlign: 'right' }}>Otros Gastos</th>
                        <th style={{ textAlign: 'right' }}>Ingresos</th>
                        <th style={{ textAlign: 'right' }}>Resultado Mes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {engordeLotesMes.length === 0 ? (
                        <tr>
                          <td colSpan={10}>
                            <EmptyState>No hubo lotes de engorde activos ni movimientos en {mesSeleccionado}.</EmptyState>
                          </td>
                        </tr>
                      ) : (
                        engordeLotesMes.map((item) => (
                          <tr key={item.lote.id}>
                            <td>
                              <strong>{item.lote.codigo}</strong>
                              <div className="muted" style={{ fontSize: '0.72rem' }}>{item.lote.raza || 'Engorde'} · {item.edad.texto}</div>
                            </td>
                            <td>
                              {item.galpon?.nombre || '-'}
                              <div><Badge tone={item.lote.estado === 'activo' ? 'green' : 'gray'}>{item.lote.estado}</Badge></div>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <strong>{item.statsAcum.vivas.toLocaleString('es-CO')}</strong> / {item.statsAcum.inicial.toLocaleString('es-CO')}
                            </td>
                            <td style={{ textAlign: 'right', color: item.bajasMes > 0 ? '#dc2626' : 'inherit' }}>
                              {item.bajasMes} <span className="muted" style={{ fontSize: '0.72rem' }}>({item.statsAcum.bajas} · {item.statsAcum.mortalidadPct.toFixed(1)}%)</span>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              {item.retiradasMes}
                              {item.kgBeneficioMes > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{item.kgBeneficioMes.toFixed(1)} kg</div>}
                            </td>
                            <td style={{ textAlign: 'right' }}>{item.ultimoPeso ? `${item.ultimoPeso} kg` : '-'}</td>
                            <td style={{ textAlign: 'right' }}>
                              {item.fin.kgConsumidos.toFixed(1)} kg
                              <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(item.fin.costoAlimento.USD, 'USD')}</div>
                            </td>
                            <td style={{ textAlign: 'right' }}>{formatMoneda(item.fin.otrosGastos.USD, 'USD')}</td>
                            <td style={{ textAlign: 'right', color: '#047857', fontWeight: 600 }}>{formatMoneda(item.fin.ingresos.USD, 'USD')}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: item.fin.resultado.USD >= 0 ? '#047857' : '#dc2626' }}>
                              {formatMoneda(item.fin.resultado.USD, 'USD')}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: '20px' }}>
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <h3>Compras y Gastos del Mes ({mesSeleccionado})</h3>
                  <div style={{ display: 'flex', gap: '12px', fontSize: '0.84rem', flexWrap: 'wrap' }}>
                    <span>Compras inventario: <strong>{formatMoneda(finMesSeleccionado.comprasInventario.USD, 'USD')}</strong></span>
                    <span>Alimento consumido: <strong>{formatMoneda(finMesSeleccionado.costoAlimentoConsumido.USD, 'USD')}</strong></span>
                    <span>Otros gastos: <strong>{formatMoneda(finMesSeleccionado.gastosOperativos.USD, 'USD')}</strong></span>
                    <span style={{ color: '#dc2626' }}>Total desembolsos: <strong>{formatMoneda(finMesSeleccionado.gastosTotalesReales.USD + finMesSeleccionado.comprasInventario.USD, 'USD')}</strong></span>
                    {(finMesSeleccionado.gastosTotalesReales.Bs + finMesSeleccionado.comprasInventario.Bs) > 0 && (
                      <span style={{ color: '#dc2626' }}>({formatMoneda(finMesSeleccionado.gastosTotalesReales.Bs + finMesSeleccionado.comprasInventario.Bs, 'Bs')})</span>
                    )}
                  </div>
                </div>
                <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Línea</th>
                        <th>Categoría</th>
                        <th>Descripción</th>
                        <th style={{ textAlign: 'right' }}>Monto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {listaGastosMes.length === 0 ? (
                        <tr>
                          <td colSpan={5}><EmptyState>No hay gastos directos registrados en este mes (solo consumo de alimento si aplica).</EmptyState></td>
                        </tr>
                      ) : (
                        listaGastosMes.map((g) => (
                          <tr key={g.id}>
                            <td>{formatFecha(g.fecha)}</td>
                            <td><Badge tone={g.linea === 'Engorde' ? 'orange' : g.linea === 'Ponedoras' ? 'blue' : 'gray'}>{g.linea}</Badge></td>
                            <td><strong>{g.categoria}</strong> {g.es_compra_inventario && <Badge tone="gold">Compra Inv.</Badge>}</td>
                            <td>{g.descripcion}</td>
                            <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 700 }}>{formatMoneda(g.monto, g.moneda || 'USD')}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* ==================== REPORTE RANGO PERSONALIZADO ==================== */}
      {tab === 'rango' && (
        <>
          <DateRangeFilter
            fechaDesde={rangoDesde}
            setFechaDesde={setRangoDesde}
            fechaHasta={rangoHasta}
            setFechaHasta={setRangoHasta}
            totalMatches={prodsRango.length}
            label="Seleccionar Rango de Fechas en el Calendario"
            onReset={() => {
              setRangoDesde('')
              setRangoHasta('')
            }}
          />

          <div className="stat-grid">
            <StatCard
              label="Huevos en el Rango"
              value={`${totalHuevosRango.toLocaleString('es-CO')} u.`}
              hint={`${prodsRango.length} recolecciones`}
              tone="green"
              icon={Egg}
            />
            <StatCard
              label="Panales / Cubetas (30u)"
              value={`${cubetasRango} cubetas`}
              hint={`Sobrante: ${totalHuevosRango % 30} unidades`}
              tone="gold"
              icon={Layers}
            />
            <StatCard
              label="% Huevos Aptos"
              value={`${pctAptosRango}%`}
              hint={`Comerciales: ${aptosRango.toLocaleString('es-CO')}`}
              tone="blue"
              icon={CheckCircle}
            />
            <StatCard
              label="Mermas (Rotos / Sucios)"
              value={`${(rotosRango + suciosRango).toLocaleString('es-CO')} u.`}
              hint={`Rotos: ${rotosRango} · Sucios: ${suciosRango}`}
              tone="red"
              icon={AlertCircle}
            />
          </div>

          {/* Desglose Diario en el Rango */}
          <div className="card" style={{ marginBottom: '20px', padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3>Desglose Diario de Producción en el Rango</h3>
              <span className="badge badge-gray">{diasEnRango.length} días con registros</span>
            </div>

            <div className="table-responsive">
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th style={{ textAlign: 'right' }}>Total Huevos</th>
                    <th style={{ textAlign: 'right' }}>Cubetas (30u)</th>
                    <th style={{ textAlign: 'right' }}>Aptos</th>
                    <th style={{ textAlign: 'right' }}>Mermas</th>
                    <th style={{ textAlign: 'right' }}>% Aptos</th>
                  </tr>
                </thead>
                <tbody>
                  {diasEnRango.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '28px' }}>
                        <EmptyState>No hay recolecciones en el rango de fechas seleccionado.</EmptyState>
                      </td>
                    </tr>
                  ) : (
                    diasEnRango.map((d) => {
                      const cub = Math.floor(d.total / 30)
                      const pct = d.total > 0 ? Math.round((d.aptos / d.total) * 100) : 0
                      const mermas = d.rotos + d.sucios
                      return (
                        <tr key={d.fecha}>
                          <td><strong>{formatFecha(d.fecha)}</strong></td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>{d.total.toLocaleString('es-CO')}</td>
                          <td style={{ textAlign: 'right', color: 'var(--accent-gold)' }}><strong>{cub}</strong></td>
                          <td style={{ textAlign: 'right', color: '#047857' }}>{d.aptos.toLocaleString('es-CO')}</td>
                          <td style={{ textAlign: 'right', color: mermas > 0 ? 'var(--accent-red)' : 'inherit' }}>
                            {mermas}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <Badge tone={pct >= 95 ? 'green' : pct >= 90 ? 'gold' : 'red'}>
                              {pct}%
                            </Badge>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Rendimiento por Lote en el Rango */}
          <div className="card" style={{ padding: '20px' }}>
            <h3 style={{ marginBottom: '14px' }}>Rendimiento por Lote en el Rango</h3>
            <div className="table-responsive">
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Lote</th>
                    <th>Galpón</th>
                    <th style={{ textAlign: 'right' }}>Huevos</th>
                    <th style={{ textAlign: 'right' }}>Cubetas</th>
                    <th style={{ textAlign: 'right' }}>Aptos</th>
                    <th style={{ textAlign: 'right' }}>Mermas</th>
                    <th style={{ textAlign: 'right' }}>% del Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rendimientoLotesRango.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '28px' }}>
                        <EmptyState>No hay datos de lotes para este rango.</EmptyState>
                      </td>
                    </tr>
                  ) : (
                    rendimientoLotesRango.map((r) => (
                      <tr key={r.id}>
                        <td><strong>{r.lote?.codigo || r.id}</strong></td>
                        <td>{r.galpon?.nombre || '-'}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{(r.total || 0).toLocaleString('es-CO')}</td>
                        <td style={{ textAlign: 'right', color: 'var(--accent-gold)' }}>
                          <strong>{Math.floor((r.total || 0) / 30)}</strong>
                        </td>
                        <td style={{ textAlign: 'right', color: '#047857' }}>{(r.aptos || 0).toLocaleString('es-CO')}</td>
                        <td style={{ textAlign: 'right', color: ((r.rotos || 0) + (r.sucios || 0)) > 0 ? 'var(--accent-red)' : 'inherit' }}>
                          {(r.rotos || 0) + (r.sucios || 0)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <span style={{ fontWeight: 600 }}>{r.pctDelTotal || '0'}%</span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: '20px' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <h3>Lotes de Engorde en la Semana ({formatFecha(diasSemana[0]?.fecha)} — {formatFecha(diasSemana[6]?.fecha)})</h3>
            </div>
            <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
              <table>
                <thead>
                  <tr>
                    <th>Lote</th>
                    <th>Galpón / Estado</th>
                    <th style={{ textAlign: 'right' }}>Inicial / Vivas</th>
                    <th style={{ textAlign: 'right' }}>Bajas (Sem. / Acum.)</th>
                    <th style={{ textAlign: 'right' }}>Benef. / Vend. (Sem.)</th>
                    <th style={{ textAlign: 'right' }}>Últ. Peso Prom.</th>
                    <th style={{ textAlign: 'right' }}>Alimento (Sem.)</th>
                    <th style={{ textAlign: 'right' }}>Otros Gastos</th>
                    <th style={{ textAlign: 'right' }}>Ingresos</th>
                    <th style={{ textAlign: 'right' }}>Resultado Sem.</th>
                  </tr>
                </thead>
                <tbody>
                  {engordeLotesSemana.length === 0 ? (
                    <tr>
                      <td colSpan={10}>
                        <EmptyState>No hubo lotes de engorde activos ni movimientos en esta semana.</EmptyState>
                      </td>
                    </tr>
                  ) : (
                    engordeLotesSemana.map((item) => (
                      <tr key={item.lote.id}>
                        <td>
                          <strong>{item.lote.codigo}</strong>
                          <div className="muted" style={{ fontSize: '0.72rem' }}>{item.lote.raza || 'Engorde'} · {item.edad.texto}</div>
                        </td>
                        <td>
                          {item.galpon?.nombre || '-'}
                          <div><Badge tone={item.lote.estado === 'activo' ? 'green' : 'gray'}>{item.lote.estado}</Badge></div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <strong>{item.statsAcum.vivas.toLocaleString('es-CO')}</strong> / {item.statsAcum.inicial.toLocaleString('es-CO')}
                        </td>
                        <td style={{ textAlign: 'right', color: item.bajasSem > 0 ? '#dc2626' : 'inherit' }}>
                          {item.bajasSem} <span className="muted" style={{ fontSize: '0.72rem' }}>({item.statsAcum.bajas} · {item.statsAcum.mortalidadPct.toFixed(1)}%)</span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {item.retiradasSem}
                          {item.kgBeneficioSem > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{item.kgBeneficioSem.toFixed(1)} kg</div>}
                        </td>
                        <td style={{ textAlign: 'right' }}>{item.ultimoPeso ? `${item.ultimoPeso} kg` : '-'}</td>
                        <td style={{ textAlign: 'right' }}>
                          {item.fin.kgConsumidos.toFixed(1)} kg
                          <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(item.fin.costoAlimento.USD, 'USD')}</div>
                        </td>
                        <td style={{ textAlign: 'right' }}>{formatMoneda(item.fin.otrosGastos.USD, 'USD')}</td>
                        <td style={{ textAlign: 'right', color: '#047857', fontWeight: 600 }}>{formatMoneda(item.fin.ingresos.USD, 'USD')}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: item.fin.resultado.USD >= 0 ? '#047857' : '#dc2626' }}>
                          {formatMoneda(item.fin.resultado.USD, 'USD')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ==================== REPORTE MENSUAL DE INGRESOS Y EGRESOS (%) ==================== */}
      {tab === 'ingresos_egresos' && (
        <>
          <div className="card" style={{ marginBottom: '20px', padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <span className="muted">Línea:</span>
              <select
                value={lineaFinReporte}
                onChange={(e) => setLineaFinReporte(e.target.value)}
                style={{ width: 'auto', padding: '7px 10px' }}
              >
                <option value="todas">Todas las líneas</option>
                <option value="Engorde">Engorde</option>
                <option value="Ponedoras">Ponedoras</option>
                <option value="General">General</option>
              </select>
              <span className="muted">Desde mes:</span>
              <input
                type="month"
                value={mesDesde}
                onChange={(e) => setMesDesde(e.target.value)}
                style={{ width: 'auto' }}
              />
              <span className="muted">Hasta mes:</span>
              <input
                type="month"
                value={mesHasta}
                onChange={(e) => setMesHasta(e.target.value)}
                style={{ width: 'auto' }}
              />
              {(mesDesde || mesHasta || lineaFinReporte !== 'todas') && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => { setMesDesde(''); setMesHasta(''); setLineaFinReporte('todas') }}
                >
                  Limpiar filtros
                </button>
              )}
              <span className="badge badge-gray">
                {reporteIngresosEgresosMensual.filas.length} {reporteIngresosEgresosMensual.filas.length === 1 ? 'mes' : 'meses'}
              </span>
            </div>
          </div>

          <div className="stat-grid">
            <StatCard
              label="Total Ingresos (USD)"
              value={formatMoneda(reporteIngresosEgresosMensual.totalIngresosUSD, 'USD')}
              hint={reporteIngresosEgresosMensual.totalIngresosBs > 0 ? formatMoneda(reporteIngresosEgresosMensual.totalIngresosBs, 'Bs') : 'Período seleccionado'}
              tone="green"
              icon={TrendingUp}
            />
            <StatCard
              label="Total Egresos Reales (USD)"
              value={formatMoneda(reporteIngresosEgresosMensual.totalEgresosUSD, 'USD')}
              hint={`Alimento: ${formatMoneda(reporteIngresosEgresosMensual.totalAlimentoUSD, 'USD')} · Otros: ${formatMoneda(reporteIngresosEgresosMensual.totalOtrosGastosUSD, 'USD')}`}
              tone="red"
              icon={DollarSign}
            />
            <StatCard
              label="Resultado Neto y Margen %"
              value={formatMoneda(reporteIngresosEgresosMensual.totalResultadoUSD, 'USD')}
              hint={`Margen neto: ${reporteIngresosEgresosMensual.margenTotalPct.toFixed(1)}%${reporteIngresosEgresosMensual.totalResultadoBs !== 0 ? ` · ${formatMoneda(reporteIngresosEgresosMensual.totalResultadoBs, 'Bs')}` : ''}`}
              tone={reporteIngresosEgresosMensual.totalResultadoUSD >= 0 ? 'blue' : 'red'}
              icon={BarChart3}
            />
            <StatCard
              label="Relación Egreso / Ingreso"
              value={`${reporteIngresosEgresosMensual.ratioTotalPct.toFixed(1)}%`}
              hint={`Compras inv. (no dupl.): ${formatMoneda(reporteIngresosEgresosMensual.totalComprasUSD, 'USD')}`}
              tone="gold"
              icon={Layers}
            />
          </div>

          {reporteIngresosEgresosMensual.filas.length > 0 && (
            <div className="card" style={{ marginBottom: '20px', padding: '18px' }}>
              <h3 style={{ marginBottom: '14px' }}>Comparativa Visual Mensual: Ingresos vs Egresos (USD)</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {reporteIngresosEgresosMensual.filas.map((r) => {
                  const pctIngBar = (r.ingresosUSD / reporteIngresosEgresosMensual.maxMontoBar) * 100
                  const pctEgrBar = (r.egresosUSD / reporteIngresosEgresosMensual.maxMontoBar) * 100
                  return (
                    <div key={r.mes} style={{ display: 'grid', gridTemplateColumns: '85px 1fr 165px', gap: '12px', alignItems: 'center' }}>
                      <strong style={{ fontSize: '0.86rem' }}>{r.mes}</strong>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div style={{ flex: 1, height: '14px', background: 'var(--bg-muted)', borderRadius: '999px', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.max(pctIngBar, r.ingresosUSD > 0 ? 3 : 0)}%`, height: '100%', background: '#10b981', borderRadius: '999px' }} />
                          </div>
                          <span style={{ fontSize: '0.75rem', color: '#047857', minWidth: '85px', textAlign: 'right', fontWeight: 600 }}>
                            +{formatMoneda(r.ingresosUSD, 'USD')}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div style={{ flex: 1, height: '14px', background: 'var(--bg-muted)', borderRadius: '999px', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.max(pctEgrBar, r.egresosUSD > 0 ? 3 : 0)}%`, height: '100%', background: '#ef4444', borderRadius: '999px' }} />
                          </div>
                          <span style={{ fontSize: '0.75rem', color: '#dc2626', minWidth: '85px', textAlign: 'right', fontWeight: 600 }}>
                            -{formatMoneda(r.egresosUSD, 'USD')}
                          </span>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', fontSize: '0.8rem' }}>
                        <div style={{ fontWeight: 700, color: r.resultadoUSD >= 0 ? '#047857' : '#dc2626' }}>
                          {formatMoneda(r.resultadoUSD, 'USD')}
                        </div>
                        <div className="muted" style={{ fontSize: '0.72rem' }}>
                          {r.margenPct !== null ? `Margen: ${r.margenPct.toFixed(1)}%` : 'Sin ingresos'}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: '20px' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <h3>Detalle Mensual de Ingresos, Egresos y Porcentajes</h3>
            </div>
            <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
              <table>
                <thead>
                  <tr>
                    <th>Mes</th>
                    <th style={{ textAlign: 'right' }}>Ingresos</th>
                    <th style={{ textAlign: 'right' }}>% Ingresos</th>
                    <th style={{ textAlign: 'right' }}>Egresos Reales</th>
                    <th style={{ textAlign: 'right' }}>% Egresos</th>
                    <th style={{ textAlign: 'right' }}>Compras Inv.</th>
                    <th style={{ textAlign: 'right' }}>Resultado Neto</th>
                    <th style={{ textAlign: 'center' }}>Margen / Egr. %</th>
                  </tr>
                </thead>
                <tbody>
                  {reporteIngresosEgresosMensual.filas.length === 0 ? (
                    <tr>
                      <td colSpan={8}>
                        <EmptyState>No hay movimientos financieros registrados para los filtros seleccionados.</EmptyState>
                      </td>
                    </tr>
                  ) : (
                    <>
                      {reporteIngresosEgresosMensual.filas.map((r) => (
                        <tr key={r.mes}>
                          <td><strong>{r.mes}</strong></td>
                          <td style={{ textAlign: 'right', color: '#047857', fontWeight: 600 }}>
                            {formatMoneda(r.ingresosUSD, 'USD')}
                            {r.ingresosBs > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(r.ingresosBs, 'Bs')}</div>}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <strong>{r.pctDelTotalIngresos.toFixed(1)}%</strong>
                            {r.varIngresosPct !== null && (
                              <div style={{ fontSize: '0.72rem', color: r.varIngresosPct >= 0 ? '#047857' : '#dc2626' }}>
                                {r.varIngresosPct >= 0 ? '+' : ''}{r.varIngresosPct.toFixed(1)}% vs ant.
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>
                            {formatMoneda(r.egresosUSD, 'USD')}
                            {r.egresosBs > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(r.egresosBs, 'Bs')}</div>}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <strong>{r.pctDelTotalEgresos.toFixed(1)}%</strong>
                            {r.varEgresosPct !== null && (
                              <div style={{ fontSize: '0.72rem', color: r.varEgresosPct <= 0 ? '#047857' : '#dc2626' }}>
                                {r.varEgresosPct >= 0 ? '+' : ''}{r.varEgresosPct.toFixed(1)}% vs ant.
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {formatMoneda(r.comprasUSD, 'USD')}
                            {r.comprasBs > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(r.comprasBs, 'Bs')}</div>}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: r.resultadoUSD >= 0 ? '#047857' : '#dc2626' }}>
                            {formatMoneda(r.resultadoUSD, 'USD')}
                            {r.resultadoBs !== 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(r.resultadoBs, 'Bs')}</div>}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            {r.margenPct !== null ? (
                              <Badge tone={r.margenPct >= 0 ? 'green' : 'red'}>
                                Margen {r.margenPct.toFixed(1)}%
                              </Badge>
                            ) : (
                              <Badge tone="gray">Sin ing.</Badge>
                            )}
                            {r.ratioEgresoIngresoPct !== null && (
                              <div className="muted" style={{ fontSize: '0.7rem', marginTop: '2px' }}>
                                Egr/Ing: {r.ratioEgresoIngresoPct.toFixed(1)}%
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                      <tr style={{ background: 'var(--bg-muted)', fontWeight: 700 }}>
                        <td>TOTAL</td>
                        <td style={{ textAlign: 'right', color: '#047857' }}>
                          {formatMoneda(reporteIngresosEgresosMensual.totalIngresosUSD, 'USD')}
                          {reporteIngresosEgresosMensual.totalIngresosBs > 0 && (
                            <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(reporteIngresosEgresosMensual.totalIngresosBs, 'Bs')}</div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>100.0%</td>
                        <td style={{ textAlign: 'right', color: '#dc2626' }}>
                          {formatMoneda(reporteIngresosEgresosMensual.totalEgresosUSD, 'USD')}
                          {reporteIngresosEgresosMensual.totalEgresosBs > 0 && (
                            <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(reporteIngresosEgresosMensual.totalEgresosBs, 'Bs')}</div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>100.0%</td>
                        <td style={{ textAlign: 'right' }}>{formatMoneda(reporteIngresosEgresosMensual.totalComprasUSD, 'USD')}</td>
                        <td style={{ textAlign: 'right', color: reporteIngresosEgresosMensual.totalResultadoUSD >= 0 ? '#047857' : '#dc2626' }}>
                          {formatMoneda(reporteIngresosEgresosMensual.totalResultadoUSD, 'USD')}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <Badge tone={reporteIngresosEgresosMensual.margenTotalPct >= 0 ? 'green' : 'red'}>
                            {reporteIngresosEgresosMensual.margenTotalPct.toFixed(1)}%
                          </Badge>
                        </td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid-2">
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
                <h3>Distribución de Ingresos por Categoría (%)</h3>
              </div>
              <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Categoría</th>
                      <th style={{ textAlign: 'right' }}>Monto</th>
                      <th style={{ textAlign: 'right' }}>% Ingresos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reporteIngresosEgresosMensual.categoriasIngresos.length === 0 ? (
                      <tr><td colSpan={3}><EmptyState>Sin ingresos registrados.</EmptyState></td></tr>
                    ) : (
                      reporteIngresosEgresosMensual.categoriasIngresos.map((c) => (
                        <tr key={c.categoria}>
                          <td><strong>{c.categoria}</strong></td>
                          <td style={{ textAlign: 'right', color: '#047857', fontWeight: 600 }}>
                            {formatMoneda(c.USD, 'USD')}
                            {c.Bs > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(c.Bs, 'Bs')}</div>}
                          </td>
                          <td style={{ textAlign: 'right' }}><Badge tone="green">{c.pct.toFixed(1)}%</Badge></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
                <h3>Distribución de Egresos por Categoría (%)</h3>
              </div>
              <div className="table-wrap" style={{ margin: 0, border: 'none' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Categoría</th>
                      <th style={{ textAlign: 'right' }}>Monto</th>
                      <th style={{ textAlign: 'right' }}>% Egresos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reporteIngresosEgresosMensual.categoriasEgresos.length === 0 ? (
                      <tr><td colSpan={3}><EmptyState>Sin egresos registrados.</EmptyState></td></tr>
                    ) : (
                      reporteIngresosEgresosMensual.categoriasEgresos.map((c) => (
                        <tr key={c.categoria}>
                          <td><strong>{c.categoria}</strong></td>
                          <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>
                            {formatMoneda(c.USD, 'USD')}
                            {c.Bs > 0 && <div className="muted" style={{ fontSize: '0.72rem' }}>{formatMoneda(c.Bs, 'Bs')}</div>}
                          </td>
                          <td style={{ textAlign: 'right' }}><Badge tone="red">{c.pct.toFixed(1)}%</Badge></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  )
}
