/** Piezas compartidas de "Explora tu entorno" (tarjeta del mapa y vista en lista). */
import { Badge, Cross, Flame, Shield, type LucideIcon } from 'lucide-react'
import type { LugarAyuda, TipoAyuda } from './lugaresAyuda'

export const ICONO_AYUDA: Record<TipoAyuda, LucideIcon> = {
  carabineros: Shield,
  pdi: Badge,
  salud: Cross,
  bomberos: Flame,
}

export function distanciaTexto(m: number | null) {
  if (m == null) return null
  return m < 1000 ? `a ${Math.max(10, Math.round(m / 10) * 10)} m de ti` : `a ${(m / 1000).toFixed(1).replace('.', ',')} km de ti`
}

/**
 * Color de cada tipo de lugar, en el mapa y en la tarjeta: salud en cian, policía en azul,
 * bomberos en naranja. Sobre el fondo de los badges (slate-950 al 75 %) todos superan 4,5:1.
 */
export const COLOR_AYUDA: Record<TipoAyuda, string> = {
  carabineros: '#60A5FA',
  pdi: '#60A5FA',
  salud: '#22D3EE',
  bomberos: '#FB923C',
}

/** Apple Maps en iPhone/iPad; Google Maps en el resto. Abre la ruta al lugar en la app externa. */
export function urlMapasExternos(l: Pick<LugarAyuda, 'lat' | 'lng' | 'nombre'>) {
  const destino = `${l.lat},${l.lng}`
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return ios
    ? `https://maps.apple.com/?daddr=${destino}&q=${encodeURIComponent(l.nombre)}`
    : `https://www.google.com/maps/dir/?api=1&destination=${destino}`
}
