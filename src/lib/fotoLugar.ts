/**
 * Foto real de la calle junto a un lugar de ayuda, desde Mapillary (fotos de calle colaborativas).
 *
 * · A Mapillary llegan solo las coordenadas DE LOS LUGARES, nunca las del usuario. Ojo: al adelantar
 *   los más cercanos (prefetchNearbyPoiPhotos) se deja ver el sector donde está. Privacidad lo dice.
 * · Lo lento es la búsqueda (medido: 0,5 a 10 s); las imágenes tardan menos de 1 s. Por eso se
 *   adelanta la búsqueda de los lugares cercanos en vez de esperar el toque.
 * · Es una foto de la calle cercana, no necesariamente de la fachada: la tarjeta lo dice así.
 *   Se descartan las panorámicas 360° (su miniatura suele mostrar el techo del auto que lleva la
 *   cámara) y, entre las planas, gana la que mira hacia el lugar desde ~25 m (distancia típica
 *   para ver una fachada desde la vereda de enfrente) y es más reciente.
 *   Si solo hay panorámicas, la tarjeta ofrece abrir la vista de calle en Mapillary.
 * · El token es de cliente (público por diseño de Mapillary) y va en VITE_MAPILLARY_TOKEN.
 *   Sin token no se llama a la API y la tarjeta muestra "Foto no disponible".
 * · Caché en memoria + localStorage: 7 días si hubo foto, 1 día si no había. Los errores no se guardan.
 *
 * Fotos © Mapillary y sus autores (CC BY-SA 4.0): la tarjeta enlaza a la imagen original.
 */

const TOKEN: string | undefined = import.meta.env.VITE_MAPILLARY_TOKEN
const API = 'https://graph.mapillary.com/images'
const CAMPOS = 'id,thumb_1024_url,thumb_256_url,captured_at,compass_angle,computed_compass_angle,computed_geometry,is_pano'
/** Medio lado del recuadro de búsqueda, en grados: ±0,0005 ≈ 55 m; si no hay nada, ±0,0012 ≈ 130 m. */
const RADIOS = [0.0005, 0.0012]
/** Corte de red. La tarjeta no espera tanto: a los 1,5 s muestra la ilustración y sigue buscando. */
const TIEMPO_MAX_MS = 12_000
const MAX_ADELANTADAS = 6
const EN_PARALELO = 3

const CLAVE_CACHE = 'cuidachile.fotoLugar.v2'
const DIA_MS = 86_400_000
const VIGENCIA_CON_FOTO = 7 * DIA_MS
const VIGENCIA_SIN_FOTO = DIA_MS
const MAX_ENTRADAS = 200

export interface FotoLugar {
  id: string
  url: string
  urlChica: string | null
  /** ISO de la fecha de captura. */
  capturadaEn: string | null
  /** Página de la imagen en Mapillary (atribución CC BY-SA). */
  enlace: string
}

export type ResultadoFoto =
  | { estado: 'lista'; foto: FotoLugar }
  /** Hay vista de calle, pero solo panorámica 360°: se ofrece abrirla en Mapillary. */
  | { estado: 'solo_vista'; enlace: string }
  | { estado: 'sin_foto' }
  | { estado: 'error' }

interface ImagenMapillary {
  id: string
  thumb_1024_url?: string
  thumb_256_url?: string
  captured_at?: number
  compass_angle?: number
  computed_compass_angle?: number
  is_pano?: boolean
  computed_geometry?: { type: 'Point'; coordinates: [number, number] }
}

/* ── Caché ─────────────────────────────────────────────────────────── */

/** foto: la elegida · vista: solo hay panorámica (enlace a Mapillary) · ambas null: no hay nada. */
type Entrada = { foto: FotoLugar | null; vista?: string | null; t: number }
const memoria = new Map<string, Entrada>()
let cargadaDeDisco = false

function leerDisco() {
  if (cargadaDeDisco) return
  cargadaDeDisco = true
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_CACHE) ?? '{}') as Record<string, Entrada>
    for (const [k, v] of Object.entries(guardado)) memoria.set(k, v)
  } catch {
    /* sin storage o JSON roto: se trabaja solo en memoria */
  }
}

