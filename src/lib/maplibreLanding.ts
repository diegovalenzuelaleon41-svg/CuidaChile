/**
 * MapLibre para el mapa decorativo de la landing (ComoFunciona), cargado con import()
 * recién cuando la sección se acerca: así la librería, su CSS y su worker no entran
 * en el bundle inicial de "/". Las páginas de la app lo siguen importando directo.
 */
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

// Vite empaqueta el worker como asset aparte: sin esto el mapa no dispara 'load'.
maplibregl.config.WORKER_URL = mapWorkerUrl

export default maplibregl
