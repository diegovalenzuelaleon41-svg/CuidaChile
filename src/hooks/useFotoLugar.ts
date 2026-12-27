import { useCallback, useEffect, useState } from 'react'
import { fetchPlacePhoto, type ResultadoFoto } from '../lib/fotoLugar'

export type EstadoFoto = { estado: 'cargando' } | ResultadoFoto

/**
 * Foto de Mapillary para un lugar: 'cargando' → 'lista' | 'sin_foto' | 'error'.
 * `reintentar` vuelve a pedirla (solo tiene sentido tras un error: lo demás queda en caché).
 * Cada respuesta se guarda con la clave del pedido que la trajo: si el lugar cambió o hubo un
 * reintento entretanto, no coincide y se sigue mostrando "cargando" hasta que llegue la buena.
 */
export function useFotoLugar(lugar: { id: string; lat: number; lng: number } | null) {
  const [intento, setIntento] = useState(0)
  const [respuesta, setRespuesta] = useState<{ clave: string; r: ResultadoFoto } | null>(null)

  const id = lugar?.id
  const lat = lugar?.lat
  const lng = lugar?.lng
  const clave = id == null ? null : `${id}#${intento}`

  useEffect(() => {
    if (clave == null || id == null || lat == null || lng == null) return
    let vigente = true
    void fetchPlacePhoto(lat, lng, id).then((r) => {
      if (vigente) setRespuesta({ clave, r })
    })
    return () => {
      vigente = false
    }
  }, [clave, id, lat, lng])

  const reintentar = useCallback(() => setIntento((n) => n + 1), [])
  const estado: EstadoFoto = respuesta && respuesta.clave === clave ? respuesta.r : { estado: 'cargando' }
  return { estado, reintentar }
}
