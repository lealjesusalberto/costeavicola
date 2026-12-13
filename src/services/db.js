import seedData from '../data/db.json'
import { firestore, syncDocToFirestore } from './firebase'
import { collection, getDocs, doc, deleteDoc, onSnapshot } from 'firebase/firestore'

const DB_KEY = 'avicola_coste_db_v2'
const SESSION_KEY = 'avicola_coste_sesion'

// Limpieza automática de la versión demo anterior
if (typeof localStorage !== 'undefined' && localStorage.getItem('avicola_coste_db_v1')) {
  localStorage.removeItem('avicola_coste_db_v1')
}

function copiaSemilla() {
  return JSON.parse(JSON.stringify(seedData))
}

export function getDb() {
  let raw = localStorage.getItem(DB_KEY)
  if (!raw) {
    raw = JSON.stringify(copiaSemilla())
    localStorage.setItem(DB_KEY, raw)
  }
  let db
  try {
    db = JSON.parse(raw)
  } catch {
    db = copiaSemilla()
    localStorage.setItem(DB_KEY, JSON.stringify(db))
    return db
  }
  // Garantizar colecciones requeridas
  const coleccionesReq = [
    'lotes',
    'produccion',
    'movimientos',
    'tareas',
    'galpones',
    'vacunaciones',
    'insumos',
    'movimientos_insumos',
    'pesajes',
    'etapas_alimento',
    'finanzas',
    'movimientos_huevos',
    'auditoria',
    'configuracion'
  ]
  let huboParche = false
  const semilla = copiaSemilla()
  for (const col of coleccionesReq) {
    if (!Array.isArray(db[col])) {
      db[col] = semilla[col] || []
      huboParche = true
    }
  }
  if (db.configuracion.length === 0 && Array.isArray(semilla.configuracion)) {
    db.configuracion = semilla.configuracion
    huboParche = true
  }
  if (huboParche) {
    localStorage.setItem(DB_KEY, JSON.stringify(db))
  }
  const admin = db.usuarios?.find((u) => u.rol === 'admin' || u.id === 'u_admin')
  if (admin && (admin.email !== 'costeavicola@admin.com' || admin.password !== 'coste123')) {
    admin.email = 'costeavicola@admin.com'
    admin.password = 'coste123'
    localStorage.setItem(DB_KEY, JSON.stringify(db))
  }
  return db
}

export function saveDb(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db))
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('avicola_db_synced', { detail: { timestamp: Date.now() } }))
  }
}

export function resetDb() {
  localStorage.removeItem(DB_KEY)
}

export function getSession() {
  return localStorage.getItem(SESSION_KEY)
}

export function setSession(id) {
  if (id) localStorage.setItem(SESSION_KEY, id)
  else localStorage.removeItem(SESSION_KEY)
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}

function marcarSincronizadoLocal(coleccion, id) {
  const db = getDb()
  if (!Array.isArray(db[coleccion])) return
  const i = db[coleccion].findIndex((x) => x.id === id)
  if (i !== -1 && !db[coleccion][i].sincronizado_nube) {
    db[coleccion][i].sincronizado_nube = true
    localStorage.setItem(DB_KEY, JSON.stringify(db))
  }
}

export function insert(coleccion, item) {
  const db = getDb()
  if (!Array.isArray(db[coleccion])) {
    db[coleccion] = []
  }
  const registro = {
    ...item,
    id: item.id || uid(coleccion.slice(0, 1)),
    created_at: item.created_at || new Date().toISOString()
  }
  db[coleccion].push(registro)
  saveDb(db)

  // Sincronización transparente con Cloud Firestore
  if (firestore) {
    syncDocToFirestore(coleccion, registro.id, registro)
      .then((ok) => { if (ok) marcarSincronizadoLocal(coleccion, registro.id) })
      .catch((err) => {
        console.warn(`Firestore sync error (${coleccion}):`, err.message)
      })
  }

  return registro
}

export function update(coleccion, id, cambios) {
  const db = getDb()
  if (!Array.isArray(db[coleccion])) return null
  const i = db[coleccion].findIndex((x) => x.id === id)
  if (i === -1) return null
  db[coleccion][i] = { ...db[coleccion][i], ...cambios }
  saveDb(db)

  // Sincronización transparente con Cloud Firestore
  if (firestore) {
    syncDocToFirestore(coleccion, id, db[coleccion][i])
      .then((ok) => { if (ok) marcarSincronizadoLocal(coleccion, id) })
      .catch((err) => {
        console.warn(`Firestore update error (${coleccion}/${id}):`, err.message)
      })
  }

  return db[coleccion][i]
}

