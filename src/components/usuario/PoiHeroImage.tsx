import type { ReactNode } from 'react'
import { ExternalLink, MapPin, RotateCw } from 'lucide-react'
import { COLOR_AYUDA, ICONO_AYUDA } from '../../lib/entorno'
import type { LugarAyuda } from '../../lib/lugaresAyuda'
import { useOptimizedPoiPhoto, type MotivoFallback } from '../../hooks/useOptimizedPoiPhoto'

interface Props {
  poi: LugarAyuda
  /** Tamaño fijo del contenedor (alto o aspect-ratio): la foto nunca mueve el resto de la tarjeta. */
  className?: string
  /** Botón de la ilustración cuando no hay foto. */
  onVerEnMapa?: () => void
  /** Lo que va encima desde el primer frame: categoría, cerrar. */
  children?: ReactNode
}

const DETALLE: Record<MotivoFallback, string> = {
  lenta: 'Buscando foto de la calle…',
  sin_foto: 'Sin foto de la calle',
  solo_vista: 'Hay una vista en 360°',
  error: 'No pudimos cargar la foto',
}

const BOTON =
  'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-slate-900/70 px-3.5 text-xs font-semibold text-slate-100 transition-colors duration-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 [@media(max-height:600px)_and_(max-width:767px)]:hidden'

// object-position arriba del centro: las cámaras van en autos y el borde inferior de la foto suele
// ser el capó; así se ve más fachada y menos auto.
const IMAGEN = 'absolute inset-0 h-full w-full object-cover object-[50%_38%]'

function mesAnio(iso: string | null) {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('es-CL', { month: 'short', year: 'numeric' })
}

/** Foto de la calle de un lugar de ayuda, con carga progresiva. Ver useOptimizedPoiPhoto. */
export default function PoiHeroImage(props: Props) {
  // Otro lugar = otra instancia: nunca se ve la foto del anterior.
  return <Hero key={props.poi.id} {...props} />
}

function Hero({ poi, className = 'h-28', onVerEnMapa, children }: Props) {
  const f = useOptimizedPoiPhoto(poi)
  const Icono = ICONO_AYUDA[poi.tipo]
  const color = COLOR_AYUDA[poi.tipo]
  const cargando = f.estado === 'loading_thumb'
  const hayFoto = f.estado === 'loading_full' || f.estado === 'loaded'
  const capturada = mesAnio(f.foto?.capturadaEn ?? null)
  const alt = `Calle junto a ${poi.nombre}`

  return (
    <div
      className={`relative w-full shrink-0 overflow-hidden bg-slate-800 ${className}`}
      aria-busy={cargando || f.motivo === 'lenta'}
      data-estado-foto={f.estado}
    >
      {cargando && <div className="skeleton-foto absolute inset-0" role="status" aria-label="Cargando foto del lugar" />}

      {/* Sin foto (o tarda): ilustración con el ícono del tipo de lugar */}
      {f.motivo && (
        <div className="absolute inset-0 bg-[radial-gradient(rgba(148,163,184,0.16)_1px,transparent_1px)] [background-size:16px_16px]">
          <Icono size={120} strokeWidth={1} className="absolute -top-3 left-1/2 -translate-x-1/2 opacity-[0.14]" style={{ color }} aria-hidden />
          <div className="absolute inset-x-3 bottom-2 z-10 flex min-h-11 items-center justify-between gap-2 [@media(max-height:600px)_and_(max-width:767px)]:min-h-0">
            <p className="min-w-0 leading-tight">
              <span className="block text-[13px] font-semibold text-slate-100">Vista referencial</span>
              <span className="block text-xs text-slate-300 [@media(max-height:600px)_and_(max-width:767px)]:sr-only">{DETALLE[f.motivo]}</span>
            </p>
            {f.motivo === 'error' ? (
              <button type="button" onClick={f.reintentar} className={BOTON}>
                <RotateCw size={13} aria-hidden /> Reintentar
              </button>
            ) : f.enlaceVista ? (
              <a href={f.enlaceVista} target="_blank" rel="noreferrer" className={BOTON}>
                <ExternalLink size={13} aria-hidden /> Vista de calle
              </a>
            ) : (
              onVerEnMapa && (
                <button type="button" onClick={onVerEnMapa} className={BOTON}>
                  <MapPin size={13} aria-hidden /> Ver en mapa
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Fase 1: miniatura de 256 px, borrosa mientras llega la grande */}
      {f.thumbUrl && (
        <img
          src={f.thumbUrl}
          alt={f.fullLista ? '' : alt}
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={f.alCargarThumb}
          onError={f.alFallarThumb}
          className={`${IMAGEN} scale-105 transition-[filter] duration-200 ${f.estado === 'loaded' ? '' : 'blur-[10px]'} ${f.thumbLista ? '' : 'invisible'}`}
        />
      )}

      {/* Fase 2: 640 px, aparece encima sin saltos. El key reinicia el <img> al cambiar de fuente. */}
      {f.fullUrl && (
        <img
          key={f.fullUrl}
          src={f.fullUrl}
          alt={f.fullLista ? alt : ''}
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={f.alCargarFull}
          onError={f.alFallarFull}
          className={`${IMAGEN} scale-105 transition-opacity duration-200 ${f.fullLista ? 'opacity-100' : 'opacity-0'}`}
        />
      )}

      {/* Degradado arriba (categoría y cerrar) y abajo (crédito) */}
      {hayFoto && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(2,6,23,0.6)_0%,transparent_38%,transparent_62%,rgba(15,22,38,0.85)_100%)]"
        />
      )}
      {children}
      {hayFoto && f.foto && (
        <a
          href={f.foto.enlace}
          target="_blank"
          rel="noreferrer"
          className="absolute bottom-2 right-3 text-xs text-slate-200 underline-offset-2 hover:underline"
        >
          Foto de la calle{capturada ? ` · ${capturada}` : ''}
        </a>
      )}
    </div>
  )
}
