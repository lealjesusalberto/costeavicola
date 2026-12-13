import { useMemo, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getDb, insert, update, remove, registrarAuditoria } from '../services/db'
import { useAuth } from '../context/AuthContext'
import { PageHeader, Modal, Field, Badge, EmptyState, StatCard, Toast } from '../components/ui'
import { hoyISO, formatFecha, formatMoneda, calcularEdadLote } from '../utils/format'
import { evaluarEngordeLote, resumenAlimentoLote, costoPorUnidadBase } from '../utils/avicola'
import { Wheat, Plus, Package, AlertTriangle, Calendar, Edit2, Trash2 } from 'lucide-react'

export default function Alimentacion() {
  const { user, esAdmin } = useAuth()
  const [version, setVersion] = useState(0)
  const data = useMemo(() => getDb(), [version])
  const [modalConsumo, setModalConsumo] = useState(null)
  const [errorForm, setErrorForm] = useState('')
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

  const alimentos = (data.insumos || []).filter((i) => i.categoria === 'alimento')
  const lotesActivos = (data.lotes || []).filter((l) => l.estado === 'activo')
  const insumoById = Object.fromEntries((data.insumos || []).map((i) => [i.id, i]))
  const loteById = Object.fromEntries((data.lotes || []).map((l) => [l.id, l]))

  const totalKgDisponibles = alimentos.reduce((s, a) => s + (Number(a.existencia_actual) || 0), 0)
  const consumos = [...(data.movimientos_insumos || [])]
    .filter((m) => m.tipo === 'consumo' && insumoById[m.insumo_id]?.categoria === 'alimento')
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))

  const hoy = hoyISO()
  const consumidoHoyKg = consumos
    .filter((c) => c.fecha === hoy)
    .reduce((s, c) => s + (Number(c.cantidad_kg || c.cantidad) || 0), 0)

  function registrarConsumo(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target).entries())
    const prod = insumoById[f.insumo_id]
    if (!prod) return setErrorForm('Selecciona un alimento del inventario.')
    if (!f.lote_id) return setErrorForm('Selecciona el lote.')
    if (f.fecha > hoyISO()) return setErrorForm('No se permiten fechas futuras.')

    let cantidadKg = Number(f.cantidad) || 0
    if (f.usar_sacos === 'on' && Number(prod.presentacion_kg) > 0) {
      cantidadKg = cantidadKg * Number(prod.presentacion_kg)
    }
    if (cantidadKg <= 0) return setErrorForm('Ingresa una cantidad mayor a 0.')

    const actual = Number(prod.existencia_actual) || 0
    const prevKg = modalConsumo?.id ? Number(modalConsumo.cantidad_kg || modalConsumo.cantidad) || 0 : 0
    const nuevaExistencia = modalConsumo?.id && modalConsumo.insumo_id === prod.id
      ? actual + prevKg - cantidadKg
      : actual - cantidadKg

    if (nuevaExistencia < 0 && !confirmarNegativo) {
      setConfirmarNegativo(true)
      return setErrorForm(
        `Advertencia: este consumo dejará el inventario de ${prod.nombre} en negativo (${nuevaExistencia.toFixed(2)} kg). Presiona Guardar nuevamente para confirmar.`
      )
    }

    let costoUnit = costoPorUnidadBase(prod)
    if (f.costo_unitario !== '' && f.costo_unitario !== undefined) {
      const precioIngresado = Number(f.costo_unitario) || 0
      const pres = Number(prod.presentacion_kg) || 0
      costoUnit = pres > 0 ? precioIngresado / pres : precioIngresado
    }
    const costoTotal = Number((cantidadKg * costoUnit).toFixed(2))
    const moneda = prod.moneda || 'USD'

    if (modalConsumo?.id) {
      const cambios = {
        insumo_id: prod.id,
        fecha: f.fecha,
        cantidad: cantidadKg,
        cantidad_kg: cantidadKg,
        costo_unitario: costoUnit,
        costo_total: costoTotal,
        moneda,
        lote_id: f.lote_id,
        observaciones: f.observaciones?.trim() || ''
      }
      if (modalConsumo.insumo_id !== prod.id) {
        const prodAnt = insumoById[modalConsumo.insumo_id]
        if (prodAnt) {
          update('insumos', prodAnt.id, {
            existencia_actual: Number(((Number(prodAnt.existencia_actual) || 0) + prevKg).toFixed(3))
          })
        }
      }
      update('movimientos_insumos', modalConsumo.id, cambios)
      update('insumos', prod.id, { existencia_actual: Number(nuevaExistencia.toFixed(3)) })
      registrarAuditoria({
        entidad: 'movimientos_insumos',
        entidad_id: modalConsumo.id,
        accion: 'correccion',
        detalle: `Corrección consumo alimento (${prod.nombre}): ${prevKg} kg -> ${cantidadKg} kg (${formatMoneda(costoTotal, moneda)})`,
        anterior: { cantidad_kg: prevKg, costo_total: modalConsumo.costo_total, fecha: modalConsumo.fecha },
        nuevo: { cantidad_kg: cantidadKg, costo_total: costoTotal, fecha: cambios.fecha },
        usuario_id: user?.id
      })
      setConfirmarNegativo(false)
      setModalConsumo(null)
      setToastMsg('✓ Consumo actualizado y costo recalculado')
      bump()
      setTimeout(() => setToastMsg(''), 3500)
      return
    }

    insert('movimientos_insumos', {
      insumo_id: prod.id,
      tipo: 'consumo',
      fecha: f.fecha,
      cantidad: cantidadKg,
      cantidad_kg: cantidadKg,
      costo_unitario: costoUnit,
      costo_total: costoTotal,
      moneda,
      lote_id: f.lote_id,
      motivo: 'Consumo de alimento en lote',
      observaciones: f.observaciones?.trim() || '',
      usuario_id: user?.id || 'u_admin'
    })

    update('insumos', prod.id, { existencia_actual: Number(nuevaExistencia.toFixed(3)) })
    setConfirmarNegativo(false)
    setModalConsumo(null)
    setToastMsg('✓ Consumo de alimento registrado y descontado del inventario')
    bump()
    setTimeout(() => setToastMsg(''), 3500)
  }

  function eliminarConsumo(c) {
    const prod = insumoById[c.insumo_id]
    const kg = Number(c.cantidad_kg || c.cantidad) || 0
    if (!confirm(`¿Eliminar este consumo de ${kg} kg (${prod?.nombre || 'Alimento'})? Se devolverá al inventario.`)) return

    if (prod) {
      update('insumos', prod.id, {
        existencia_actual: Number(((Number(prod.existencia_actual) || 0) + kg).toFixed(3))
      })
    }
    registrarAuditoria({
      entidad: 'movimientos_insumos',
      entidad_id: c.id,
      accion: 'eliminacion',
      detalle: `Eliminación consumo alimento (${prod?.nombre || c.insumo_id}): ${kg} kg`,
      anterior: c,
      nuevo: null,
      usuario_id: user?.id
    })
    remove('movimientos_insumos', c.id)
    setToastMsg('Consumo eliminado y devuelto al inventario')
    bump()
    setTimeout(() => setToastMsg(''), 3000)
  }

  return (
    <>
      <Toast message={toastMsg} onClose={() => setToastMsg('')} />
      <PageHeader
        title="Alimentación"
        subtitle="Control de consumo por lote, etapas de engorde y saldo de alimento"
        tag="Nutrición y Etapas"
        bgImage="./images/header_inventario.jpg"
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Link
              to="/insumos"
              className="btn btn-outline btn-sm"
              style={{ borderColor: 'rgba(255,255,255,0.4)', color: '#fff', background: 'rgba(255,255,255,0.12)' }}
            >
              <Package size={15} /> Ir a Inventario
            </Link>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => { setErrorForm(''); setConfirmarNegativo(false); setModalConsumo({}) }}
            >
              <Plus size={15} /> Registrar Consumo
            </button>
          </div>
        }
      />

      <div className="stat-grid">
        <StatCard
          label="Alimento Disponible"
          value={`${totalKgDisponibles.toLocaleString('es-CO')} kg`}
          hint={`${alimentos.length} tipo(s) en almacén`}
          tone="green"
          icon={Package}
        />
        <StatCard
          label="Consumido Hoy"
          value={`${consumidoHoyKg.toLocaleString('es-CO')} kg`}
          hint="Asignado a lotes"
          tone="blue"
          icon={Wheat}
        />
        <StatCard
          label="Lotes Activos"
          value={lotesActivos.length}
          hint="En alimentación"
          tone="gold"
          icon={Calendar}
        />
      </div>

      {alimentos.length === 0 && (
        <div className="alert alert-warning" style={{ marginBottom: '14px' }}>
          <AlertTriangle size={18} />
          <div style={{ fontSize: '0.84rem' }}>
            No hay alimentos registrados en el inventario. <Link to="/insumos">Crea un producto de categoría Alimento</Link> para asignar consumos.
          </div>
        </div>
      )}

      <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
        <h2 style={{ marginBottom: '12px' }}>Estado de Alimentación por Lote Activo</h2>
        {lotesActivos.length === 0 ? (
          <EmptyState>No hay lotes activos.</EmptyState>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {lotesActivos.map((l) => {
              const edad = calcularEdadLote(l)
              const alim = resumenAlimentoLote(l.id, data.movimientos_insumos || [])
              const eng = l.tipo_ave === 'engorde'
                ? evaluarEngordeLote(l, data.etapas_alimento || [], data.pesajes || [], hoy)
                : null

              return (
                <div key={l.id} className="card" style={{ padding: '12px 14px', background: 'var(--surface-secondary)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <strong>{l.codigo}</strong>
                        <Badge tone={l.tipo_ave === 'engorde' ? 'orange' : 'green'}>
                          {l.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras'}
                        </Badge>
                        <span className="muted" style={{ fontSize: '0.78rem' }}>Edad: {edad.texto}</span>
                      </div>
                      {eng && (
                        <div style={{ fontSize: '0.8rem', marginTop: '4px' }}>
                          Etapa actual: <strong>{eng.etapaActual ? `${eng.etapaActual.nombre} (${eng.etapaActual.tipo_alimento})` : 'Sin etapa activa'}</strong>
                          {eng.fechaProximoCambio && ` · Próx. cambio: ${formatFecha(eng.fechaProximoCambio)}`}
                        </div>
                      )}
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <strong style={{ color: '#047857' }}>{alim.kgConsumidos.toFixed(1)} kg consumidos</strong>
                      <div className="muted" style={{ fontSize: '0.76rem' }}>
                        Costo: {formatMoneda(alim.costoPorMoneda.USD, 'USD')}
                        {alim.costoPorMoneda.Bs > 0 ? ` / ${formatMoneda(alim.costoPorMoneda.Bs, 'Bs')}` : ''}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="card" style={{ padding: '16px' }}>
        <h2 style={{ marginBottom: '12px' }}>Historial Reciente de Consumos</h2>
        {consumos.length === 0 ? (
          <EmptyState>No se han registrado consumos de alimento aún.</EmptyState>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {consumos.slice(0, 20).map((c) => (
              <div key={c.id} className="card" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div>
                  <strong>{loteById[c.lote_id]?.codigo || 'Lote'}</strong> · {insumoById[c.insumo_id]?.nombre || 'Alimento'}
                  <div className="muted" style={{ fontSize: '0.78rem' }}>{formatFecha(c.fecha)} {c.observaciones ? `· ${c.observaciones}` : ''}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ textAlign: 'right' }}>
                    <strong>{c.cantidad_kg || c.cantidad} kg</strong>
                    <div className="muted" style={{ fontSize: '0.76rem' }}>
                      {formatMoneda(c.costo_total, c.moneda || 'USD')} ({formatMoneda(c.costo_unitario || 0, c.moneda || 'USD')}/kg)
                    </div>
                  </div>
                  {esAdmin && (
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button
                        className="btn btn-outline btn-sm"
                        title="Editar consumo"
                        onClick={() => { setErrorForm(''); setConfirmarNegativo(false); setModalConsumo(c) }}
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        title="Eliminar consumo"
                        onClick={() => eliminarConsumo(c)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {modalConsumo && (
        <Modal title={modalConsumo.id ? 'Editar Consumo de Alimento' : 'Registrar Consumo de Alimento'} onClose={() => setModalConsumo(null)}>
          <form onSubmit={registrarConsumo}>
            <div className="form-row">
              <Field label="Lote">
                <select name="lote_id" required defaultValue={modalConsumo.lote_id || ''}>
                  <option value="">Selecciona lote…</option>
                  {(data.lotes || []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.codigo} ({l.tipo_ave === 'engorde' ? 'Engorde' : 'Ponedoras'}{l.estado !== 'activo' ? ` · ${l.estado}` : ''})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Fecha">
                <input type="date" name="fecha" defaultValue={modalConsumo.fecha || hoyISO()} max={hoyISO()} required />
              </Field>
            </div>
            <Field label="Alimento en Inventario">
              <select name="insumo_id" required defaultValue={modalConsumo.insumo_id || ''}>
                <option value="">Selecciona alimento…</option>
                {alimentos.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre} (Disp: {a.existencia_actual} {a.unidad}{a.presentacion_kg ? ` · ${a.presentacion_kg}kg/saco` : ''} · {formatMoneda(costoPorUnidadBase(a), a.moneda || 'USD')}/kg)
                  </option>
                ))}
              </select>
            </Field>
            <div className="form-row">
              <Field label="Cantidad (kg o sacos)">
                <input type="number" step="0.01" min="0.01" name="cantidad" defaultValue={modalConsumo.cantidad_kg ?? modalConsumo.cantidad ?? ''} placeholder="Ej.: 40" required />
              </Field>
              <Field label="Precio del saco (opcional)" hint="Se divide ÷ kg del saco; vacío usa el del inventario">
                <input type="number" step="0.01" min="0" name="costo_unitario" placeholder="Auto (precio saco ÷ kg)" />
              </Field>
            </div>
            {!modalConsumo.id && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', marginBottom: '10px' }}>
                <input type="checkbox" name="usar_sacos" />
                Ingresar en sacos (multiplica por kg de presentación)
              </label>
            )}
            <Field label="Observaciones (opcional)">
              <input name="observaciones" defaultValue={modalConsumo.observaciones || ''} placeholder="Ej.: Ración mañana" />
            </Field>
            {errorForm && <div className="alert alert-error">{errorForm}</div>}
            <div className="modal-foot">
              <button type="button" className="btn btn-outline" onClick={() => setModalConsumo(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">{modalConsumo.id ? 'Guardar y Recalcular' : 'Guardar Consumo'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
