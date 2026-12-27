import { useEffect, useRef, useState } from 'react'
import { obtenerRutaCalles } from '../lib/rutaOSRM'
import { distanciaM } from '../lib/fotoLugar'

/**
 * Navegación directa de CuidaChile hasta un lugar de ayuda (comisaría, centro de salud…),
 * sin pasar por la central: traza la ruta por calles, mide lo que falta con el GPS en vivo,
 * recalcula si la persona se sale del camino y avisa al llegar.
 *
 * · El GPS es el de la app (Usuario ya mantiene un watchPosition con alta precisión): este hook
 *   no abre otro, solo recibe la posición nueva cada vez que llega.
 * · Ruta: OSRM (rutaOSRM.ts, la misma que esquiva reportes vigentes). Si OSRM falla, línea recta y
 *   distancia en línea recta; la UI lo dice ("en línea recta").
 * · Tiempo: a pie (4,5 km/h). OSRM público solo calcula en auto y una app de seguridad se usa
 *   sobre todo caminando; la UI lo rotula "a pie".
 */

export interface DestinoNav {
  id: string
  nombre: string
  lat: number
  lng: number
}

export type EstadoNav = 'calculando' | 'en_ruta' | 'llegaste'

export interface Navegacion {
  estado: EstadoNav
  /** Tramo que falta, [lng, lat], desde la posición actual hasta el destino. */
  linea: [number, number][]
  restanteM: number
  minutosPie: number
  /** true si OSRM no respondió y se muestra la línea recta. */
  lineaRecta: boolean
}

/** Radio de llegada. */
const LLEGADA_M = 30
/** Salirse más que esto del trazado obliga a recalcular. */
const DESVIO_M = 50
/** Entre dos recálculos por desvío pasa al menos esto (OSRM público tiene límite de uso). */
const ENTRE_RECALCULOS_MS = 20_000
const PIE_M_POR_MIN = 75 // 4,5 km/h

/** Punto más cercano de la polilínea a p: índice del tramo, punto proyectado y distancia en metros. */
function proyectar(linea: [number, number][], p: [number, number]) {
  // Plano local equirectangular: de sobra para tramos urbanos de cientos de metros.
  const kx = 111_320 * Math.cos((p[1] * Math.PI) / 180)
  const ky = 110_540
  let mejor = { i: 0, punto: linea[0], d: Number.POSITIVE_INFINITY }
  for (let i = 0; i < linea.length - 1; i++) {
    const [ax, ay] = linea[i]
    const [bx, by] = linea[i + 1]
    const dx = (bx - ax) * kx
    const dy = (by - ay) * ky
    const largo2 = dx * dx + dy * dy
    const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, (((p[0] - ax) * kx) * dx + ((p[1] - ay) * ky) * dy) / largo2))
    const q: [number, number] = [ax + (bx - ax) * t, ay + (by - ay) * t]
    const d = Math.hypot((p[0] - q[0]) * kx, (p[1] - q[1]) * ky)
    if (d < mejor.d) mejor = { i, punto: q, d }
  }
  return mejor
}

function largo(linea: [number, number][]) {
  let m = 0
  for (let i = 0; i < linea.length - 1; i++) m += distanciaM(linea[i][1], linea[i][0], linea[i + 1][1], linea[i + 1][0])
  return m
}

/**
 * @param destino lugar al que se navega (null: no hay navegación).
 * @param gps posición real del GPS [lng, lat], o null si no hay fix.
 * @param reportes reportes vigentes [lng, lat] que la ruta intenta esquivar.
 */
export function useNavegacionAyuda(
  destino: DestinoNav | null,
  gps: [number, number] | null,
  reportes: () => [number, number][],
): Navegacion | null {
  const [trazado, setTrazado] = useState<{ id: string; linea: [number, number][]; recta: boolean } | null>(null)
  const [pedido, setPedido] = useState(0)
  const ultimoRecalculo = useRef(0)
  const gpsRef = useRef(gps)
  const reportesRef = useRef(reportes)
  useEffect(() => {
    gpsRef.current = gps
    reportesRef.current = reportes
  })

  const hayGps = gps != null
  const destinoId = destino?.id ?? null
  const dLat = destino?.lat
  const dLng = destino?.lng

  // Trazar (al empezar, y de nuevo si hay desvío). Depende solo del destino y de "pedido":
  // un fix nuevo del GPS no vuelve a llamar a OSRM.
  useEffect(() => {
    const origen = gpsRef.current
    if (destinoId == null || dLat == null || dLng == null || !origen) return
    const control = new AbortController()
    let vigente = true
    ultimoRecalculo.current = Date.now()
    void obtenerRutaCalles(origen, [dLng, dLat], control.signal, reportesRef.current()).then((r) => {
      if (!vigente) return
      setTrazado(
        r && r.coords.length > 1
          ? { id: destinoId, linea: r.coords, recta: false }
          : { id: destinoId, linea: [origen, [dLng, dLat]], recta: true },
      )
    })
    return () => {
      vigente = false
      control.abort()
    }
    // La posición se lee al trazar (gpsRef); hayGps solo dispara el primer trazado si el fix llega tarde.
  }, [destinoId, dLat, dLng, pedido, hayGps])

  const trazadoVigente = trazado && trazado.id === destinoId ? trazado : null

  // Lo que falta, con la posición actual proyectada sobre el trazado
  let nav: Navegacion | null = null
  let desvio = 0
  if (destino && gps) {
    const directa = distanciaM(gps[1], gps[0], destino.lat, destino.lng)
    if (directa <= LLEGADA_M) {
      nav = { estado: 'llegaste', linea: [], restanteM: 0, minutosPie: 0, lineaRecta: false }
    } else if (!trazadoVigente) {
      nav = { estado: 'calculando', linea: [], restanteM: directa, minutosPie: Math.ceil(directa / PIE_M_POR_MIN), lineaRecta: false }
    } else if (trazadoVigente.recta) {
      nav = {
        estado: 'en_ruta',
        linea: [gps, [destino.lng, destino.lat]],
        restanteM: directa,
        minutosPie: Math.max(1, Math.ceil(directa / PIE_M_POR_MIN)),
        lineaRecta: true,
      }
    } else {
      const { i, punto, d } = proyectar(trazadoVigente.linea, gps)
      desvio = d
      const resto: [number, number][] = [punto, ...trazadoVigente.linea.slice(i + 1)]
      const restanteM = largo(resto)
      nav = {
        estado: 'en_ruta',
        linea: [gps, ...resto],
        restanteM,
        minutosPie: Math.max(1, Math.ceil(restanteM / PIE_M_POR_MIN)),
        lineaRecta: false,
      }
    }
  } else if (destino) {
    nav = { estado: 'calculando', linea: [], restanteM: 0, minutosPie: 0, lineaRecta: false }
  }

  // Desvío: recalcular, sin pasar del ritmo permitido
  const desviado = nav?.estado === 'en_ruta' && !nav.lineaRecta && desvio > DESVIO_M
  useEffect(() => {
    if (!desviado) return
    const espera = Math.max(0, ENTRE_RECALCULOS_MS - (Date.now() - ultimoRecalculo.current))
    const t = setTimeout(() => setPedido((n) => n + 1), espera)
    return () => clearTimeout(t)
  }, [desviado])

  return nav
}
