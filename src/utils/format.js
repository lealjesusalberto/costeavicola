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
