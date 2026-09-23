import { initializeApp, getApps } from 'firebase/app'
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged
} from 'firebase/auth'
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from 'firebase/firestore'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDJAknRUfI2bkCtDX3dYaPrOWr9lDd3US4",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "costeavicola.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "costeavicola",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "costeavicola.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "326873748955",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:326873748955:web:25b74335fa35c6da5403fe",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-J7WRKNZ85H"
}

// Verificamos si Firebase tiene credenciales válidas
export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.projectId
)

let app = null
let auth = null
let firestore = null
let googleProvider = null

if (isFirebaseConfigured) {
  try {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0]
    auth = getAuth(app)
    firestore = getFirestore(app)
    googleProvider = new GoogleAuthProvider()
  } catch (err) {
    console.warn('Error inicializando Firebase:', err)
  }
}

export { auth, firestore, googleProvider }

/**
 * Iniciar sesión con Correo y Contraseña en Firebase
 */
export async function firebaseLoginEmail(email, password) {
  if (!auth) {
    throw new Error('Firebase Auth no está inicializado')
  }
  return await signInWithEmailAndPassword(auth, email.trim(), password)
}

/**
 * Iniciar sesión con Google en Firebase
 */
export async function firebaseLoginGoogle() {
  if (!auth || !googleProvider) {
    throw new Error('Google Auth no está disponible')
  }
  return await signInWithPopup(auth, googleProvider)
}

/**
 * Registro de nuevo usuario en Firebase
 */
export async function firebaseRegisterEmail(email, password) {
  if (!auth) {
    throw new Error('Firebase Auth no está inicializado')
  }
  return await createUserWithEmailAndPassword(auth, email.trim(), password)
}

/**
 * Enviar correo de restablecimiento de contraseña
 */
export async function firebaseResetPassword(email) {
  if (!auth) {
    throw new Error('Firebase Auth no está inicializado')
  }
  return await sendPasswordResetEmail(auth, email.trim())
}

/**
 * Cerrar sesión en Firebase
 */
export async function firebaseSignOut() {
  if (auth) {
    return await signOut(auth)
  }
}

/**
 * Suscribirse al estado de autenticación de Firebase
 */
export function onFirebaseAuthStateChanged(callback) {
  if (auth) {
    return onAuthStateChanged(auth, callback)
  }
  callback(null)
  return () => {}
}

/**
 * Utilidades opcionales para sincronización con Firestore
 */
function sanitizeData(obj) {
  if (obj === null || typeof obj !== 'object') return obj
  if (Array.isArray(obj)) return obj.map(sanitizeData).filter((x) => x !== undefined)
  const clean = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = sanitizeData(v)
    }
  }
  return clean
}

export async function syncDocToFirestore(coleccion, id, datos) {
  if (!firestore || !id) return null
  try {
    const cleanDatos = sanitizeData(datos)
    const docRef = doc(firestore, coleccion, String(id))
    await setDoc(docRef, { ...cleanDatos, updatedAt: serverTimestamp() }, { merge: true })
    return true
  } catch (err) {
    console.warn(`Aviso Firestore (${coleccion}/${id}):`, err.message)
    return false
  }
}