function guardarDisco() {
  try {
    // Las más recientes primero; se descartan las más viejas sobre el máximo.
    const entradas = [...memoria.entries()].sort((a, b) => b[1].t - a[1].t).slice(0, MAX_ENTRADAS)
    localStorage.setItem(CLAVE_CACHE, JSON.stringify(Object.fromEntries(entradas)))
  } catch {
    /* storage lleno o bloqueado: la caché en memoria basta */
  }
}

function desdeCache(clave: string): ResultadoFoto | null {
  leerDisco()
  const e = memoria.get(clave)
  if (!e) return null
  const vigencia = e.foto || e.vista ? VIGENCIA_CON_FOTO : VIGENCIA_SIN_FOTO
  if (Date.now() - e.t > vigencia) {
    memoria.delete(clave)
    return null
  }
  if (e.foto) return { estado: 'lista', foto: e.foto }
  if (e.vista) return { estado: 'solo_vista', enlace: e.vista }
  return { estado: 'sin_foto' }
}

function aCache(clave: string, foto: FotoLugar | null, vista: string | null = null) {
  memoria.set(clave, { foto, vista, t: Date.now() })
  guardarDisco()
}

/* ── Geometría ─────────────────────────────────────────────────────── */

const rad = (g: number) => (g * Math.PI) / 180

/** Distancia en metros (Haversine). */
export function distanciaM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a))
}

/** Rumbo en grados (0 = norte) desde el punto 1 hacia el punto 2. */
function rumbo(lat1: number, lng1: number, lat2: number, lng2: number) {
  const y = Math.sin(rad(lng2 - lng1)) * Math.cos(rad(lat2))
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lng2 - lng1))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

/** Distancia ideal cámara → lugar para que se vea la fachada (vereda de enfrente). */
const DISTANCIA_IDEAL_M = 25

/**
 * Menor puntaje = mejor foto. Suman:
 * · alejarse de los 25 m ideales (1 punto cada 20 m): muy cerca se ve una pared, muy lejos, la calle;
 * · el desvío de la cámara respecto del lugar (1 punto cada 30°): de espaldas suma 6;
 * · la antigüedad (1 punto cada 3 años).
 * Sin rumbo conocido se asume el peor caso razonable (+3).
 */
function puntaje(img: ImagenMapillary, lat: number, lng: number) {
  const c = img.computed_geometry?.coordinates
  if (!c) return Number.POSITIVE_INFINITY
  const [iLng, iLat] = c
  const d = distanciaM(iLat, iLng, lat, lng)
  const angulo = img.computed_compass_angle ?? img.compass_angle
  const desvio =
    angulo == null ? 90 : Math.abs(((angulo - rumbo(iLat, iLng, lat, lng) + 540) % 360) - 180)
  const anios = img.captured_at ? (Date.now() - img.captured_at) / (365 * DIA_MS) : 3
  return Math.abs(d - DISTANCIA_IDEAL_M) / 20 + desvio / 30 + Math.max(0, anios) / 3
}

/* ── API ───────────────────────────────────────────────────────────── */

async function buscar(lat: number, lng: number, radio: number, soloPlanas: boolean): Promise<ImagenMapillary[]> {
  const bbox = [lng - radio, lat - radio, lng + radio, lat + radio].map((n) => n.toFixed(6)).join(',')
  const url = `${API}?fields=${CAMPOS}&bbox=${bbox}&limit=10${soloPlanas ? '&is_pano=false' : ''}`
  const control = new AbortController()
  const reloj = setTimeout(() => control.abort(), TIEMPO_MAX_MS)
  try {
    // El token va en el header (no en la URL) para que no quede en historiales ni registros.
    const res = await fetch(url, { headers: { Authorization: `OAuth ${TOKEN}` }, signal: control.signal })
    if (!res.ok) throw new Error(`Mapillary respondió ${res.status}`)
    const json = (await res.json()) as { data?: ImagenMapillary[] }
    return (json.data ?? []).filter((i) => i.thumb_1024_url || i.is_pano)
  } finally {
    clearTimeout(reloj)
  }
}

/** Foto ya guardada, sin esperar: permite pintarla en el primer frame. null si hay que buscarla. */
export function leerFotoGuardada(clave: string): ResultadoFoto | null {
  return desdeCache(clave)
}