export function remove(coleccion, id) {
  const db = getDb()
  if (!Array.isArray(db[coleccion])) return
  db[coleccion] = db[coleccion].filter((x) => x.id !== id)
  saveDb(db)

  // Eliminar en Firestore si está disponible
  if (firestore) {
    try {
      const docRef = doc(firestore, coleccion, String(id))
      deleteDoc(docRef).catch(() => { })
    } catch { }
  }
}

export function getConfig() {
  const db = getDb()
  const cfg = Array.isArray(db.configuracion) && db.configuracion[0] ? db.configuracion[0] : null
  return {
    id: 'config_general',
    monedas_activas: ['USD', 'Bs'],
    moneda_principal: 'USD',
    dist_general_engorde_pct: 50,
    dist_general_ponedoras_pct: 50,
    control_existencias_huevos: true,
    dias_aviso_alimento: 2,
    dias_aviso_beneficio: 5,
    dias_sin_pesaje: 7,
    dias_sin_produccion: 2,
    dias_sin_movimientos: 7,
    ...(cfg || {})
  }
}

export function registrarAuditoria({ entidad, entidad_id, accion, detalle, anterior = null, nuevo = null, usuario_id = null }) {
  return insert('auditoria', {
    entidad,
    entidad_id: entidad_id || '',
    accion,
    detalle,
    anterior,
    nuevo,
    usuario_id: usuario_id || getSession() || 'u_admin',
    fecha: new Date().toISOString()
  })
}

const COLECCIONES_SYNC = [
  'lotes',
  'produccion',
  'movimientos',
  'tareas',
  'galpones',
  'vacunaciones',
  'insumos',
  'movimientos_insumos',
  'pesajes',
  'etapas_alimento',
  'finanzas',
  'movimientos_huevos',
  'configuracion',
  'auditoria'
]

function aplicarSnapshotColeccion(col, snapshot) {
  const db = getDb()
  const localItems = Array.isArray(db[col]) ? db[col] : []
  let huboCambio = false

  if (!snapshot.empty) {
    const cloudMap = new Map()
    snapshot.forEach((d) => {
      cloudMap.set(d.id, { id: d.id, ...d.data(), sincronizado_nube: true })
    })

    const mergedMap = new Map()
    for (const loc of localItems) {
      if (!loc || !loc.id) continue
      if (cloudMap.has(loc.id)) {
        mergedMap.set(loc.id, { ...loc, ...cloudMap.get(loc.id), sincronizado_nube: true })
      } else if (!loc.sincronizado_nube && !loc.updatedAt) {
        mergedMap.set(loc.id, loc)
        syncDocToFirestore(col, loc.id, { ...loc, sincronizado_nube: true })
          .then((ok) => { if (ok) marcarSincronizadoLocal(col, loc.id) })
          .catch(() => { })
      }
    }
    for (const [id, cld] of cloudMap.entries()) {
      if (!mergedMap.has(id)) mergedMap.set(id, cld)
    }

    const mergedList = Array.from(mergedMap.values())
    if (JSON.stringify(mergedList) !== JSON.stringify(localItems)) {
      db[col] = mergedList
      huboCambio = true
    }
  } else {
    const soloNuevosLocales = localItems.filter((item) => item && item.id && !item.sincronizado_nube && !item.updatedAt)
    if (soloNuevosLocales.length !== localItems.length) {
      db[col] = soloNuevosLocales
      huboCambio = true
    }
    for (const item of soloNuevosLocales) {
      syncDocToFirestore(col, item.id, { ...item, sincronizado_nube: true })
        .then((ok) => { if (ok) marcarSincronizadoLocal(col, item.id) })
        .catch(() => { })
    }
  }

  if (huboCambio) saveDb(db)
  return huboCambio
}

let unsubsTiempoReal = []

export function detenerSyncTiempoReal() {
  for (const unsub of unsubsTiempoReal) {
    try { unsub() } catch { }
  }
  unsubsTiempoReal = []
}

export function iniciarSyncTiempoReal() {
  if (!firestore || unsubsTiempoReal.length > 0) return
  for (const col of COLECCIONES_SYNC) {
    try {
      const unsub = onSnapshot(
        collection(firestore, col),
        (snapshot) => {
          aplicarSnapshotColeccion(col, snapshot)
        },
        () => { }
      )
      unsubsTiempoReal.push(unsub)
    } catch { }
  }
}

/**
 * Carga inicial y respaldo inteligente con Firestore (Merge bidireccional)
 */
export async function syncFromFirestore() {
  if (!firestore) return false
  let hayCambios = false

  for (const col of COLECCIONES_SYNC) {
    try {
      const snapshot = await getDocs(collection(firestore, col))
      if (aplicarSnapshotColeccion(col, snapshot)) {
        hayCambios = true
      }
    } catch {
      // Ignorar silenciosamente si las reglas de Firestore están bloqueadas
    }
  }

  return hayCambios
}
