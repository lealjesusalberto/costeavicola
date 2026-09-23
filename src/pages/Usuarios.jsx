import { useMemo, useState } from 'react'
import { getDb, insert, update, remove } from '../services/db'
import { useAuth } from '../context/AuthContext'
import { PageHeader, Modal, Field, Badge, EmptyState } from '../components/ui'

export default function Usuarios() {
  const { user } = useAuth()
  const [version, setVersion] = useState(0)
  const data = useMemo(() => getDb(), [version])

  const [modalAbierto, setModalAbierto] = useState(false)
  const [editandoId, setEditandoId] = useState(null)
  const [errorForm, setErrorForm] = useState('')

  const bump = () => setVersion((v) => v + 1)
  const galponById = Object.fromEntries(data.galpones.map((g) => [g.id, g]))

  const usuariosOrdenados = [...data.usuarios].sort(
    (a, b) => (a.rol === b.rol ? a.nombre.localeCompare(b.nombre) : a.rol === 'admin' ? -1 : 1)
  )

  function abrirNuevo() {
    setEditandoId(null)
    setErrorForm('')
    setModalAbierto(true)
  }

  function abrirEdicion(u) {
    setEditandoId(u.id)
    setErrorForm('')
    setModalAbierto(true)
  }

  function guardar(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    const galpones = data.galpones.filter((g) => f[`gp_${g.id}`] === 'on').map((g) => g.id)

    if (!f.nombre.trim()) return setErrorForm('El nombre es obligatorio.')
    if (!f.email.trim()) return setErrorForm('El correo es obligatorio.')

    const emailDup = data.usuarios.some(
      (u) => u.email.toLowerCase() === f.email.toLowerCase().trim() && u.id !== editandoId
    )
    if (emailDup) return setErrorForm('Ya existe un usuario con ese correo.')

    if (!editandoId && !f.password) {
      return setErrorForm('Define una contraseña para el nuevo usuario.')
    }

    if (editandoId) {
      const cambios = {
        nombre: f.nombre.trim(),
        documento: f.documento.trim(),
        email: f.email.toLowerCase().trim(),
        telefono: f.telefono.trim(),
        rol: f.rol,
        galpones,
        activo: f.activo === 'on'
      }
      if (f.password) cambios.password = f.password
      update('usuarios', editandoId, cambios)
    } else {
      insert('usuarios', {
        nombre: f.nombre.trim(),
        documento: f.documento.trim(),
        email: f.email.toLowerCase().trim(),
        password: f.password,
        telefono: f.telefono.trim(),
        rol: f.rol,
        galpones,
        activo: true
      })
    }
    setModalAbierto(false)
    bump()
  }

  function alternarActivo(u) {
    if (u.id === user.id) return alert('No puedes desactivar tu propio usuario.')
    update('usuarios', u.id, { activo: !u.activo })
    bump()
  }

  function eliminarUsuario(u) {
    if (u.id === user.id) return alert('No puedes eliminar tu propio usuario.')
    if (!confirm(`¿Eliminar al usuario ${u.nombre}?`)) return
    remove('usuarios', u.id)
    bump()
  }

  const editando = editandoId ? data.usuarios.find((u) => u.id === editandoId) : null

  return (
    <>
      <PageHeader
        title="Equipo y Usuarios"
        subtitle="Administradores, técnicos y trabajadores de la granja"
        tag="Gestión de Personal"
        bgImage="./images/header_galpones.jpg"
        actions={
          <button className="btn btn-primary" onClick={abrirNuevo}>
            + Nuevo Usuario
          </button>
        }
      />

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Documento</th>
              <th>Correo</th>
              <th>Teléfono</th>
              <th>Rol</th>
              <th>Galpones asignados</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {usuariosOrdenados.length === 0 ? (
              <tr>
                <td colSpan={8}>
                  <EmptyState>No hay usuarios.</EmptyState>
                </td>
              </tr>
            ) : (
              usuariosOrdenados.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.nombre}</strong>
                    {u.id === user.id && <span className="muted"> (tú)</span>}
                  </td>
                  <td>{u.documento || '-'}</td>
                  <td>{u.email}</td>
                  <td>{u.telefono || '-'}</td>
                  <td>
                    <Badge tone={u.rol === 'admin' ? 'blue' : 'green'}>
                      {u.rol === 'admin' ? 'Administrador' : 'Trabajador'}
                    </Badge>
                  </td>
                  <td>
                    {(u.galpones || []).length === 0
                      ? '-'
                      : u.galpones.map((id) => galponById[id]?.codigo).filter(Boolean).join(', ')}
                  </td>
                  <td>
                    <Badge tone={u.activo ? 'green' : 'red'}>
                      {u.activo ? 'Activo' : 'Inactivo'}
                    </Badge>
                  </td>
                  <td className="cell-actions">
                    <button className="btn btn-outline btn-sm" onClick={() => abrirEdicion(u)}>
                      Editar
                    </button>{' '}
                    {u.id !== user.id &&
                      (u.activo ? (
                        <button className="btn btn-outline btn-sm" onClick={() => alternarActivo(u)}>
                          Desactivar
                        </button>
                      ) : (
                        <button className="btn btn-outline btn-sm" onClick={() => alternarActivo(u)}>
                          Activar
                        </button>
                      ))}{' '}
                    {u.id !== user.id && (
                      <button className="btn btn-danger btn-sm" onClick={() => eliminarUsuario(u)}>
                        Eliminar
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="muted">
        Los trabajadores solo registran producción y gestionan tareas en los galpones asignados.
      </p>

      {modalAbierto && (
        <Modal
          title={editando ? `Editar usuario: ${editando.nombre}` : 'Nuevo usuario'}
          onClose={() => setModalAbierto(false)}
        >
          <form onSubmit={guardar}>
            <div className="form-row">
              <Field label="Nombre completo">
                <input name="nombre" defaultValue={editando?.nombre || ''} required />
              </Field>
              <Field label="Documento">
                <input name="documento" defaultValue={editando?.documento || ''} />
              </Field>
            </div>
            <div className="form-row">
              <Field label="Correo electrónico">
                <input type="email" name="email" defaultValue={editando?.email || ''} required />
              </Field>
              <Field label="Teléfono">
                <input name="telefono" defaultValue={editando?.telefono || ''} />
              </Field>
            </div>
            <div className="form-row">
              <Field
                label="Contraseña"
                hint={editando ? 'Déjalo vacío para conservar la actual.' : undefined}
              >
                <input
                  type="password"
                  name="password"
                  defaultValue=""
                  autoComplete="new-password"
                  required={!editando}
                />
              </Field>
              <Field label="Rol">
                <select name="rol" defaultValue={editando?.rol || 'trabajador'} required>
                  <option value="trabajador">Trabajador</option>
                  <option value="admin">Administrador</option>
                </select>
              </Field>
            </div>
            <Field label="Galpones asignados" hint="Limita dónde puede registrar el trabajador.">
              <div className="checks">
                {data.galpones.map((g) => (
                  <label key={g.id}>
                    <input
                      type="checkbox"
                      name={`gp_${g.id}`}
                      defaultChecked={(editando?.galpones || []).includes(g.id)}
                    />
                    {g.codigo} · {g.nombre}
                  </label>
                ))}
              </div>
            </Field>
            {editando && (
              <label className="checks" style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" name="activo" defaultChecked={editando.activo !== false} />
                Usuario activo
              </label>
            )}
            {errorForm && <p className="alert alert-error">{errorForm}</p>}
            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => setModalAbierto(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Guardar
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
