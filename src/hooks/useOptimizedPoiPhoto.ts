import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchPlacePhoto, leerFotoGuardada, olvidarFoto, urlOptimizada, type FotoLugar, type ResultadoFoto } from '../lib/fotoLugar'

export type EstadoFotoPoi = 'idle' | 'loading_thumb' | 'loading_full' | 'loaded' | 'fallback'
/** Por qué no hay foto. 'lenta': aún se busca; si llega, reemplaza a la ilustración. */
export type MotivoFallback = 'lenta' | 'sin_foto' | 'solo_vista' | 'error'

/** Pasado este tiempo sin foto se muestra la ilustración (la búsqueda sigue de fondo). */
const ESPERA_MAX_MS = 1500

/** Foto grande: proxy WebP → original de Mapillary → quedarse con la miniatura. */
type PasoFull = 'proxy' | 'original' | 'ninguna'

interface PoiFoto {
  id: string
  lat: number
  lng: number
}

/**
 * Foto de un lugar en dos fases: miniatura de 256 px (~8 KB) y encima la de 640 px en WebP (~30 KB).
 * Si la búsqueda ya está guardada, la primera pintura sale con la URL puesta, sin esperar nada.
 *
 * El estado es de un solo lugar: quien lo use debe montar otra instancia (key) al cambiar de poi.
 */
export function useOptimizedPoiPhoto(poi: PoiFoto | null) {
  const [resultado, setResultado] = useState<ResultadoFoto | null>(() => (poi ? leerFotoGuardada(poi.id) : null))
  const [intento, setIntento] = useState(0)
  const [lenta, setLenta] = useState(false)
  const [thumb, setThumb] = useState<'cargando' | 'lista' | 'fallo'>('cargando')
  const [paso, setPaso] = useState<PasoFull>('proxy')
  const [fullLista, setFullLista] = useState(false)
  /** Las URL guardadas pudieron vencer: se pide una nueva, una sola vez. */
  const renovada = useRef(false)

  const id = poi?.id
  const lat = poi?.lat
  const lng = poi?.lng
  useEffect(() => {
    if (id == null || lat == null || lng == null) return
    let vigente = true
    // Con la búsqueda guardada responde al tiro.
    void fetchPlacePhoto(lat, lng, id).then((r) => {
      if (vigente) setResultado(r)
    })
    const reloj = setTimeout(() => setLenta(true), ESPERA_MAX_MS)
    return () => {
      vigente = false
      clearTimeout(reloj)
    }
  }, [id, lat, lng, intento])

  const pedirDeNuevo = useCallback(() => {
    setResultado(null)
    setLenta(false)
    setThumb('cargando')
    setPaso('proxy')
    setFullLista(false)
    setIntento((n) => n + 1)
  }, [])

  const foto: FotoLugar | null = resultado?.estado === 'lista' ? resultado.foto : null
  const thumbUrl = foto && thumb !== 'fallo' ? foto.urlChica : null
  const fullUrl = !foto || paso === 'ninguna' ? null : paso === 'proxy' ? urlOptimizada(foto.url) : foto.url
  const sinImagen = !!foto && !thumbUrl && !fullUrl

  // Fallaron la miniatura y la grande: URL nuevas una vez; si vuelve a fallar, ilustración.
  useEffect(() => {
    if (!sinImagen || renovada.current || id == null) return
    renovada.current = true
    olvidarFoto(id)
    pedirDeNuevo()
  }, [sinImagen, id, pedirDeNuevo])

  const visible = !!foto && (fullLista || (!!thumbUrl && thumb === 'lista'))
  let motivo: MotivoFallback | null = null
  if (resultado && resultado.estado !== 'lista') motivo = resultado.estado
  else if (sinImagen) motivo = 'error'
  else if (lenta && !visible) motivo = 'lenta'

  const estado: EstadoFotoPoi = !poi
    ? 'idle'
    : motivo
      ? 'fallback'
      : fullLista || (visible && paso === 'ninguna')
        ? 'loaded'
        : visible
          ? 'loading_full'
          : 'loading_thumb'

  return {
    estado,
    motivo,
    foto,
    thumbUrl,
    thumbLista: thumb === 'lista',
    fullUrl,
    fullLista,
    /** Panorámica en Mapillary cuando no hay foto plana. */
    enlaceVista: resultado?.estado === 'solo_vista' ? resultado.enlace : null,
    alCargarThumb: useCallback(() => setThumb('lista'), []),
    alFallarThumb: useCallback(() => setThumb('fallo'), []),
    alCargarFull: useCallback(() => setFullLista(true), []),
    alFallarFull: useCallback(() => setPaso((p) => (p === 'proxy' ? 'original' : 'ninguna')), []),
    reintentar: pedirDeNuevo,
  }
}
