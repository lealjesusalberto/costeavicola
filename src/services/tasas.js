import { getConfig, update } from './db'

const API_VE_DOLAR = 'https://ve.dolarapi.com/v1/dolares'
const API_BINANCE_USDT = 'https://criptoya.com/api/binancep2p/USDT/VES/1'
const API_FALLBACK = 'https://open.er-api.com/v6/latest/USD'

export async function obtenerTasasDesdeApi() {
  let tasaBcv = null
  let tasaUsdt = null
  let usdtCompra = null
  let usdtVenta = null
  let fechaApi = new Date().toISOString()
  let origen = 've.dolarapi.com + binancep2p'

  // 1. BCV Oficial (y paralelo como respaldo)
  try {
    const res = await fetch(API_VE_DOLAR)
    if (res.ok) {
      const lista = await res.json()
      if (Array.isArray(lista)) {
        const oficial = lista.find((x) => x.fuente === 'oficial')
        const paralelo = lista.find((x) => x.fuente === 'paralelo')
        if (oficial?.promedio) {
          tasaBcv = Number(oficial.promedio)
          if (oficial.fechaActualizacion) fechaApi = oficial.fechaActualizacion
        }
        if (paralelo?.promedio) {
          tasaUsdt = Number(paralelo.promedio)
        }
      }
    }
  } catch { }

  // 2. USDT Binance P2P (CriptoYa)
  try {
    const resBin = await fetch(API_BINANCE_USDT)
    if (resBin.ok) {
      const dataBin = await resBin.json()
      const ask = Number(dataBin?.totalAsk || dataBin?.ask) || 0
      const bid = Number(dataBin?.totalBid || dataBin?.bid) || 0
      if (ask > 0 && bid > 0) {
        tasaUsdt = Number(((ask + bid) / 2).toFixed(4))
        usdtCompra = bid
        usdtVenta = ask
      } else if (ask > 0 || bid > 0) {
        tasaUsdt = ask || bid
      }
    }
  } catch { }

  // 3. Fallback secundario si BCV falló
  if (!tasaBcv) {
    try {
      const resFb = await fetch(API_FALLBACK)
      if (resFb.ok) {
        const json = await resFb.json()
        if (json?.rates?.VES) {
          tasaBcv = Number(json.rates.VES)
          origen = 'open.er-api.com'
        }
      }
    } catch { }
  }

  if (!tasaBcv && !tasaUsdt) {
    throw new Error('No se pudieron consultar las APIs de BCV / USDT Binance.')
  }

  const cfg = getConfig()
  const cambios = {
    ...(tasaBcv ? { tasa_bcv: Number(tasaBcv.toFixed(4)) } : {}),
    ...(tasaUsdt ? { tasa_usdt_binance: Number(tasaUsdt.toFixed(4)), tasa_paralelo: Number(tasaUsdt.toFixed(4)) } : {}),
    ...(usdtCompra ? { tasa_usdt_compra: usdtCompra } : {}),
    ...(usdtVenta ? { tasa_usdt_venta: usdtVenta } : {}),
    tasa_actualizada_at: fechaApi,
    tasa_origen: origen,
    tasa_fuente_activa: cfg.tasa_fuente_activa || 'bcv'
  }

  update('configuracion', 'config_general', cambios)
  return { ...cfg, ...cambios }
}

export function getTasaActiva(config = getConfig()) {
  const fuente = config.tasa_fuente_activa || 'bcv'
  if (fuente === 'manual' && Number(config.tasa_manual) > 0) {
    return { valor: Number(config.tasa_manual), fuente: 'Manual', clave: 'manual' }
  }
  if ((fuente === 'usdt' || fuente === 'paralelo') && Number(config.tasa_usdt_binance || config.tasa_paralelo) > 0) {
    return {
      valor: Number(config.tasa_usdt_binance || config.tasa_paralelo),
      fuente: 'USDT Binance',
      clave: 'usdt'
    }
  }
  if (Number(config.tasa_bcv) > 0) {
    return { valor: Number(config.tasa_bcv), fuente: 'BCV Oficial', clave: 'bcv' }
  }
  if (Number(config.tasa_usdt_binance || config.tasa_paralelo) > 0) {
    return {
      valor: Number(config.tasa_usdt_binance || config.tasa_paralelo),
      fuente: 'USDT Binance',
      clave: 'usdt'
    }
  }
  return { valor: 0, fuente: 'Sin tasa', clave: fuente }
}
