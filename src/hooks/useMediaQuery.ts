import { useCallback, useSyncExternalStore } from 'react'

/** true mientras la media query se cumpla; se actualiza al girar el teléfono o cambiar el ancho. */
export function useMediaQuery(query: string) {
  const suscribir = useCallback(
    (avisar: () => void) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', avisar)
      return () => mq.removeEventListener('change', avisar)
    },
    [query],
  )
  return useSyncExternalStore(
    suscribir,
    () => window.matchMedia(query).matches,
    () => false,
  )
}
