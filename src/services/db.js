import seedData from '../data/db.json'
import { firestore, syncDocToFirestore } from './firebase'
import { collection, getDocs, doc, deleteDoc } from 'firebase/firestore'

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

export function insert(coleccion, item) {
  const db = getDb()
  const registro = {
    ...item,
    id: uid(coleccion.slice(0, 1)),
    created_at: new Date().toISOString()
  }
  db[coleccion].push(registro)
  saveDb(db)

  // Sincronización transparente con Cloud Firestore
  if (firestore) {
    syncDocToFirestore(coleccion, registro.id, registro).catch((err) => {
      console.warn(`Firestore sync error (${coleccion}):`, err.message)
    })
  }

  return registro
}

export function update(coleccion, id, cambios) {
  const db = getDb()
  const i = db[coleccion].findIndex((x) => x.id === id)
  if (i === -1) return null
  db[coleccion][i] = { ...db[coleccion][i], ...cambios }
  saveDb(db)

  // Sincronización transparente con Cloud Firestore
  if (firestore) {
    syncDocToFirestore(coleccion, id, db[coleccion][i]).catch((err) => {
      console.warn(`Firestore update error (${coleccion}/${id}):`, err.message)
    })
  }

  return db[coleccion][i]
}

export function remove(coleccion, id) {
  const db = getDb()
  db[coleccion] = db[coleccion].filter((x) => x.id !== id)
  saveDb(db)

  // Eliminar en Firestore si está disponible
  if (firestore) {
    try {
      const docRef = doc(firestore, coleccion, id)
      deleteDoc(docRef).catch(() => {})
    } catch {}
  }
}

/**
 * Carga inicial desde Firestore si hay documentos en la nube
 */
export async function syncFromFirestore() {
  if (!firestore) return false
  const colecciones = ['lotes', 'produccion', 'movimientos', 'tareas', 'galpones']
  let hayCambios = false
  const db = getDb()

  for (const col of colecciones) {
    try {
      const snapshot = await getDocs(collection(firestore, col))
      if (!snapshot.empty) {
        const items = []
        snapshot.forEach((d) => items.push({ id: d.id, ...d.data() }))
        if (items.length > 0) {
          db[col] = items
          hayCambios = true
        }
      }
    } catch (e) {
      // Ignorar silenciosamente si las reglas de Firestore están bloqueadas
    }
  }

  if (hayCambios) saveDb(db)
  return hayCambios
}
