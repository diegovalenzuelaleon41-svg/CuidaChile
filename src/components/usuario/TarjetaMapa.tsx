import { useState } from 'react'
import { Building2, ExternalLink, Navigation, Phone, RotateCw, Shield, Trash2, X, type LucideIcon } from 'lucide-react'
import { CATEGORIAS_REPORTE, ETIQUETA_CATEGORIA, type CategoriaReporte, type EstadoReporte } from '../../lib/reportes'
import { ETIQUETA_AYUDA, type LugarAyuda } from '../../lib/lugaresAyuda'
import { distanciaTexto, ICONO_AYUDA } from '../../lib/entorno'
import { useFotoLugar } from '../../hooks/useFotoLugar'
import { olvidarFoto } from '../../lib/fotoLugar'

export type ItemMapa =
  | {
      tipo: 'aviso'
      id: string
      categoria: CategoriaReporte
      descripcion: string | null
      creadoEn: string
      estado: EstadoReporte
      propio: boolean
      color: string
    }
  | { tipo: 'ayuda'; id: string; lugar: LugarAyuda }

function hace(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
  if (min < 1) return 'recién'
  if (min < 60) return `hace ${min} min`
  return `hace ${Math.round(min / 60)} h`
}

function mesRevision(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })
}

/**
 * Tarjeta de vidrio al tocar algo en el mapa. Dice de dónde sale cada dato: un aviso validado por
 * la central, un reporte propio en revisión, o un lugar de OpenStreetMap (no verificado por nosotros).
 */
