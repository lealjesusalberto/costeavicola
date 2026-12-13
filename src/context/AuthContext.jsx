import { createContext, useContext, useState, useEffect } from 'react'
import { getDb, setSession, getSession, insert, syncFromFirestore, iniciarSyncTiempoReal, detenerSyncTiempoReal } from '../services/db'
import {
  isFirebaseConfigured,
  firebaseLoginEmail,
  firebaseRegisterEmail,
  firebaseLoginGoogle,
  firebaseSignOut,
  firebaseResetPassword,
  onFirebaseAuthStateChanged
} from '../services/firebase'

const Ctx = createContext(null)

export function AuthProvider({ children }) {
  // Hidratación inmediata desde localStorage para evitar parpadeos o redirección en recarga
  const [user, setUser] = useState(() => {
    try {
      const sid = getSession()
      if (sid) {
        const u = getDb().usuarios.find((x) => x.id === sid && x.activo !== false)
        return u || null
      }
    } catch {}
    return null
  })
  const [firebaseUser, setFirebaseUser] = useState(null)
  const [loading, setLoading] = useState(!user)

  // Sincronizar usuario con sesión guardada o Firebase
  useEffect(() => {
    if (isFirebaseConfigured) {
      const unsubscribe = onFirebaseAuthStateChanged((fbUser) => {
        setFirebaseUser(fbUser)
        if (fbUser) {
          const db = getDb()
          const emailLower = (fbUser.email || '').toLowerCase()
          let u = db.usuarios.find(
            (x) => x.email.toLowerCase() === emailLower
          )
          if (!u) {
            const esPrimerAdmin = emailLower === 'costeavicola@admin.com' || db.usuarios.length <= 1
            u = insert('usuarios', {
              nombre: fbUser.displayName || emailLower.split('@')[0] || 'Usuario',
              documento: '',
              email: emailLower,
              telefono: '',
              rol: esPrimerAdmin ? 'admin' : 'admin', // En Avícola Coste el usuario autenticado tiene rol operativo completo
              galpones: ['g1', 'g2', 'g3'],
              activo: true
            })
          } else {
            // Asegurar que tenga acceso a todos los galpones
            if (!u.galpones || u.galpones.length < 3) {
              u.galpones = ['g1', 'g2', 'g3']
            }
          }
          setSession(u.id)
          setUser(u)
          syncFromFirestore().catch(() => {})
          iniciarSyncTiempoReal()
        } else {
          detenerSyncTiempoReal()
          // Si no hay usuario de Firebase pero hay sesión local activa
          const sid = getSession()
          if (sid) {
            const localU = getDb().usuarios.find((x) => x.id === sid && x.activo !== false)
            if (localU) {
              if (!localU.galpones || localU.galpones.length < 3) {
                localU.galpones = ['g1', 'g2', 'g3']
              }
              setUser(localU)
            } else {
              setUser(null)
            }
          } else {
            setUser(null)
          }
        }
        setLoading(false)
      })
      return () => unsubscribe()
    } else {
      const sid = getSession()
      if (sid) {
        const u = getDb().usuarios.find((x) => x.id === sid && x.activo !== false) || null
        if (u && (!u.galpones || u.galpones.length < 3)) {
          u.galpones = ['g1', 'g2', 'g3']
        }
        setUser(u)
      }
      setLoading(false)
    }
  }, [])

  async function login(email, password) {
    const cleanEmail = String(email).toLowerCase().trim()

    if (isFirebaseConfigured) {
      try {
        const cred = await firebaseLoginEmail(cleanEmail, password)
        const db = getDb()
        let u = db.usuarios.find((x) => x.email.toLowerCase() === cleanEmail)
        if (!u) {
          u = insert('usuarios', {
            nombre: cred.user.displayName || cleanEmail.split('@')[0],
            documento: '',
            email: cleanEmail,
            telefono: '',
            rol: 'trabajador',
            galpones: ['g1'],
            activo: true
          })
        }
        if (u.activo === false) {
          await firebaseSignOut()
          return { ok: false, error: 'Usuario inactivo. Contacte al administrador.' }
        }
        setSession(u.id)
        setUser(u)
        return { ok: true }
      } catch (err) {
        // Si el usuario no existe aún en Firebase pero existe en las cuentas demo iniciales
        // Intentar registrarlo automáticamente en Firebase para que el primer acceso sea transparente
        const db = getDb()
        const demoU = db.usuarios.find((x) => x.email.toLowerCase() === cleanEmail)
        if (
          demoU &&
          demoU.password === password &&
          (err.code === 'auth/invalid-credential' || err.code === 'auth/user-not-found')
        ) {
          try {
            await firebaseRegisterEmail(cleanEmail, password)
            setSession(demoU.id)
            setUser(demoU)
            return { ok: true }
          } catch (regErr) {
            // Si no se puede registrar automáticamente (ej. proveedor deshabilitado en consola)
            // Permitir entrar con la cuenta local demo para no bloquear la prueba
            setSession(demoU.id)
            setUser(demoU)
            return { ok: true }
          }
        }

        let msg = 'Error al iniciar sesión en Firebase.'
        if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') {
          msg = 'Correo o contraseña incorrectos en Firebase. Si es tu primera vez, puedes registrarte con la pestaña "Crear cuenta".'
        } else if (err.code === 'auth/operation-not-allowed') {
          msg = 'El proveedor de Correo/Contraseña está deshabilitado en tu consola de Firebase (Authentication > Sign-in method).'
        } else if (err.code === 'auth/too-many-requests') {
          msg = 'Demasiados intentos fallidos. Intente más tarde.'
        } else if (err.code === 'auth/network-request-failed') {
          msg = 'Error de conexión con Firebase. Verifica tu conexión a internet.'
        } else if (err.message) {
          msg = err.message
        }
        return { ok: false, error: msg }
      }
    }

    // Modo contingencia local
    const db = getDb()
    const u = db.usuarios.find((x) => x.email.toLowerCase() === cleanEmail)
    if (!u || u.password !== password) {
      return { ok: false, error: 'Correo o contraseña incorrectos' }
    }
    if (u.activo === false) {
      return { ok: false, error: 'Usuario inactivo. Contacte al administrador.' }
    }
    setSession(u.id)
    setUser(u)
    return { ok: true }
  }

  async function register(email, password, nombre, rol = 'trabajador') {
    const cleanEmail = String(email).toLowerCase().trim()
    if (!isFirebaseConfigured) {
      return { ok: false, error: 'Firebase no está configurado.' }
    }
    try {
      const cred = await firebaseRegisterEmail(cleanEmail, password)
      const db = getDb()
      let u = db.usuarios.find((x) => x.email.toLowerCase() === cleanEmail)
      if (!u) {
        u = insert('usuarios', {
          nombre: nombre.trim() || cleanEmail.split('@')[0],
          documento: '',
          email: cleanEmail,
          telefono: '',
          rol,
          galpones: ['g1', 'g2', 'g3'],
          activo: true
        })
      }
      setSession(u.id)
      setUser(u)
      return { ok: true }
    } catch (err) {
      let msg = 'Error al registrar usuario en Firebase.'
      if (err.code === 'auth/email-already-in-use') {
        msg = 'Este correo ya está registrado en Firebase. Inicia sesión con él.'
      } else if (err.code === 'auth/weak-password') {
        msg = 'La contraseña debe tener al menos 6 caracteres.'
      } else if (err.code === 'auth/operation-not-allowed') {
        msg = 'Habilita "Correo electrónico/contraseña" en Firebase Console > Authentication > Sign-in method.'
      } else if (err.message) {
        msg = err.message
      }
      return { ok: false, error: msg }
    }
  }

  async function loginWithGoogle() {
    if (!isFirebaseConfigured) {
      return {
        ok: false,
        error: 'Para ingresar con Google, configura tus variables de Firebase en el archivo .env'
      }
    }
    try {
      const res = await firebaseLoginGoogle()
      const cleanEmail = res.user.email.toLowerCase()
      const db = getDb()
      let u = db.usuarios.find((x) => x.email.toLowerCase() === cleanEmail)
      if (!u) {
        u = insert('usuarios', {
          nombre: res.user.displayName || cleanEmail.split('@')[0],
          documento: '',
          email: cleanEmail,
          telefono: '',
          rol: db.usuarios.length === 0 ? 'admin' : 'trabajador',
          galpones: ['g1', 'g2', 'g3'],
          activo: true
        })
      }
      if (u.activo === false) {
        await firebaseSignOut()
        return { ok: false, error: 'Usuario inactivo. Contacte al administrador.' }
      }
      setSession(u.id)
      setUser(u)
      return { ok: true }
    } catch (err) {
      let msg = err.message || 'Error al autenticar con Google'
      if (err.code === 'auth/popup-closed-by-user') {
        msg = 'Se cerró la ventana de Google antes de completar el inicio de sesión.'
      } else if (err.code === 'auth/operation-not-allowed') {
        msg = 'Habilita el proveedor "Google" en Firebase Console > Authentication > Sign-in method.'
      }
      return { ok: false, error: msg }
    }
  }

  async function resetPassword(email) {
    if (!isFirebaseConfigured) {
      return {
        ok: false,
        error: 'Recuperación de contraseña por correo requiere configurar Firebase Auth en .env'
      }
    }
    try {
      await firebaseResetPassword(email)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err.message || 'Error al enviar correo de recuperación' }
    }
  }

  async function logout() {
    if (isFirebaseConfigured) {
      try {
        await firebaseSignOut()
      } catch (err) {
        console.warn('Error al cerrar sesión Firebase:', err)
      }
    }
    setSession(null)
    setUser(null)
    setFirebaseUser(null)
  }

  const misGalpones = user?.galpones && user.galpones.length > 0 ? user.galpones : ['g1', 'g2', 'g3']

  return (
    <Ctx.Provider
      value={{
        user,
        firebaseUser,
        esAdmin: user?.rol === 'admin',
        misGalpones,
        isFirebaseConfigured,
        loading,
        login,
        register,
        loginWithGoogle,
        resetPassword,
        logout
      }}
    >
      {children}
    </Ctx.Provider>
  )
}

export const useAuth = () => useContext(Ctx)