/**
 * Versión liviana de una foto: 640 px en WebP por el proxy público wsrv.nl, que además la guarda en
 * su CDN (medido: 88 KB → 29 KB; ~1,8 s la primera vez que alguien la pide, ~80 ms después).
 */
export function urlOptimizada(url: string, ancho = 640) {
  return `https://wsrv.nl/?url=${encodeURIComponent(url)}&w=${ancho}&output=webp&q=72`
}

/** Búsquedas en curso: si se toca un lugar que se está adelantando, se espera esa misma. */
const enCurso = new Map<string, Promise<ResultadoFoto>>()

/**
 * Busca la mejor foto de calle junto a (lat, lng). `clave` identifica el lugar en la caché.
 * Nunca lanza: devuelve 'lista', 'solo_vista', 'sin_foto' o 'error' (este último no se guarda).
 */
export function fetchPlacePhoto(lat: number, lng: number, clave: string): Promise<ResultadoFoto> {
  const guardada = desdeCache(clave)
  if (guardada) return Promise.resolve(guardada)
  let pedido = enCurso.get(clave)
  if (!pedido) {
    pedido = buscarFoto(lat, lng, clave).finally(() => enCurso.delete(clave))
    enCurso.set(clave, pedido)
  }
  return pedido
}

/**
 * Adelanta las fotos de los lugares más cercanos (`pois` viene ordenado por distancia): la búsqueda
 * y la miniatura de ~8 KB, de a 3 a la vez. La foto grande se baja solo al abrir la tarjeta.
 * Con "ahorro de datos" no adelanta nada.
 */
export async function prefetchNearbyPoiPhotos(pois: { id: string; lat: number; lng: number }[]): Promise<void> {
  if (!TOKEN) return
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return
  const cola = pois.slice(0, MAX_ADELANTADAS)
  const trabajar = async () => {
    for (let p = cola.shift(); p; p = cola.shift()) {
      const r = await fetchPlacePhoto(p.lat, p.lng, p.id)
      if (r.estado === 'lista' && r.foto.urlChica) {
        const img = new Image()
        img.fetchPriority = 'low'
        img.referrerPolicy = 'no-referrer'
        img.src = r.foto.urlChica
      }
    }
  }
  await Promise.allSettled(Array.from({ length: EN_PARALELO }, trabajar))
}

async function buscarFoto(lat: number, lng: number, clave: string): Promise<ResultadoFoto> {
  if (!TOKEN) return { estado: 'sin_foto' }

  try {
    let panoramica: ImagenMapillary | null = null
    for (const radio of RADIOS) {
      // Cerca, solo planas (la consulta más rápida); en el radio grande también panorámicas.
      const todas = await buscar(lat, lng, radio, radio === RADIOS[0])
      const planas = todas.filter((i) => !i.is_pano && i.thumb_1024_url)
      panoramica ??= todas.find((i) => i.is_pano) ?? null
      if (planas.length === 0) continue
      const mejor = planas.reduce((a, b) => (puntaje(b, lat, lng) < puntaje(a, lat, lng) ? b : a))
      const foto: FotoLugar = {
        id: mejor.id,
        url: mejor.thumb_1024_url!,
        urlChica: mejor.thumb_256_url ?? null,
        capturadaEn: mejor.captured_at ? new Date(mejor.captured_at).toISOString() : null,
        enlace: `https://www.mapillary.com/app/?pKey=${mejor.id}`,
      }
      aCache(clave, foto)
      return { estado: 'lista', foto }
    }
    if (panoramica) {
      const enlace = `https://www.mapillary.com/app/?pKey=${panoramica.id}`
      aCache(clave, null, enlace)
      return { estado: 'solo_vista', enlace }
    }
    aCache(clave, null)
    return { estado: 'sin_foto' }
  } catch (e) {
    console.warn('[fotoLugar]', e instanceof Error ? e.message : e)
    return { estado: 'error' }
  }
}

/**
 * Olvida la foto guardada de un lugar. Las URL de miniatura de Mapillary están firmadas y vencen:
 * si la imagen deja de cargar, la tarjeta llama a esto y pide una URL nueva.
 */
export function olvidarFoto(clave: string) {
  leerDisco()
  if (memoria.delete(clave)) guardarDisco()
}