export default function TarjetaMapa({
  item,
  distanciaM,
  onCerrar,
  onComoLlegar,
  onEliminar,
}: {
  item: ItemMapa
  distanciaM: number | null
  onCerrar: () => void
  /** null: hay una ruta en curso, no se puede trazar otra. */
  onComoLlegar: ((lugar: LugarAyuda) => void) | null
  onEliminar: (id: string) => void
}) {
  const distancia = distanciaTexto(distanciaM)
  if (item.tipo === 'ayuda') {
    return <TarjetaAyuda lugar={item.lugar} distancia={distancia} onCerrar={onCerrar} onComoLlegar={onComoLlegar} />
  }

  const Icono: LucideIcon = CATEGORIAS_REPORTE.find((c) => c.id === item.categoria)?.Icono ?? Shield
  const color = item.color
  const categoria = item.propio && item.estado === 'pendiente' ? 'Tu reporte' : 'Aviso de vecinos'
  const titulo = ETIQUETA_CATEGORIA[item.categoria]
  const estado =
    item.estado === 'pendiente'
      ? `En revisión por la central · solo tú lo ves · ${hace(item.creadoEn)}`
      : `Validado por la central · ${hace(item.creadoEn)}`
  const detalle = item.descripcion
  const pie = item.estado === 'pendiente' ? 'Si la central lo valida, tus vecinos lo verán.' : 'Zona aproximada. Las rutas de CuidaChile la esquivan.'

  return (
    <section
      className="tarjeta-mapa pointer-events-auto w-full max-w-[420px] mx-auto rounded-[20px] border border-white/[0.08] bg-[#0F1626]/90 p-4 text-white shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl"
      aria-label={`${categoria}: ${titulo}`}
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
          style={{ backgroundColor: `${color}26`, color }}
          aria-hidden
        >
          <Icono size={21} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em]" style={{ color }}>
            {categoria}
          </p>
          <h2 className="mt-0.5 text-[16px] font-bold leading-snug">{titulo}</h2>
          <p className="mt-0.5 text-[12px] leading-snug text-slate-400">
            {estado}
            {distancia ? ` · ${distancia}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar"
          className="-mr-1 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X size={18} />
        </button>
      </div>

      {detalle && <p className="mt-3 text-[14px] leading-snug text-slate-200">{detalle}</p>}

      {item.propio && (
        <button
          type="button"
          onClick={() => onEliminar(item.id)}
          className="mt-3 flex h-10 items-center gap-1.5 rounded-xl border border-red-500/30 px-3 text-[13px] font-semibold text-red-300 transition-colors hover:bg-red-500/10"
        >
          <Trash2 size={15} /> Eliminar mi reporte
        </button>
      )}

      <p className="mt-3 text-[11px] leading-snug text-slate-500">{pie}</p>
    </section>
  )
}

/* ── Lugar de ayuda: tarjeta con foto real de la calle (Mapillary) ─────────────────────────── */

/**
 * Color del badge por tipo de lugar: salud en cian, policía en azul, bomberos en naranja.
 * Sobre el fondo del badge (slate-950 al 75 %) todos superan 4,5:1.
 */
const COLOR_AYUDA: Record<LugarAyuda['tipo'], string> = {
  carabineros: '#60A5FA',
  pdi: '#60A5FA',
  salud: '#22D3EE',
  bomberos: '#FB923C',
}

const NUMERO_EMERGENCIA: Record<LugarAyuda['tipo'], string> = {
  carabineros: '133',
  pdi: '134',
  salud: '131',
  bomberos: '132',
}

/** Apple Maps en iPhone/iPad; Google Maps en el resto. Abre la ruta al lugar en la app externa. */
function urlMapasExternos(l: LugarAyuda) {
  const destino = `${l.lat},${l.lng}`
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return ios
    ? `https://maps.apple.com/?daddr=${destino}&q=${encodeURIComponent(l.nombre)}`
    : `https://www.google.com/maps/dir/?api=1&destination=${destino}`
}

function mesAnio(iso: string | null) {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('es-CL', { month: 'short', year: 'numeric' })
}

const FOCO = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900'
const BOTON_CUADRADO = `flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.12] text-slate-100 transition-colors duration-200 hover:bg-white/10 active:scale-[0.97] ${FOCO}`

function TarjetaAyuda({
  lugar: l,
  distancia,
  onCerrar,
  onComoLlegar,
}: {
  lugar: LugarAyuda
  distancia: string | null
  onCerrar: () => void
  onComoLlegar: ((lugar: LugarAyuda) => void) | null
}) {
  const { estado: foto, reintentar } = useFotoLugar(l)
  const [imagenCargada, setImagenCargada] = useState(false)
  // 0: primera URL · 1: ya se pidió una URL nueva tras un fallo · 2: tampoco cargó → placeholder
  const [fallosImagen, setFallosImagen] = useState(0)

  function imagenFallo() {
    if (fallosImagen === 0) {
      olvidarFoto(l.id)
      reintentar()
    }
    setFallosImagen((n) => n + 1)
  }

  const mostrarImagen = foto.estado === 'lista' && fallosImagen < 2
  const cargando = foto.estado === 'cargando' || (mostrarImagen && !imagenCargada)
  const sinFoto = foto.estado === 'sin_foto' || (foto.estado === 'lista' && fallosImagen >= 2)
  const Icono = ICONO_AYUDA[l.tipo]
  const color = COLOR_AYUDA[l.tipo]
  const revisado = mesRevision(l.revisado_en)
  const capturada = foto.estado === 'lista' ? mesAnio(foto.foto.capturadaEn) : null

  return (
    <section
      className="tarjeta-mapa pointer-events-auto mx-auto w-full max-w-[420px] overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#0F1626]/95 text-white shadow-[0_16px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl"
      aria-label={`Ayuda cercana: ${l.nombre}`}
      aria-live="polite"
    >
      {/* Foto hero 16/7. object-position arriba del centro: las cámaras van en autos y el borde
          inferior de la foto suele ser el capó; así se ve más fachada y menos auto. */}
      <div className="relative aspect-[16/7] min-h-[150px] w-full shrink-0 overflow-hidden bg-slate-800" aria-busy={cargando}>
        {cargando && <div className="skeleton-foto absolute inset-0" role="status" aria-label="Cargando foto del lugar" />}

        {mostrarImagen && (
          <img
            src={foto.foto.url}
            alt={`Calle junto a ${l.nombre}`}
            decoding="async"
            onLoad={() => setImagenCargada(true)}
            onError={imagenFallo}
            className={`absolute inset-0 h-full w-full scale-[1.06] object-cover object-[50%_38%] transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              imagenCargada ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

        {(sinFoto || foto.estado === 'solo_vista') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-800 bg-[radial-gradient(rgba(148,163,184,0.12)_1px,transparent_1px)] px-6 pt-12 pb-2 text-center [background-size:16px_16px]">
            <Building2 size={24} className="text-slate-500" aria-hidden />
            <p className="text-xs font-medium text-slate-300">
              {foto.estado === 'solo_vista' ? 'Vista de calle disponible' : 'Foto no disponible'}
            </p>
            {foto.estado === 'solo_vista' && (
              <a
                href={foto.enlace}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex h-11 items-center gap-1.5 rounded-full border border-white/15 px-4 text-xs font-semibold text-slate-100 transition-colors duration-200 hover:bg-white/10 ${FOCO}`}
              >
                <ExternalLink size={13} aria-hidden /> Ver vista de calle
              </a>
            )}
          </div>
        )}

        {foto.estado === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-800 px-6 pt-12 pb-2 text-center">
            <p className="text-xs text-slate-300">No pudimos cargar la foto. Revisa tu conexión.</p>
            <button
              type="button"
              onClick={reintentar}
              className={`inline-flex h-11 items-center gap-1.5 rounded-full border border-white/15 px-4 text-xs font-semibold text-slate-100 transition-colors duration-200 hover:bg-white/10 ${FOCO}`}
            >
              <RotateCw size={13} aria-hidden /> Reintentar
            </button>
          </div>
        )}

        {/* Degradado arriba (badge y cerrar) y abajo (crédito de la foto) */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(2,6,23,0.6)_0%,transparent_38%,transparent_62%,rgba(15,22,38,0.85)_100%)]"
        />

        <span
          className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 px-2.5 py-1 text-xs font-semibold backdrop-blur-md"
          style={{ color }}
        >
          <Icono size={13} aria-hidden /> {ETIQUETA_AYUDA[l.tipo]}
        </span>
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar"
          className={`absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/65 text-slate-100 backdrop-blur-md transition-colors duration-200 hover:bg-slate-950/85 hover:text-white ${FOCO}`}
        >
          <X size={18} />
        </button>
        {mostrarImagen && imagenCargada && (
          <a
            href={foto.foto.enlace}
            target="_blank"
            rel="noreferrer"
            className="absolute bottom-2 right-3 text-xs text-slate-200 underline-offset-2 hover:underline"
          >
            Foto de la calle{capturada ? ` · ${capturada}` : ''}
          </a>
        )}
      </div>

      <div className="flex flex-col gap-3 p-4">
        <div>
          <h2 className="text-lg font-bold leading-snug text-white">{l.nombre}</h2>
          <p className="mt-1 text-[13px] leading-snug text-[#94A3B8]">
            {[distancia, l.direccion].filter(Boolean).join(' · ') || ETIQUETA_AYUDA[l.tipo]}
          </p>
        </div>

        <div className="flex gap-2">
          {onComoLlegar ? (
            <button
              type="button"
              onClick={() => onComoLlegar(l)}
              className={`flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-[#2563EB] text-sm font-bold text-white transition-colors duration-200 hover:bg-[#1D4ED8] active:scale-[0.98] ${FOCO}`}
            >
              <Navigation size={16} aria-hidden /> Cómo llegar
            </button>
          ) : (
            <a
              href={urlMapasExternos(l)}
              target="_blank"
              rel="noreferrer"
              className={`flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-white/[0.12] text-sm font-semibold text-slate-100 transition-colors duration-200 hover:bg-white/10 ${FOCO}`}
            >
              <ExternalLink size={16} aria-hidden /> Abrir en Mapas
            </a>
          )}
          {l.telefono && (
            <a href={`tel:${l.telefono.replace(/[^\d+]/g, '')}`} aria-label={`Llamar a ${l.nombre}`} className={BOTON_CUADRADO}>
              <Phone size={17} aria-hidden />
            </a>
          )}
          {onComoLlegar && (
            <a
              href={urlMapasExternos(l)}
              target="_blank"
              rel="noreferrer"
              aria-label={`Abrir ${l.nombre} en la app de mapas`}
              title="Abrir en la app de mapas"
              className={BOTON_CUADRADO}
            >
              <ExternalLink size={17} aria-hidden />
            </a>
          )}
        </div>

        <div className="space-y-0.5 text-xs leading-snug text-slate-400">
          <p>
            Si es urgente, llama al <strong className="font-semibold text-slate-200">{NUMERO_EMERGENCIA[l.tipo]}</strong>.
          </p>
          <p>
            Datos: OpenStreetMap{revisado ? ` (${revisado})` : ''} · Fotos:{' '}
            <a href="https://www.mapillary.com" target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
              Mapillary
            </a>
          </p>
        </div>
      </div>
    </section>
  )
}
