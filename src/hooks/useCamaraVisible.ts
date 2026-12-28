import { useCallback, useEffect, useRef, type RefObject } from 'react'
import type { LngLatBoundsLike, Map as MapaGL, PaddingOptions } from 'maplibre-gl'

const SIN_PADDING: PaddingOptions = { top: 0, bottom: 0, left: 0, right: 0 }
const LADO = 24
const AIRE = 16
/** Alto y ancho mínimos que se dejan libres aunque la interfaz tape casi todo el mapa. */
const LIBRE_MIN = 40

function reducirMovimiento() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

function parecido(a: PaddingOptions, b: PaddingOptions) {
  return (['top', 'bottom', 'left', 'right'] as const).every((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) <= 4)
}

/**
 * Cámara del mapa que siempre encuadra en lo que se ve, no en lo que tapa la interfaz.
 *
 * El padding no es un número fijo: se mide de los elementos reales (buscador + chips arriba, dock de
 * SOS o tarjeta abajo, panel lateral en md+) y se vuelve a aplicar cuando cambian de tamaño. Header y
 * barra de navegación no cuentan: están fuera del contenedor del mapa.
 *
 * MapLibre conserva el padding entre movimientos, así que todo movimiento de cámara pasa por aquí.
 */
export function useCamaraVisible({
  mapaRef, superiorRef, dockRef, listo, visible, panelLateral, pinCentral,
}: {
  mapaRef: RefObject<MapaGL | null>
  superiorRef: RefObject<HTMLDivElement | null>
  dockRef: RefObject<HTMLDivElement | null>
  listo: boolean
  /** Las zonas están montadas (pestaña Inicio). */
  visible: boolean
  panelLateral: boolean
  /** Modo pin central: el pin está al centro exacto del mapa, así que el padding es 0. */
  pinCentral: boolean
}) {
  const objetivo = useRef<PaddingOptions>(SIN_PADDING)
  /** true mientras se cambia el padding de golpe: ese 'moveend' no es de la persona. */
  const ajustando = useRef(false)

  const medir = useCallback((): PaddingOptions => {
    const mapa = mapaRef.current?.getContainer().getBoundingClientRect()
    const superior = superiorRef.current?.getBoundingClientRect()
    const dock = dockRef.current?.getBoundingClientRect()
    if (!mapa || !superior || !dock) return objetivo.current
    const p = {
      top: panelLateral ? 40 : superior.bottom - mapa.top + AIRE,
      bottom: mapa.bottom - dock.top + AIRE,
      left: panelLateral ? superior.right - mapa.left + LADO : LADO,
      right: panelLateral ? 88 : LADO,
    }
    // Pantallas muy bajas: nunca dejar el área útil en cero (fitBounds fallaría).
    p.bottom = Math.max(0, Math.min(p.bottom, mapa.height - p.top - LIBRE_MIN))
    p.left = Math.max(0, Math.min(p.left, mapa.width - p.right - LIBRE_MIN))
    return p
  }, [mapaRef, superiorRef, dockRef, panelLateral])

  /** Vuela a un punto y lo deja al centro del área visible. */
  const volarA = useCallback(
    (centro: [number, number], op: { zoom?: number; zoomMinimo?: number; ms?: number; suave?: boolean } = {}) => {
      const map = mapaRef.current
      if (!map) return
      try {
        const padding = medir()
        objetivo.current = padding
        const zoom = op.zoom ?? Math.max(map.getZoom(), op.zoomMinimo ?? 0)
        const destino = { center: centro, zoom, padding, duration: reducirMovimiento() ? 0 : (op.ms ?? 800) }
        if (op.suave) map.easeTo(destino)
        else map.flyTo(destino)
      } catch { /* mapa destruido */ }
    },
    [mapaRef, medir],
  )

  /** Encuadra varios puntos (una ruta completa) dentro del área visible. */
  const encuadrar = useCallback(
    (puntos: [number, number][], op: { zoomMaximo?: number; ms?: number } = {}) => {
      const map = mapaRef.current
      if (!map || puntos.length === 0) return
      let [o, s, e, n] = [180, 90, -180, -90]
      for (const [lng, lat] of puntos) {
        o = Math.min(o, lng); e = Math.max(e, lng); s = Math.min(s, lat); n = Math.max(n, lat)
      }
      const limites: LngLatBoundsLike = [[o, s], [e, n]]
      try {
        const padding = medir()
        const previo = map.getPadding()
        objetivo.current = padding
        // cameraForBounds suma el padding vigente del mapa: se fija el nuevo solo para calcular y se
        // restaura para que la animación parta desde donde estaba. No llega a pintarse.
        ajustando.current = true
        map.setPadding(padding)
        // En móvil los botones Reportar y recentrar van en las esquinas, sobre el dock: los extremos
        // de la ruta tampoco deben quedar debajo de ellos.
        const controles = panelLateral ? 0 : (dockRef.current?.previousElementSibling?.getBoundingClientRect().height ?? 0)
        const camara = map.cameraForBounds(limites, {
          padding: { top: 36, bottom: 36 + controles, left: AIRE, right: AIRE },
          maxZoom: op.zoomMaximo ?? 17,
        })
        map.setPadding(previo)
        ajustando.current = false
        if (camara) map.easeTo({ ...camara, padding, duration: reducirMovimiento() ? 0 : (op.ms ?? 900) })
      } catch {
        ajustando.current = false
      }
    },
    [mapaRef, dockRef, panelLateral, medir],
  )

  // Modo pin central: padding 0, para que getCenter() sea justo el punto bajo el pin.
  useEffect(() => {
    const map = mapaRef.current
    if (!map || !listo || !pinCentral) return
    try {
      ajustando.current = true
      objetivo.current = SIN_PADDING
      map.setPadding(SIN_PADDING)
    } catch { /* mapa destruido */ }
    ajustando.current = false
  }, [mapaRef, listo, pinCentral])

  // La interfaz cambió de tamaño (se abrió una tarjeta, apareció un aviso, giró el teléfono):
  // correr el mapa para que lo que estaba al centro siga a la vista.
  useEffect(() => {
    const map = mapaRef.current
    const superior = superiorRef.current
    const dock = dockRef.current
    if (!map || !listo || !visible || pinCentral || !superior || !dock) return
    let vivo = true
    let esperando = false
    const sincronizar = () => {
      if (!vivo) return
      const p = medir()
      // Los créditos del mapa (OpenStreetMap) suben con el dock: ver .mapa-usuario en index.css.
      map.getContainer().style.setProperty('--dock-mapa', `${Math.round(p.bottom ?? 0)}px`)
      if (parecido(p, objetivo.current)) return
      // No cortar un vuelo ni un gesto en curso: se ajusta al terminar.
      if (map.isMoving()) {
        if (!esperando) {
          esperando = true
          map.once('moveend', () => {
            esperando = false
            // Fuera del propio 'moveend', por si encadena otro movimiento.
            requestAnimationFrame(sincronizar)
          })
        }
        return
      }
      objetivo.current = p
      try {
        map.easeTo({ padding: p, duration: reducirMovimiento() ? 0 : 300 })
      } catch { /* mapa destruido */ }
    }
    const observador = new ResizeObserver(sincronizar)
    observador.observe(superior)
    observador.observe(dock)
    observador.observe(map.getContainer())
    return () => {
      vivo = false
      observador.disconnect()
    }
  }, [mapaRef, superiorRef, dockRef, listo, visible, pinCentral, medir])

  return { volarA, encuadrar, ajustando }
}
