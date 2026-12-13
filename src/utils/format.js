export function hoyISO() {
  const d = new Date()
  const offset = d.getTimezoneOffset() * 60000
  return new Date(d.getTime() - offset).toISOString().slice(0, 10)
}

export function isoRelativo(diasAtras) {
  const d = new Date()
  d.setDate(d.getDate() - diasAtras)
  const offset = d.getTimezoneOffset() * 60000
  return new Date(d.getTime() - offset).toISOString().slice(0, 10)
}

export function ayerISO() {
  return isoRelativo(1)
}

export function inicioMesISO() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}-01`
}

export function formatFecha(iso) {
  if (!iso) return '-'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export function formatFechaHora(iso) {
  if (!iso) return '-'
  const d = new Date(iso)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${formatFecha(d.toISOString())} ${hh}:${mm}`
}

export function edadSemanas(fechaISO) {
  if (!fechaISO) return 0
  const inicio = new Date(`${fechaISO}T00:00:00`)
  return Math.max(0, Math.floor((Date.now() - inicio.getTime()) / (7 * 24 * 3600 * 1000)))
}

export function calcularEdadLote(lote, fechaRefISO = hoyISO()) {
  if (!lote) return { dias: 0, semanas: 0, diasRestantes: 0, texto: '0 días' }
  const refMs = new Date(`${fechaRefISO.slice(0, 10)}T00:00:00`).getTime()
  let dias = 0

  if (lote.fecha_nacimiento) {
    const nacMs = new Date(`${lote.fecha_nacimiento.slice(0, 10)}T00:00:00`).getTime()
    dias = Math.max(0, Math.floor((refMs - nacMs) / (24 * 3600 * 1000)))
  } else if (lote.fecha_ingreso) {
    const ingMs = new Date(`${lote.fecha_ingreso.slice(0, 10)}T00:00:00`).getTime()
    const diasEnGranja = Math.max(0, Math.floor((refMs - ingMs) / (24 * 3600 * 1000)))
    const edadIngreso = Number(lote.edad_ingreso_dias) || 0
    dias = Math.max(0, diasEnGranja + edadIngreso)
  }

  const semanas = Math.floor(dias / 7)
  const diasRestantes = dias % 7
  const texto =
    semanas > 0
      ? `${semanas} sem${diasRestantes > 0 ? ` ${diasRestantes} d` : ''} (${dias} d)`
      : `${dias} día${dias === 1 ? '' : 's'}`

  return { dias, semanas, diasRestantes, texto }
}

export function formatMoneda(monto, moneda = 'USD') {
  const n = Number(monto) || 0
  const formatted = n.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
  return moneda === 'Bs' ? `Bs ${formatted}` : `$${formatted} USD`
}

export function sumar(coleccion, campo) {
  return coleccion.reduce((s, x) => s + (Number(x[campo]) || 0), 0)
}

export function esVencida(tarea) {
  return (
    ['pendiente', 'en_progreso'].includes(tarea.estado) &&
    tarea.fecha_limite &&
    tarea.fecha_limite < hoyISO()
  )
}
