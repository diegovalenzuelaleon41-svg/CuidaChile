import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

// Vite empaqueta el worker como asset aparte: hay que indicarle la URL.
// Sin esto el mapa falla con "Worker failed to load" y nunca dispara 'load'.
maplibregl.config.WORKER_URL = mapWorkerUrl
import {
  Briefcase, CheckCircle2, ChevronRight, Clock3, Crosshair, Home, KeyRound, LocateFixed, MapPin, MapPinned,
  Copy, EyeOff, Heart, List, MessageCircle, Minus, Moon, Navigation, Plus, Search, ExternalLink, Share2, ShieldCheck, Star, Sun, Vibrate, Volume2, VolumeX, X, Zap,
  Phone,
} from 'lucide-react'
import {
  callar,
  guardarModoDiscreto,
  guardarPreferenciaVoz,
  hablar,
  leerModoDiscreto,
  leerPreferenciaVoz,
  vozDisponible,
} from '../lib/voz'
import { useControlBienestar } from '../hooks/useControlBienestar'
import { useSinRespuesta } from '../hooks/useSinRespuesta'
import { ModalCalificar, ModalLlegaste, ModalTodoBien } from '../components/usuario/ModalesRuta'
import AvisarContactos from '../components/usuario/AvisarContactos'
import ModalLugar from '../components/usuario/ModalLugar'
import { borrarLugar, cargarLugares, guardarLugar, NOMBRE_LUGAR, type Lugar, type TipoLugar } from '../lib/lugares'
import { useAcompanantes } from '../hooks/useAcompanantes'
import { useCapasExplora, type PuntoAviso, type PuntoAyuda, type SeleccionMapa } from '../hooks/useCapasExplora'
import { cargarLugaresAyuda, ETIQUETA_AYUDA, type LugarAyuda } from '../lib/lugaresAyuda'
import TarjetaMapa, { type ItemMapa } from '../components/usuario/TarjetaMapa'
import { COLOR_AYUDA, ICONO_AYUDA, urlMapasExternos } from '../lib/entorno'
import { useCamaraVisible } from '../hooks/useCamaraVisible'
import { prefetchNearbyPoiPhotos } from '../lib/fotoLugar'
import { useNavegacionAyuda } from '../hooks/useNavegacionAyuda'
import ListaEntorno, { type FilaEntorno } from '../components/usuario/ListaEntorno'
import CuentaRegresivaSOS from '../components/usuario/CuentaRegresivaSOS'
import { agitarDisponible, guardarAgitarSOS, leerAgitarSOS, pedirPermisoMovimiento, useAgitar } from '../hooks/useAgitar'
import { useAuth } from '../auth/AuthContext'
import { useTheme } from '../hooks/useTheme'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { supabase } from '../lib/supabase'
import { buscarDirecciones, direccionDesdeCoords, type ResultadoGeo } from '../lib/geocoding'
import { obtenerRutaCalles } from '../lib/rutaOSRM'
import { useSeguridad, type Contacto } from '../store/usoSeguridad'
import CuidaChileMobileLayout from '../components/usuario/CuidaChileMobileLayout'
import DashboardHeader from '../components/usuario/DashboardHeader'
import MapaSeguro, { type GpsEstado, type MapEstado } from '../components/usuario/MapaSeguro'
import { preconnect } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import BottomNav, { type TabId } from '../components/usuario/BottomNav'
import StatsRuta from '../components/usuario/StatsRuta'
import CirculoLista from '../components/usuario/CirculoLista'
import HistorialLista from '../components/usuario/HistorialLista'
import ChatConOperador from '../components/usuario/ChatConOperador'
import { useChat, useChatAcompanamiento } from '../hooks/useChatAcompanamiento'
import BuscandoOperador from '../components/usuario/BuscandoOperador'
import BotonSOS from '../components/usuario/BotonSOS'
import BotonIniciarRuta from '../components/usuario/BotonIniciarRuta'
import BotonReportar from '../components/usuario/BotonReportar'
import { useAcompanamiento } from '../hooks/useAcompanamiento'
import { useSOS } from '../hooks/useSOS'
import { useSesionLlamada } from '../hooks/useSesionLlamada'
import { useLlamadaVoz } from '../hooks/useLlamadaVoz'
import { formatoDuracion } from '../lib/llamadas'
import type { Acompanamiento } from '../lib/acompanamientos'
import { ModalRuta, ModalContacto, type FormContacto } from '../components/usuario/Modales'
import ModalReporte from '../components/usuario/ModalReporte'
import {
  CATEGORIAS_REPORTE, ETIQUETA_CATEGORIA, FORM_REPORTE_VACIO, distanciaM, subirEvidencia, tipoAudio,
  type CategoriaReporte, type EstadoReporte, type FormReporte, type GravedadReporte,
} from '../lib/reportes'
import PantallaSOS, { type EstadoPantallaSOS } from '../components/usuario/PantallaSOS'
import { useLinterna, useSirena } from '../hooks/useAutoproteccion'
import { ModalCrearPin, ModalPinCoaccion, ModalPinPerfil } from '../components/usuario/PinSeguridad'
import { ModalTelefono } from '../components/usuario/TelefonoPerfil'
import { formatearTelefono } from '../lib/telefono'
import { consultarTienePin, consultarTienePinCoaccion, tomarMarcaRestablecerPin } from '../lib/pin'

// Reporte comunitario: pin visible 6 h; a las 2 h se atenúa a amarillo.
// La comunidad ve los validados (reportes_publicos, sin autor); el autor
// además ve los suyos mientras la central los revisa.
interface Reporte {
  id: string
  lat: number
  lng: number
  categoria: CategoriaReporte
  gravedad: GravedadReporte
  descripcion: string | null
  creado_en: string
  /** Propio: se puede borrar. */
  propio: boolean
  estado: EstadoReporte
}

const COLOR_GRAVEDAD: Record<Reporte['gravedad'], string> = {
  rojo: '#DC2626',
  amarillo: '#F59E0B',
  azul: '#2563EB',
}

/** Pin gris: reporte propio que la central aún no valida (solo lo ve su autor). */
const COLOR_EN_REVISION = '#64748B'

/** Radio para avisar "alerta validada cerca de ti". */
const RADIO_AVISO_BARRIAL_M = 1000

// Orden de superposición: rojo encima de amarillo, amarillo encima de azul.
const RANK_GRAVEDAD: Record<Reporte['gravedad'], number> = {
  rojo: 3,
  amarillo: 2,
  azul: 1,
}

/** Opacidad por antigüedad (time decay): 0 h → 0.8, 5 h → 0.1, piso 0.1. */
function opacidadReporte(creadoEn: string, ahora = Date.now()): number {
  const edadH = Math.max(0, (ahora - new Date(creadoEn).getTime()) / 3_600_000)
  return Math.max(0.1, 0.8 - edadH * 0.14)
}

/** Color efectivo del pin (null = no mostrar): >6 h se oculta, >2 h pasa a amarillo. */
function colorReporte(r: Reporte, ahora = Date.now()): string | null {
  const edadH = (ahora - new Date(r.creado_en).getTime()) / 3_600_000
  if (!(edadH >= 0) || edadH >= 6) return null
  if (r.estado === 'pendiente') return COLOR_EN_REVISION
  if (edadH >= 2) return COLOR_GRAVEDAD.amarillo
  return COLOR_GRAVEDAD[r.gravedad] ?? COLOR_GRAVEDAD.amarillo
}

function edadCorta(iso: string, ahora = Date.now()): string {
  const min = Math.max(0, Math.round((ahora - new Date(iso).getTime()) / 60_000))
  if (min < 1) return 'ahora mismo'
  if (min < 60) return `hace ${min} min`
  return `hace ${Math.round(min / 60)} h`
}

const SANTIAGO: [number, number] = [-70.6693, -33.4489]
// Estilo limpio y luminoso tipo landing (CARTO Positron).
// Se evaluó OpenFreeMap Liberty (`https://tiles.openfreemap.org/styles/liberty`),
// más colorido pero con más ruido visual: Positron combina mejor con el azul
// #2563EB de CuidaChile (máximo contraste ruta/fondo). Para comparar basta
// cambiar esta constante.
const MAP_STYLE_OSCURO = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
const MAP_STYLE_FALLBACK = 'https://tiles.openfreemap.org/styles/liberty'

/** Ruta a la espera de operador; se activa en el mapa cuando el acompañamiento pasa a EN_CURSO. */
interface RutaPendiente {
  id: string
  origen: string
  destino: string
  origenLng: number | null
  origenLat: number | null
  destinoLat: number | null
  destinoLng: number | null
}

/**
 * Tiñe CARTO Dark Matter al estilo de la app: fondo azul marino casi negro, calles en cian
 * eléctrico tenue y agua/edificios en azules profundos. Se aplica en cada 'load'. Usa el esquema
 * de CARTO (source-layers roads/water/buildings/landuse) y filtra por tipo, no por id exacto.
 */
function teñirMapa(map: maplibregl.Map) {
  const capas = map.getStyle()?.layers ?? []
  for (const capa of capas) {
    const fuente = 'source-layer' in capa ? capa['source-layer'] : undefined
    try {
      if (capa.type === 'background') {
        map.setPaintProperty(capa.id, 'background-color', '#050B14')
      } else if (capa.type === 'line' && fuente === 'roads' && !/rail|aeroway/.test(capa.id)) {
        if (/_case/.test(capa.id)) {
          // Bordes de calle: del color del fondo, separan las líneas cian
          map.setPaintProperty(capa.id, 'line-color', '#050B14')
        } else {
          // Vías principales más brillantes que las calles de barrio
          const principal = /mot|trunk|pri/.test(capa.id)
          map.setPaintProperty(capa.id, 'line-color', principal ? 'rgba(56,189,248,0.6)' : 'rgba(59,130,246,0.38)')
        }
      } else if (capa.type === 'fill' && fuente === 'water') {
        map.setPaintProperty(capa.id, 'fill-color', '#06142B')
      } else if (capa.type === 'line' && fuente === 'water') {
        map.setPaintProperty(capa.id, 'line-color', '#0B2A55')
      } else if (capa.type === 'fill' && fuente === 'buildings') {
        map.setPaintProperty(capa.id, 'fill-color', '#0B1628')
        try { map.setPaintProperty(capa.id, 'fill-outline-color', 'rgba(59,130,246,0.18)') } catch { /* noop */ }
      } else if (capa.type === 'fill' && fuente === 'landuse') {
        map.setPaintProperty(capa.id, 'fill-color', '#08111F')
      }
    } catch { /* capa sin esa propiedad: se deja como viene */ }
  }
}

/** Distancia aproximada en metros entre dos puntos [lng, lat] (basta para distancias cortas). */
function metrosEntre(a: [number, number], b: [number, number]) {
  const k = Math.cos((a[1] * Math.PI) / 180) * 111_320
  return Math.hypot((a[0] - b[0]) * k, (a[1] - b[1]) * 110_540)
}

/** A menos de esto del destino, "Llegué" se destaca. */
const RADIO_LLEGADA_M = 80

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

function fmtDur(ms: number) {
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

export default function Usuario() {
  // La ruta está envuelta en <Protected>: aquí siempre hay sesión.
  const { user, signOut } = useAuth()
  // Conexiones listas para las fotos (van al <head>, solo en esta pantalla).
  preconnect('https://graph.mapillary.com', { crossOrigin: 'anonymous' })
  preconnect('https://wsrv.nl')
  const { esOscuro, toggleTheme } = useTheme()
  // Generación del estilo: cambia en cada 'load' y fuerza el redibujado de
  // las capas propias (ruta, previa, zonas). El mapa es siempre oscuro.
  const [estiloKey, setEstiloKey] = useState(0)
  const {
    rutaActiva, alertaActiva, contactos, historial,
    iniciarRuta, finalizarRuta, setAlerta, setContactos, setHistorial,
  } = useSeguridad()

  const [nombre, setNombre] = useState<string>(user?.email ?? 'Usuario')
  // ?tab=perfil permite abrir una pestaña directo (p. ej. desde el menú del header).
  const [searchParams, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState<TabId>(() => (searchParams.get('tab') === 'perfil' ? 'perfil' : 'inicio'))
  const [pos, setPos] = useState<[number, number]>(SANTIAGO)
  const [mapEstado, setMapEstado] = useState<MapEstado>('cargando')
  const [gpsEstado, setGpsEstado] = useState<GpsEstado>('pendiente')
  const [gpsDetalle, setGpsDetalle] = useState<string | null>(null)
  const [permisoGps, setPermisoGps] = useState<'granted' | 'denied' | 'prompt' | 'desconocido'>('desconocido')
  const [mapIntento, setMapIntento] = useState(0)
  const [mapDetalle, setMapDetalle] = useState<string | null>(null)
  const [showRuta, setShowRuta] = useState(false)
  const [destino, setDestino] = useState('')
  const [destSel, setDestSel] = useState<ResultadoGeo | null>(null)
  const [sugs, setSugs] = useState<ResultadoGeo[]>([])
  const [buscando, setBuscando] = useState(false)
  // Origen editable: por defecto GPS, pero se puede escribir la dirección exacta
  const [origen, setOrigen] = useState('')
  const [origenSel, setOrigenSel] = useState<ResultadoGeo | null>(null)
  const [sugsOrigen, setSugsOrigen] = useState<ResultadoGeo[]>([])
  const [buscandoOrigen, setBuscandoOrigen] = useState(false)
  const [dirActual, setDirActual] = useState<string | null>(null)
  const [acc, setAcc] = useState<number | null>(null)
  const [lineaRuta, setLineaRuta] = useState<[number, number][] | null>(null)
  const [infoRuta, setInfoRuta] = useState<{ distanciaM: number; duracionS: number } | null>(null)
  const [showContacto, setShowContacto] = useState(false)
  /** id del contacto que se edita en el modal; null = agregar uno nuevo. */
  const [editandoContacto, setEditandoContacto] = useState<string | null>(null)
  const [formC, setFormC] = useState<FormContacto>({ nombre: '', telefono: '', relacion: 'familia' })
  // Reportes comunitarios
  const [reportes, setReportes] = useState<Reporte[]>([])
  // Las rutas eligen la alternativa que pasa cerca de menos reportes (rutaOSRM).
  const puntosReportes = () => reportesRef.current.map((r): [number, number] => [r.lng, r.lat])
  const [showReporte, setShowReporte] = useState(false)
  // Para el canal Realtime (que no se re-suscribe en cada carga).
  const reportesRef = useRef<Reporte[]>([])
  reportesRef.current = reportes
  const [formRep, setFormRep] = useState<FormReporte>(FORM_REPORTE_VACIO)
  // Resultado de la revisión de un reporte propio (la central lo validó o descartó).
  const [avisoReporte, setAvisoReporte] = useState<'validado' | 'descartado' | null>(null)
  const [repGuardando, setRepGuardando] = useState(false)
  // Ubicación del reporte: GPS por defecto o elegida en el mapa (pin central)
  const [reportLoc, setReportLoc] = useState<{ lat: number; lng: number } | null>(null)
  const [selReporte, setSelReporte] = useState(false)
  const [centroRep, setCentroRep] = useState<{ lat: number; lng: number } | null>(null)
  const [showChat, setShowChat] = useState(false)
  const [showSosModal, setShowSosModal] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [aviso, setAviso] = useState<string | null>(null)
  // Destino elegido con pin central (prevista antes de confirmar)
  const [preview, setPreview] = useState<{ lat: number; lng: number; etiqueta: string } | null>(null)
  const [previewInfo, setPreviewInfo] = useState<{ distanciaM: number; duracionS: number; reportesEvitados: number } | null>(null)
  const [previewLinea, setPreviewLinea] = useState<[number, number][] | null>(null)
  const [previewCargando, setPreviewCargando] = useState(false)
  // ── Modo "pin central": arrastrar para seleccionar destino ──
  const [seleccionandoDestino, setSeleccionandoDestino] = useState(false)
  const [centroMapa, setCentroMapa] = useState<{ lat: number; lng: number } | null>(null)
  const [centroMovido, setCentroMovido] = useState(false)
  const [seleccionMapa, setSeleccionMapa] = useState<SeleccionMapa>(null)

  const mapRef = useRef<HTMLDivElement | null>(null)
  const mapObj = useRef<maplibregl.Map | null>(null)
  const markerRef = useRef<maplibregl.Marker | null>(null)
  const destMarkerRef = useRef<maplibregl.Marker | null>(null)
  const previewMarkerRef = useRef<maplibregl.Marker | null>(null)
  const debounceRef = useRef<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const debounceOrigenRef = useRef<number | null>(null)
  const abortOrigenRef = useRef<AbortController | null>(null)
  // Para volar la cámara a tu posición real solo con el primer fix GPS.
  const fijadoInicial = useRef(false)
  // Flag fresco del modo pin-central (el mapa vive fuera de React)
  const seleccionandoRef = useRef(false)
  seleccionandoRef.current = seleccionandoDestino
  // Flag del modo "ubicar reporte" (pin central para el reporte, no destino)
  const selReporteRef = useRef(false)
  selReporteRef.current = selReporte
  // Estado fresco para handlers del mapa (se crea una sola vez)
  const estadoRef = useRef({ pos, tab, hayRuta: !!rutaActiva })
  estadoRef.current = { pos, tab, hayRuta: !!rutaActiva }

  // Acompañamiento en vivo con un operador (Realtime). Al operador solo se
  // le envía GPS real: con el fallback de Santiago no se manda nada.
  const gpsRealRef = useRef<[number, number] | null>(null)
  gpsRealRef.current = gpsEstado === 'ok' ? pos : null
  const {
    acomp,
    solicitar: solicitarAcomp,
    cancelar: cancelarAcomp,
    finalizar: finalizarAcomp,
    limpiar: limpiarAcomp,
  } = useAcompanamiento(user?.id, () => gpsRealRef.current)
  const [cancelandoAcomp, setCancelandoAcomp] = useState(false)
  // Entre confirmar la ruta y que exista la solicitud: el botón muestra "Buscando operador…".
  const [solicitandoRuta, setSolicitandoRuta] = useState(false)
  // SOS real (tabla alertas + Realtime): mismo GPS real que el acompañamiento.
  const sos = useSOS(user?.id, () => gpsRealRef.current)
  // Avisos hablados del SOS: opcionales y apagados por defecto (src/lib/voz.ts).
  const [vozSOS, setVozSOS] = useState(leerPreferenciaVoz)
  // Modo discreto: sin voz, sin vibración, sin sirena ni rojo en la pantalla SOS.
  const [discreto, setDiscreto] = useState(leerModoDiscreto)
  const vozSOSRef = useRef(vozSOS && !discreto)
  useEffect(() => {
    vozSOSRef.current = vozSOS && !discreto
  }, [vozSOS, discreto])
  // SOS sin el botón: /usuario?sos=1 (atajo del ícono, Atajos de iPhone, Siri) o agitar el teléfono.
  // Siempre pasa por una cuenta regresiva cancelable.
  const [cuentaSOS, setCuentaSOS] = useState<'atajo' | 'agitar' | null>(() =>
    searchParams.get('sos') === '1' ? 'atajo' : null,
  )
  const [agitarSOS, setAgitarSOS] = useState(leerAgitarSOS)
  // Se saca ?sos=1 de la URL: recargar no debe volver a disparar la cuenta.
  useEffect(() => {
    if (!searchParams.has('sos')) return
    setSearchParams(
      (prev) => {
        prev.delete('sos')
        return prev
      },
      { replace: true },
    )
  }, [searchParams, setSearchParams])
  // Llamada de voz con la central (LiveKit), ligada al SOS abierto.
  const { sesion: sesionLlamada } = useSesionLlamada(sos.alerta?.id ?? null)
  const voz = useLlamadaVoz(sesionLlamada)
  const enLlamada = voz.fase !== 'inactiva' && voz.fase !== 'error'
  // Plan B si la voz falla: chat de la alerta SOS con el operador.
  const chatSOS = useChat('alerta_id', sos.alerta?.id ?? null, 'usuario')
  const [showChatSOS, setShowChatSOS] = useState(false)
  const [vistosSOS, setVistosSOS] = useState<{ id: string | null; n: number }>({ id: null, n: 0 })
  const mensajesOperadorSOS = chatSOS.mensajes.filter((m) => m.emisor_rol === 'operador').length
  const noLeidosSOS =
    showChatSOS || !sos.alerta ? 0 : mensajesOperadorSOS - (vistosSOS.id === sos.alerta.id ? vistosSOS.n : 0)
  function abrirChatSOS(abrir: boolean) {
    setShowChatSOS(abrir)
    setVistosSOS({ id: sos.alerta?.id ?? null, n: mensajesOperadorSOS })
  }
  // Autoprotección: viven aquí (no en la pantalla) para seguir activas si se oculta.
  const sirena = useSirena()
  const linterna = useLinterna()
  const [sosError, setSosError] = useState(false)
  const [cancelandoSos, setCancelandoSos] = useState(false)
  // PIN de seguridad: null = consultando (o sin red; no se bloquea la app por eso).
  const [tienePin, setTienePin] = useState<boolean | null>(null)
  // Abierto desde Perfil; 'restablecer' al volver de verificar con Google.
  const [pinPerfil, setPinPerfil] = useState<'cambiar' | 'restablecer' | null>(() =>
    tomarMarcaRestablecerPin() ? 'restablecer' : null,
  )
  // PIN de coacción: null = consultando.
  const [tieneCoaccion, setTieneCoaccion] = useState<boolean | null>(null)
  const [showCoaccion, setShowCoaccion] = useState(false)
  // Ruta recién terminada con operador: se pide una nota.
  const [calificar, setCalificar] = useState<string | null>(null)
  const [showCompartirRuta, setShowCompartirRuta] = useState(false)
  // Casa y Trabajo guardados (src/lib/lugares.ts).
  const [lugares, setLugares] = useState<Lugar[]>([])
  const [lugarEditando, setLugarEditando] = useState<TipoLugar | null>(null)
  // "Llegaste": tras terminar la ruta con "Llegué" (nombres de quienes acompañaban desde el link).
  const [llegada, setLlegada] = useState<string[] | null>(null)
  // Chat real con el operador de la central (tabla mensajes + Realtime).
  const chat = useChatAcompanamiento(acomp?.id ?? null, 'usuario')
  // Mensajes del operador ya vistos (se marca al abrir/cerrar el chat).
  const [vistosOperador, setVistosOperador] = useState<{ acompId: string | null; n: number }>({ acompId: null, n: 0 })
  const mensajesOperador = chat.mensajes.filter((m) => m.emisor_rol === 'operador').length
  const noLeidos =
    showChat || !acomp ? 0 : mensajesOperador - (vistosOperador.acompId === acomp.id ? vistosOperador.n : 0)
  function abrirChat(abrir: boolean) {
    setShowChat(abrir)
    setVistosOperador({ acompId: acomp?.id ?? null, n: mensajesOperador })
  }
  // Datos de la ruta recién solicitada (coords exactas) hasta que un operador la acepta.
  const rutaPendienteRef = useRef<RutaPendiente | null>(null)
  // Acompañamiento visto en PENDIENTE en esta pestaña: al conectarse, el operador saluda.
  // (Si se retoma uno ya EN_CURSO tras recargar, no se repite el saludo.)
  const pendienteVistoRef = useRef<string | null>(null)


  // Perfil
  /** undefined = aún no se sabe (o no se pudo leer): no se le pide nada. */
  const [telefono, setTelefono] = useState<string | null | undefined>(undefined)
  const [modalTelefono, setModalTelefono] = useState<'perfil' | 'pedido' | null>(null)
  /** "Ahora no": no se vuelve a pedir hasta la próxima sesión. */
  const [telefonoPospuesto, setTelefonoPospuesto] = useState(() => {
    try { return sessionStorage.getItem('cuida:telefono-pospuesto') === '1' } catch { return false }
  })
  useEffect(() => {
    if (!user) return
    let vivo = true
    ;(async () => {
      try {
        const { data } = await supabase.from('perfil').select('nombre, telefono').eq('id', user.id).maybeSingle()
        if (vivo && data?.nombre) setNombre(data.nombre)
        if (vivo && data) setTelefono(data.telefono || null)
      } catch { /* noop */ }
    })()
    return () => { vivo = false }
  }, [user])

  // ¿Ya creó su PIN de seguridad? Si no, se le pide al entrar.
  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    let vivo = true
    void consultarTienePin().then((tiene) => {
      if (vivo) setTienePin(tiene)
    })
    void consultarTienePinCoaccion().then((tiene) => {
      if (vivo) setTieneCoaccion(tiene)
    })
    return () => { vivo = false }
  }, [userId])

  // Monitor del permiso de ubicación: dice QUÉ ve el navegador
  // (granted/denied/prompt) y reintenta solo cuando cambia a granted.
  // Si es 'denied', el navegador jamás mostrará el diálogo: hay que
  // desbloquearlo en el candado de la barra de direcciones.
  useEffect(() => {
    let vivo = true
    let estado: PermissionStatus | null = null
    ;(async () => {
      try {
        if (!('permissions' in navigator) || !navigator.permissions?.query) {
          if (vivo) setPermisoGps('desconocido')
          return
        }
        estado = await navigator.permissions.query({ name: 'geolocation' })
        if (!vivo) return
        const actual = estado.state as 'granted' | 'denied' | 'prompt'
        setPermisoGps(actual)
        try { console.info(`[gps] permiso: ${actual}`) } catch { /* noop */ }
        estado.onchange = () => {
          const nuevo = estado?.state as 'granted' | 'denied' | 'prompt'
          try { console.info(`[gps] permiso cambió a: ${nuevo}`) } catch { /* noop */ }
          setPermisoGps(nuevo)
          if (nuevo === 'granted') reintentarGps()
          else if (nuevo === 'denied') {
            setGpsEstado((g) => (g === 'ok' ? g : 'denegado'))
            setGpsDetalle(null)
          }
        }
      } catch {
        if (vivo) setPermisoGps('desconocido')
      }
    })()
    return () => {
      vivo = false
      try { if (estado) estado.onchange = null } catch { /* noop */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Geolocalización en tiempo real: fix inmediato al abrir + seguimiento continuo.
  // El navegador pide permiso la primera vez; sin permiso se muestra Santiago
  // aproximado con aviso (nunca se simula una posición exacta).
  // Códigos de error: 1 = permiso denegado, 2 = sin señal/GPS apagado, 3 = timeout.
  function aplicarFixGps(p: GeolocationPosition, origen: string) {
    try {
      console.info(
        `[gps] fix ${origen}: ${p.coords.longitude.toFixed(5)},${p.coords.latitude.toFixed(5)} ±${Math.round(p.coords.accuracy ?? -1)}m`,
      )
    } catch { /* noop */ }
    setPos([p.coords.longitude, p.coords.latitude])
    setAcc(p.coords.accuracy)
    setGpsDetalle(null)
    setGpsEstado('ok')
  }

  function aplicarErrorGps(err: GeolocationPositionError, origen: string) {
    try {
      console.warn(`[gps] error ${origen} code=${err.code}: ${err.message}`)
    } catch { /* noop */ }
    if (err?.code === 1) {
      // Permiso denegado (incluye denegación recordada: el navegador ya no
      // vuelve a preguntar, hay que reactivarlo en el candado del sitio).
      setGpsEstado((g) => (g === 'ok' ? g : 'denegado'))
      setGpsDetalle(null)
      setAviso('Activa el GPS para verte en el mapa — mostrando Santiago aproximado.')
    } else if (err?.code === 2) {
      setGpsEstado((g) => (g === 'ok' ? g : 'error'))
      setGpsDetalle('Sin señal GPS o ubicación desactivada en el dispositivo.')
    } else {
      setGpsEstado((g) => (g === 'ok' ? g : 'error'))
      setGpsDetalle('El GPS tardó demasiado en responder (timeout).')
    }
  }

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setGpsEstado('sin-soporte')
      return
    }
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      // HTTP no-localhost: el navegador bloquea el GPS sin siquiera preguntar.
      setGpsEstado('sin-soporte')
      setGpsDetalle('Conexión no segura: usa HTTPS o localhost para activar el GPS.')
      return
    }
    // Fix inmediato (el watch puede tardar en el primer callback).
    navigator.geolocation.getCurrentPosition(
      (p) => aplicarFixGps(p, 'init'),
      (err) => aplicarErrorGps(err, 'init'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 },
    )
    const id = navigator.geolocation.watchPosition(
      (p) => aplicarFixGps(p, 'watch'),
      (err) => aplicarErrorGps(err, 'watch'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 },
    )
    return () => navigator.geolocation.clearWatch(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Reintento manual (chips GPS): vuelve a pedir permiso.
  // Si el navegador lo bloqueó de forma permanente, devuelve error al tiro
  // y el aviso indica que hay que activarlo en los ajustes del sitio.
  function reintentarGps() {
    if (!('geolocation' in navigator)) {
      setGpsEstado('sin-soporte')
      return
    }
    setGpsEstado('pendiente')
    setGpsDetalle(null)
    navigator.geolocation.getCurrentPosition(
      (p) => aplicarFixGps(p, 'retry'),
      (err) => {
        aplicarErrorGps(err, 'retry')
        if (err?.code === 1) {
          setAviso('Permiso denegado: actívalo en el candado de la barra de direcciones.')
        }
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 },
    )
  }

  // Mapa interactivo: init robusta + reintentos + controles nativos de respaldo.
  // - Nunca se cae a imagen estática por un tile suelto: solo 'error' si el
  //   STYLE no carga (red/CDN/WebGL) o el constructor lanza.
  // - mapIntento permite reintentar (alterna estilo primario/fallback).
  useEffect(() => {
    const container = mapRef.current
    if (!container) return
    let cancelado = false
    let raf = 0
    let timeoutEstilo = 0
    let timeoutAjuste = 0
    let timeoutAjuste2 = 0
    let intervaloSanacion = 0
    let observador: ResizeObserver | null = null
    let ajustarActual: (() => void) | null = null
    let rafAjuste = 0

    const crear = () => {
      if (cancelado || mapObj.current || !container.isConnected) return
      setMapEstado('cargando')
      setMapDetalle(null)
      // Sin WebGL no hay mapa posible: mensaje específico en vez de reintentar a ciegas.
      try {
        const canvas = document.createElement('canvas')
        const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
        if (!gl) {
          setMapDetalle('Tu navegador bloqueó WebGL (modo seguro o drivers). Revisa chrome://gpu.')
          setMapEstado('error')
          return
        }
      } catch { /* si el check falla, intentar igual */ }
      try {
        container.innerHTML = ''
        // Siempre CARTO Dark Matter (teñido en 'load'); el fallback solo si falló.
        const esFallback = mapIntento % 2 === 1
        const estilo = esFallback ? MAP_STYLE_FALLBACK : MAP_STYLE_OSCURO
        try {
          console.info(
            `[mapa] crear contenedor=${container.clientWidth}x${container.clientHeight} estilo=${esFallback ? 'fallback' : 'oscuro'}`,
          )
        } catch { /* noop */ }
        const map = new maplibregl.Map({
          container,
          style: estilo,
          center: estadoRef.current.pos,
          zoom: 14,
          attributionControl: false,
        })
        map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
        // MapLibre abre la atribución compacta al cargar y asoma bajo la tarjeta inferior:
        // se deja plegada (botón "i"); tocarla la vuelve a mostrar.
        map.once('idle', () => {
          container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
        })
        // Zoom y "centrar" son botones propios (columna derecha); los controles
        // nativos de MapLibre los duplicaban y quedaban bajo la tarjeta inferior.
        mapObj.current = map
        // Pin de ubicación tipo radar: 3 ondas (animate-ping desfasadas), punto azul
        // brillante con centro blanco y etiqueta "Tú". Clases Tailwind: el escáner las ve aquí.
        const wrap = document.createElement('div')
        wrap.className = 'relative flex h-16 w-16 items-center justify-center'
        // Ondas con borde propio: se leen tanto sobre calles iluminadas como sobre manzanas oscuras.
        for (const retraso of [0, 0.6, 1.2]) {
          const onda = document.createElement('span')
          onda.className = 'absolute h-10 w-10 rounded-full border-2 border-blue-400/80 bg-blue-500/30 motion-safe:animate-ping'
          onda.style.animationDelay = `${retraso}s`
          onda.style.animationDuration = '2.1s'
          wrap.appendChild(onda)
        }
        const halo = document.createElement('span')
        halo.className = 'absolute h-12 w-12 rounded-full bg-blue-500/25 shadow-[0_0_28px_rgba(59,130,246,0.85)]'
        const dot = document.createElement('span')
        dot.className =
          'relative flex h-6 w-6 items-center justify-center rounded-full bg-blue-500 ring-2 ring-white/90 shadow-[0_0_18px_rgba(59,130,246,0.95)]'
        const centro = document.createElement('span')
        centro.className = 'h-2.5 w-2.5 rounded-full bg-white'
        dot.appendChild(centro)
        const label = document.createElement('span')
        label.textContent = 'Tú'
        label.className =
          'absolute left-1/2 top-[calc(100%-4px)] -translate-x-1/2 whitespace-nowrap rounded-full border border-white/70 bg-blue-600 px-2.5 py-0.5 text-[12px] font-bold text-white shadow-[0_2px_10px_rgba(0,0,0,0.6),0_0_12px_rgba(37,99,235,0.7)]'
        wrap.appendChild(halo)
        wrap.appendChild(dot)
        wrap.appendChild(label)
        markerRef.current = new maplibregl.Marker({ element: wrap })
          .setLngLat(estadoRef.current.pos)
          .addTo(map)
        // Exploración libre: el click/drag NUNCA elige destino.
        // La selección se hace solo con el pin central (moveend) + "Confirmar Destino".
        // Se registra moveend siempre; el handler filtra por modo con seleccionandoRef.
        map.on('moveend', () => {
          if (ajustando.current) return
          try {
            const c = map.getCenter()
            if (seleccionandoRef.current) {
              setCentroMapa({ lat: c.lat, lng: c.lng })
              setCentroMovido(true)
            } else if (selReporteRef.current) {
              setCentroRep({ lat: c.lat, lng: c.lng })
            }
          } catch { /* noop */ }
        })
        // Marcar listo al cargar estilo; repintar por si el layout cambió.
        // 'load' dispara también tras cada setStyle (cambio de tema): se
        // bumpéa estiloKey para redibujar las capas propias (ruta, zonas).
        map.on('load', () => {
          if (cancelado) return
          window.clearTimeout(timeoutEstilo)
          if (!esFallback) teñirMapa(map)
          try { map.resize() } catch { /* noop */ }
          setMapDetalle(null)
          setMapEstado('listo')
          setEstiloKey((k) => k + 1)
        })
        // El canvas de MapLibre congela su tamaño al inicializar: si el
        // contenedor cambia después (fuentes, header, dvh móvil), quedaba
        // una franja delgada con tiles + resto blanco. El observador lo
        // mantiene sincronizado de forma permanente.
        const ajustar = () => {
          if (cancelado) return
          cancelAnimationFrame(rafAjuste)
          rafAjuste = requestAnimationFrame(() => {
            try { map.resize() } catch { /* noop */ }
          })
        }
        ajustarActual = ajustar
        try {
          observador = new ResizeObserver(ajustar)
          observador.observe(container)
        } catch { /* ResizeObserver opcional */ }
        window.addEventListener('resize', ajustar)
        // Ajustes diferidos por si el layout se asienta tarde (anti-franja).
        timeoutAjuste = window.setTimeout(ajustar, 500)
        timeoutAjuste2 = window.setTimeout(ajustar, 1500)
        // Auto-sanación: si el canvas quedó con tamaño distinto al contenedor
        // (init durante un layout transitorio como 135x48), corregirlo en
        // cuanto diverjan. Cubre el caso en que el contenedor ya NO vuelve a
        // cambiar de tamaño (ahí el ResizeObserver nunca dispararía).
        try { window.clearInterval(intervaloSanacion) } catch { /* noop */ }
        intervaloSanacion = window.setInterval(() => {
          if (cancelado) return
          const m = mapObj.current
          if (!m) return
          try {
            const cw = container.clientWidth
            const ch = container.clientHeight
            const canvas = container.querySelector('canvas.maplibregl-canvas')
            if (!canvas || cw === 0 || ch === 0) return
            const dw = Math.abs(canvas.clientWidth - cw)
            const dh = Math.abs(canvas.clientHeight - ch)
            if (dw > 2 || dh > 2) {
              try { m.resize() } catch { /* noop */ }
            }
          } catch { /* noop */ }
        }, 1000)
        // NOTA: no usamos map.on('error') para marcar error. Los errores de
        // tiles/fuentes son normales durante la carga y tumbaban el mapa
        // con el filtro anterior (/source/i). Solo el timeout de estilo
        // declara el fallo, con auto-fallback al estilo secundario.
        // Si el estilo no carga, auto-intentar con el otro estilo una vez
        // antes de mostrar error (no pedir click al usuario).
        timeoutEstilo = window.setTimeout(() => {
          if (cancelado || !mapObj.current) return
          try {
            if (map.isStyleLoaded()) return
          } catch { return }
          if (mapIntento < 1) {
            // Primer fallo (Carto): probar OpenFreeMap automáticamente.
            setMapIntento((n) => n + 1)
          } else {
            setMapDetalle(
              'No se pudo descargar el estilo (red, adblock o dominio bloqueado en DevTools → Network request blocking).',
            )
            setMapEstado('error')
          }
        }, 12_000)
      } catch (e) {
        if (!cancelado) {
          setMapDetalle(e instanceof Error ? e.message : 'Falló la creación del mapa.')
          setMapEstado('error')
        }
      }
    }

    // Esperar tamaño ESTABLE y significativo antes de crear el mapa.
    // El bug de la franja (canvas de 966×48): el gate anterior aceptaba
    // cualquier alto > 0, así que si el primer paint medía 48px, el canvas
    // quedaba congelado en franja delgada. Se exige alto mínimo + 3 frames
    // estables, con tope de espera para no bloquear nunca la creación
    // (luego el ResizeObserver + ajustes diferidos corrigen lo que falte).
    const ALTO_MIN = 200
    const ESPERA_MAX_MS = 5000
    const t0 = performance.now()
    let ultimoW = 0
    let ultimoH = 0
    let estables = 0
    const esperarTamano = () => {
      if (cancelado) return
      const w = container.clientWidth
      const h = container.clientHeight
      if (w > 0 && h >= ALTO_MIN && w === ultimoW && h === ultimoH) {
        estables += 1
      } else {
        estables = 0
      }
      ultimoW = w
      ultimoH = h
      if (estables >= 3 || performance.now() - t0 > ESPERA_MAX_MS) {
        crear()
      } else {
        raf = requestAnimationFrame(esperarTamano)
      }
    }
    raf = requestAnimationFrame(esperarTamano)

    return () => {
      cancelado = true
      cancelAnimationFrame(raf)
      cancelAnimationFrame(rafAjuste)
      window.clearTimeout(timeoutEstilo)
      window.clearTimeout(timeoutAjuste)
      window.clearTimeout(timeoutAjuste2)
      window.clearInterval(intervaloSanacion)
      intervaloSanacion = 0
      try { observador?.disconnect() } catch { /* noop */ }
      observador = null
      if (ajustarActual) {
        try { window.removeEventListener('resize', ajustarActual) } catch { /* noop */ }
        ajustarActual = null
      }
      try { markerRef.current?.remove() } catch { /* noop */ }
      markerRef.current = null
      try { previewMarkerRef.current?.remove() } catch { /* noop */ }
      previewMarkerRef.current = null
      try { destMarkerRef.current?.remove() } catch { /* noop */ }
      destMarkerRef.current = null
      try { mapObj.current?.remove() } catch { /* noop */ }
      mapObj.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapIntento])

  function reintentarMapa() {
    try { mapObj.current?.remove() } catch { /* noop */ }
    mapObj.current = null
    markerRef.current = null
    previewMarkerRef.current = null
    destMarkerRef.current = null
    setMapDetalle(null)
    setMapEstado('cargando')
    setMapIntento((n) => n + 1)
  }

  // Desde 768 px los controles van en un panel lateral y la tarjeta del lugar vive dentro de él;
  // en móvil, la tarjeta es una hoja inferior sobre la barra de SOS.
  const panelLateral = useMediaQuery('(min-width: 768px)')
  const superiorRef = useRef<HTMLDivElement | null>(null)
  const dockRef = useRef<HTMLDivElement | null>(null)
  const { volarA, encuadrar, ajustando } = useCamaraVisible({
    mapaRef: mapObj,
    superiorRef,
    dockRef,
    listo: mapEstado === 'listo',
    visible: tab === 'inicio',
    panelLateral,
    pinCentral: seleccionandoDestino || selReporte,
  })

  useEffect(() => {
    markerRef.current?.setLngLat(pos)
    // Mientras miras un lugar o eliges un punto, un fix nuevo del GPS no mueve el mapa.
    const mirandoOtraCosa = !!seleccionMapa || !!preview || seleccionandoDestino || selReporte
    if (mapObj.current && !rutaActiva && gpsEstado === 'ok' && !mirandoOtraCosa) {
      if (!fijadoInicial.current) {
        // Primer fix real: volar desde Santiago (default) a donde estás parado.
        fijadoInicial.current = true
        volarA(pos, { zoom: 16, ms: 1200 })
      } else {
        volarA(pos, { ms: 500, suave: true })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, rutaActiva, gpsEstado])

  // Timer ruta
  useEffect(() => {
    if (!rutaActiva) {
      setElapsed(0)
      return
    }
    const t = setInterval(() => setElapsed(Date.now() - rutaActiva.inicioEpoch), 1000)
    return () => clearInterval(t)
  }, [rutaActiva])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 2600)
    return () => clearTimeout(t)
  }, [aviso])

  useEffect(() => {
    if (!user) return
    let cancelado = false
    void cargarLugares().then((l) => {
      if (!cancelado) setLugares(l)
    })
    return () => {
      cancelado = true
    }
  }, [user])

  // Cargar contactos + historial (tolerante si la migración 006 aún no corre)
  useEffect(() => {
    if (!user) return
    ;(async () => {
      try {
        // Sin límite de cantidad. Prioritarios primero; si la migración de prioritarios aún no
        // corre (falta la columna), se cargan igual sin ella.
        let res = await supabase.from('contactos').select('id,nombre,telefono,relacion,prioritario')
          .eq('usuario_id', user.id).order('prioritario', { ascending: false }).order('nombre')
        if (res.error) {
          res = await supabase.from('contactos').select('id,nombre,telefono,relacion')
            .eq('usuario_id', user.id).order('nombre') as typeof res
        }
        // Sin ubicación: CuidaChile no sabe dónde están tus contactos y no la inventa.
        if (!res.error && res.data) setContactos(res.data as Contacto[])
      } catch { /* noop */ }
      try {
        const { data, error } = await supabase.from('rutas').select('id,origen,destino,inicio,fin,estado')
          .eq('usuario_id', user.id).order('inicio', { ascending: false }).limit(20)
        if (!error && data) setHistorial(data as never)
      } catch { /* noop */ }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  // ── Reportes comunitarios: carga + refresco cada 60 s ──────────────
  // Validados de la comunidad + los propios aún vigentes (pendientes incluidos).
  async function cargarReportes() {
    if (!user) return
    try {
      const ahoraIso = new Date().toISOString()
      const [pub, propios] = await Promise.all([
        supabase.from('reportes_publicos')
          .select('id,lat,lng,categoria,gravedad,descripcion,creado_en')
          .gt('expira_en', ahoraIso)
          .order('creado_en', { ascending: false })
          .limit(100),
        supabase.from('reportes')
          .select('id,lat,lng,categoria,gravedad,descripcion,creado_en,estado')
          .eq('usuario_id', user.id)
          .neq('estado', 'descartado')
          .gt('expira_en', ahoraIso),
      ])
      if (pub.error || propios.error) return
      const mios = (propios.data ?? []).map((r) => ({ ...r, propio: true }) as Reporte)
      const idsMios = new Set(mios.map((r) => r.id))
      const comunidad = (pub.data ?? [])
        .filter((r) => !idsMios.has(r.id))
        .map((r) => ({ ...r, propio: false, estado: 'validado' }) as Reporte)
      setReportes([...mios, ...comunidad])
    } catch { /* sin red: se conservan los ya cargados */ }
  }

  /**
   * Cierra el círculo: si la central revisó reportes propios (aunque haya
   * sido con la app cerrada), muestra el resultado una vez y los marca vistos.
   */
  async function revisarAvisosReportes() {
    if (!user) return
    const { data, error } = await supabase.from('reportes')
      .select('id,estado')
      .eq('usuario_id', user.id)
      .eq('usuario_visto', false)
      .in('estado', ['validado', 'descartado'])
      .order('revisado_en', { ascending: false })
    if (error || !data || data.length === 0) return
    setAvisoReporte(data[0].estado as 'validado' | 'descartado')
    try {
      navigator.vibrate?.(120)
    } catch { /* sin vibración */ }
    await supabase.rpc('marcar_reportes_vistos', { p_ids: data.map((r) => r.id) })
  }

  useEffect(() => {
    if (!avisoReporte) return
    const t = setTimeout(() => setAvisoReporte(null), 8000)
    return () => clearTimeout(t)
  }, [avisoReporte])

  useEffect(() => {
    void revisarAvisosReportes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  useEffect(() => {
    if (!user) return
    cargarReportes()
    const t = window.setInterval(cargarReportes, 60_000)
    return () => window.clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  // Reintento cuando el mapa está listo (cubre carreras carga-mapa vs fetch).
  useEffect(() => {
    if (mapEstado === 'listo') cargarReportes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapEstado])

  // Tiempo real en efecto aparte: si realtime falla, jamás afecta la carga.
  useEffect(() => {
    if (!user) return
    const canal = supabase
      .channel('reportes-mapa')
      // Un operador validó un reporte (o dejó de estar publicado).
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'reportes_publicos' }, (payload) => {
        const nuevo = payload.new as { id: string; lat: number; lng: number }
        const yo = gpsRealRef.current
        const esMio = reportesRef.current.some((r) => r.id === nuevo.id && r.propio)
        if (!esMio && yo && distanciaM({ lng: yo[0], lat: yo[1] }, nuevo) <= RADIO_AVISO_BARRIAL_M) {
          setAviso('Nueva alerta barrial validada cerca de ti.')
        }
        cargarReportes()
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'reportes_publicos' }, () => cargarReportes())
      // La central revisó un reporte propio: feedback al autor.
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'reportes', filter: `usuario_id=eq.${user.id}` },
        () => {
          void revisarAvisosReportes()
          cargarReportes()
        },
      )
    try {
      canal.subscribe()
    } catch { /* realtime opcional */ }
    return () => {
      try {
        supabase.removeChannel(canal)
      } catch { /* noop */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  // ── Reportes visibles: color + opacidad vigentes, rojos al final
  // (se pintan encima en la capa y llevan mayor zIndex en pines) ──────
  interface ReporteVisible extends Reporte {
    color: string
    op: number
  }
  const reportesVisibles = useMemo<ReporteVisible[]>(() => {
    const ahora = Date.now()
    return reportes
      .map((r) => {
        const color = colorReporte(r, ahora)
        if (!color || !Number.isFinite(r.lat) || !Number.isFinite(r.lng)) return null
        return { ...r, color, op: opacidadReporte(r.creado_en, ahora) }
      })
      .filter((r): r is ReporteVisible => r != null)
      .sort((a, b) => RANK_GRAVEDAD[a.gravedad] - RANK_GRAVEDAD[b.gravedad])
  }, [reportes])

  // ── Explora tu entorno: avisos de vecinos y lugares de ayuda, dibujados por el propio mapa ──
  const [lugaresAyuda, setLugaresAyuda] = useState<LugarAyuda[]>([])
  const [verAyuda, setVerAyuda] = useState(true)
  const [verAvisos, setVerAvisos] = useState(true)
  // Navegación directa (sin central) hasta un lugar de ayuda: ver useNavegacionAyuda.
  const [navAyuda, setNavAyuda] = useState<LugarAyuda | null>(null)
  const [showListaEntorno, setShowListaEntorno] = useState(false)

  useEffect(() => {
    if (!user) return
    let cancelado = false
    void cargarLugaresAyuda().then((l) => {
      if (!cancelado) setLugaresAyuda(l)
    })
    return () => {
      cancelado = true
    }
  }, [user])

  // Fotos de los lugares más cercanos, por adelantado: la búsqueda en Mapillary tarda segundos.
  // Solo con GPS real y el mapa ya cargado (para no competir con él), y de nuevo si te mueves ~200 m.
  const adelantarFotos = verAyuda && gpsEstado === 'ok' && mapEstado === 'listo' && lugaresAyuda.length > 0
  const sector = `${Math.round(pos[0] * 500)},${Math.round(pos[1] * 500)}`
  useEffect(() => {
    if (!adelantarFotos) return
    const yo = { lng: pos[0], lat: pos[1] }
    const cercanos = lugaresAyuda
      .map((l) => ({ l, d: distanciaM(yo, l) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 6)
      .map((x) => x.l)
    void prefetchNearbyPoiPhotos(cercanos)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adelantarFotos, sector, lugaresAyuda])

  // Los reportes propios se ven siempre; los de la comunidad, con "Avisos" activo.
  const avisosEnMapa = useMemo(() => reportesVisibles.filter((r) => r.propio || verAvisos), [reportesVisibles, verAvisos])
  const ayudaEnMapa = useMemo(() => (verAyuda ? lugaresAyuda : []), [lugaresAyuda, verAyuda])
  const puntosAvisos = useMemo<PuntoAviso[]>(
    () =>
      avisosEnMapa.map((r) => ({
        id: r.id,
        lng: r.lng,
        lat: r.lat,
        color: r.color,
        op: r.op,
        rango: RANK_GRAVEDAD[r.gravedad],
        icono: r.categoria,
      })),
    [avisosEnMapa],
  )
  const puntosAyuda = useMemo<PuntoAyuda[]>(
    () => ayudaEnMapa.map((l) => ({ id: l.id, lng: l.lng, lat: l.lat, icono: l.tipo, color: COLOR_AYUDA[l.tipo] })),
    [ayudaEnMapa],
  )

  /** Coordenadas de lo seleccionado (para centrar y medir la distancia). */
  function coordsDe(sel: SeleccionMapa): { lng: number; lat: number } | null {
    if (!sel) return null
    const x = sel.tipo === 'aviso' ? reportesVisibles.find((r) => r.id === sel.id) : lugaresAyuda.find((l) => l.id === sel.id)
    return x ? { lng: x.lng, lat: x.lat } : null
  }

  // Al elegir algo (en el mapa o en la lista) el mapa vuela hasta ahí. Se hace en un efecto, con la
  // tarjeta ya en pantalla, para medir lo que tapa de verdad. Cada toque crea un objeto nuevo: tocar
  // otra vez el mismo pin lo vuelve a centrar.
  const elegirEnMapa = setSeleccionMapa
  useEffect(() => {
    const c = coordsDe(seleccionMapa)
    if (c) volarA([c.lng, c.lat], { zoomMinimo: 15.5 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccionMapa])

  useCapasExplora({
    mapaRef: mapObj,
    listo: mapEstado === 'listo',
    estiloKey,
    avisos: puntosAvisos,
    ayuda: puntosAyuda,
    seleccion: seleccionMapa,
    destino: navAyuda?.id ?? null,
    onSeleccion: elegirEnMapa,
  })

  // ── Navegación directa a un lugar de ayuda ────────────────────────
  const nav = useNavegacionAyuda(navAyuda, gpsEstado === 'ok' ? pos : null, puntosReportes)

  function iniciarNavAyuda(l: LugarAyuda) {
    if (gpsEstado !== 'ok') {
      setAviso('Activa tu ubicación para que CuidaChile te guíe. Mientras, puedes abrirlo en tu app de mapas.')
      return
    }
    limpiarPreview()
    setSeleccionMapa(null)
    setNavAyuda(l)
  }

  // Una ruta con la central (o una solicitud) reemplaza a la navegación directa.
  useEffect(() => {
    if (rutaActiva || acomp) setNavAyuda(null)
  }, [rutaActiva, acomp])

  // Al llegar el primer trazado de cada destino, encuadrar la ruta completa en la zona visible.
  const navEncuadrada = useRef<string | null>(null)
  const navLista = nav?.estado === 'en_ruta' && nav.linea.length > 1
  useEffect(() => {
    if (!navAyuda) {
      navEncuadrada.current = null
      return
    }
    if (!navLista || !nav || navEncuadrada.current === navAyuda.id) return
    navEncuadrada.current = navAyuda.id
    encuadrar(nav.linea)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navAyuda, navLista])

  // Línea de la navegación: cian sólida con borde claro (la vista previa es azul punteada).
  const lineaNav = nav?.linea && nav.linea.length > 1 ? nav.linea : null
  useEffect(() => {
    const map = mapObj.current
    if (!map) return
    const datos = {
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates: lineaNav ?? [] },
    }
    const dibujar = () => {
      try {
        const fuente = map.getSource('ruta-nav') as maplibregl.GeoJSONSource | undefined
        if (fuente) {
          fuente.setData(datos)
          return
        }
        if (!lineaNav) return
        map.addSource('ruta-nav', { type: 'geojson', data: datos })
        // Bajo los pines, para no tapar el destino.
        const bajo = map.getLayer('cc-ayuda-cluster') ? 'cc-ayuda-cluster' : undefined
        map.addLayer({
          id: 'ruta-nav-borde',
          type: 'line',
          source: 'ruta-nav',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#0B1A2B', 'line-width': 10, 'line-opacity': 0.85 },
        }, bajo)
        map.addLayer({
          id: 'ruta-nav',
          type: 'line',
          source: 'ruta-nav',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#22D3EE', 'line-width': 5, 'line-blur': 0.5 },
        }, bajo)
      } catch { /* noop */ }
    }
    // estiloKey sube en cada 'load' y vuelve a correr este efecto. No usar isStyleLoaded(): da false
    // mientras algo se anima (el halo) y 'load' ya no se repite, así que la línea no se dibujaba.
    if (estiloKey > 0) dibujar()
  }, [lineaNav, estiloKey])

  // Lo seleccionado, si sigue existiendo (un aviso puede vencer mientras se mira).
  const itemMapa: ItemMapa | null = (() => {
    if (!seleccionMapa) return null
    if (seleccionMapa.tipo === 'aviso') {
      const r = reportesVisibles.find((x) => x.id === seleccionMapa.id)
      return r
        ? { tipo: 'aviso', id: r.id, categoria: r.categoria, descripcion: r.descripcion, creadoEn: r.creado_en, estado: r.estado, propio: r.propio, color: r.color }
        : null
    }
    const l = lugaresAyuda.find((x) => x.id === seleccionMapa.id)
    return l ? { tipo: 'ayuda', id: l.id, lugar: l } : null
  })()
  const coordsItem = coordsDe(seleccionMapa)
  const distanciaItem = coordsItem && gpsEstado === 'ok' ? distanciaM({ lng: pos[0], lat: pos[1] }, coordsItem) : null

  function filasEntorno(): FilaEntorno[] {
    const desde = gpsEstado === 'ok' ? { lng: pos[0], lat: pos[1] } : null
    const filas: FilaEntorno[] = [
      ...avisosEnMapa.map((r) => ({
        clave: `aviso:${r.id}`,
        titulo: ETIQUETA_CATEGORIA[r.categoria],
        subtitulo: r.estado === 'pendiente' ? 'Tu reporte · en revisión' : `Aviso de vecinos · ${edadCorta(r.creado_en)}`,
        color: r.color,
        Icono: CATEGORIAS_REPORTE.find((c) => c.id === r.categoria)?.Icono ?? MapPin,
        distanciaM: desde ? distanciaM(desde, r) : null,
      })),
      ...ayudaEnMapa.map((l) => ({
        clave: `ayuda:${l.id}`,
        titulo: l.nombre,
        subtitulo: ETIQUETA_AYUDA[l.tipo],
        color: '#22D3EE',
        Icono: ICONO_AYUDA[l.tipo],
        distanciaM: desde ? distanciaM(desde, l) : null,
      })),
    ]
    return filas.sort((a, b) => (a.distanciaM ?? Infinity) - (b.distanciaM ?? Infinity)).slice(0, 60)
  }

  // Borrar el propio reporte: confirm → DELETE (RLS: solo el dueño) → filtro local + toast.
  async function eliminarReporte(id: string) {
    if (!window.confirm('¿Estás seguro de que deseas eliminar este reporte?')) return
    try {
      const { error } = await supabase.from('reportes').delete().eq('id', id)
      if (error) throw error
      setReportes((prev) => prev.filter((r) => r.id !== id))
      setSeleccionMapa(null)
      setAviso('Reporte eliminado.')
    } catch {
      setAviso('No se pudo eliminar el reporte. Intenta de nuevo.')
    }
  }

  async function enviarReporte() {
    if (!user) return
    if (formRep.categoria === '') {
      setAviso('Elige qué está pasando para enviar el reporte.')
      return
    }
    // Ubicación exacta: la elegida en el mapa o el GPS actual.
    const rl = reportLoc ?? { lat: pos[1], lng: pos[0] }
    setRepGuardando(true)
    try {
      // El id se genera aquí para subir la evidencia a su carpeta antes del INSERT.
      // gravedad, estado y vencimiento los fija el servidor (completar_reporte).
      const id = crypto.randomUUID()
      const evidenciaUrl = formRep.foto
        ? await subirEvidencia(user.id, id, 'foto.jpg', formRep.foto, formRep.foto.type || 'image/jpeg')
        : null
      let audioUrl: string | null = null
      if (formRep.audio) {
        const { tipo, ext } = tipoAudio(formRep.audio)
        audioUrl = await subirEvidencia(user.id, id, `audio.${ext}`, formRep.audio, tipo)
      }
      const { error } = await supabase.from('reportes').insert({
        id,
        usuario_id: user.id,
        lat: rl.lat,
        lng: rl.lng,
        categoria: formRep.categoria,
        descripcion: formRep.descripcion.trim() || null,
        es_anonimo: formRep.esAnonimo,
        evidencia_url: evidenciaUrl,
        audio_url: audioUrl,
      })
      if (error) throw error
      setFormRep(FORM_REPORTE_VACIO)
      setReportLoc(null)
      setShowReporte(false)
      setAviso('Reporte enviado. La central lo revisará.')
      // Re-render inmediato + vuelo a la zona: el pin aparece sin recargar
      // y el usuario lo ve aunque estuviera fuera de pantalla.
      cargarReportes()
      volarA([rl.lng, rl.lat], { zoom: 15, ms: 900 })
    } catch (e) {
      setAviso(
        `No se pudo enviar el reporte${e instanceof Error && e.message ? `: ${e.message.slice(0, 120)}` : '. Intenta de nuevo.'}`,
      )
    } finally {
      setRepGuardando(false)
    }
  }

  // Polyline de la ruta: azul #2563EB gruesa con glow sutil
  useEffect(() => {
    const map = mapObj.current
    if (!map) return
    const dibujar = () => {
      try {
        for (const id of ['ruta-halo', 'ruta-linea']) {
          if (map.getLayer(id)) map.removeLayer(id)
        }
        if (map.getSource('ruta-linea')) map.removeSource('ruta-linea')
        if (lineaRuta && lineaRuta.length > 1) {
          map.addSource('ruta-linea', {
            type: 'geojson',
            data: {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: lineaRuta },
            },
          })
          map.addLayer({
            id: 'ruta-halo',
            type: 'line',
            source: 'ruta-linea',
            paint: { 'line-color': '#2563EB', 'line-width': 12, 'line-opacity': 0.18, 'line-blur': 4 },
          })
          map.addLayer({
            id: 'ruta-linea',
            type: 'line',
            source: 'ruta-linea',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#2563EB', 'line-width': 6, 'line-opacity': 1 },
          })
        }
      } catch { /* noop */ }
    }
    // estiloKey sube en cada 'load' y vuelve a correr este efecto. No usar isStyleLoaded(): da false
    // mientras algo se anima (el halo) y 'load' ya no se repite, así que la línea no se dibujaba.
    if (estiloKey > 0) dibujar()
  }, [lineaRuta, estiloKey])

  async function activarSOS() {
    // SIN confirmación — spec §6.3 / §9
    setShowSosModal(true)
    // Ya hay una abierta: solo volver a mostrar su estado.
    if (sos.abierta) {
      setSosError(false)
      return
    }
    // Un reintento automático no vuelve a decir "Enviando alerta".
    const reintento = sosError
    // Se dice algo ya, dentro del toque: iOS solo deja hablar si la voz arranca con un gesto.
    if (vozSOSRef.current && !reintento) hablar('Enviando alerta.')
    const error = await sos.activar()
    setSosError(!!error)
    if (!vozSOSRef.current || (error && reintento)) return
    if (error) hablar('No pudimos enviar tu alerta. Vuelve a intentarlo.')
    else if (gpsRealRef.current) hablar('Alerta enviada. La central ya ve dónde estás.')
    else hablar('Alerta enviada a la central. Todavía no tenemos tu ubicación.')
  }

  // SOS que no llegó (sin señal): se reintenta solo cada 5 s y apenas vuelve la conexión.
  const activarSOSRef = useRef(activarSOS)
  useEffect(() => {
    activarSOSRef.current = activarSOS
  })
  useEffect(() => {
    if (!sosError || !showSosModal) return
    const reintentar = () => void activarSOSRef.current()
    const t = window.setInterval(reintentar, 5000)
    window.addEventListener('online', reintentar)
    return () => {
      window.clearInterval(t)
      window.removeEventListener('online', reintentar)
    }
  }, [sosError, showSosModal])

  /** Devuelve el error para mostrarlo en el modal del PIN (la alerta sigue activa). */
  async function cancelarSOS(pin: string): Promise<string | null> {
    setCancelandoSos(true)
    const error = await sos.cancelar(pin)
    setCancelandoSos(false)
    if (error) return error
    setShowSosModal(false)
    setShowChatSOS(false)
    sirena.detener()
    linterna.apagar()
    callar()
    setTab('inicio')
    setAviso('Alerta SOS cancelada.')
    return null
  }

  // El header ("Alerta activa") sigue al SOS real, no a un flag local.
  useEffect(() => {
    setAlerta(sos.abierta)
  }, [sos.abierta, setAlerta])

  // Al retomar un SOS abierto (recarga) se vuelve a mostrar su estado.
  const sosMostradoRef = useRef<string | null>(null)
  useEffect(() => {
    if (!sos.alerta || !sos.abierta || sosMostradoRef.current === sos.alerta.id) return
    sosMostradoRef.current = sos.alerta.id
    setShowSosModal(true)
    // Ya había un SOS abierto: la cuenta regresiva sobra.
    setCuentaSOS(null)
  }, [sos.alerta, sos.abierta])

  // Un operador tomó la alerta: decirlo una vez por alerta.
  const atencionDichaRef = useRef<string | null>(null)
  const idSos = sos.alerta?.id
  const operadorSos = sos.alerta?.operador_nombre
  useEffect(() => {
    if (sos.alerta?.estado !== 'en_atencion' || !idSos || atencionDichaRef.current === idSos) return
    atencionDichaRef.current = idSos
    if (!vozSOSRef.current) return
    hablar(operadorSos ? `${operadorSos}, de la central, está atendiendo tu alerta.` : 'Un operador está atendiendo tu alerta.')
  }, [sos.alerta?.estado, idSos, operadorSos])

  // La central cerró la alerta: avisar y volver al estado normal.
  const estadoSos = sos.alerta?.estado
  const limpiarSos = sos.limpiar
  const detenerSirena = sirena.detener
  const apagarLinterna = linterna.apagar
  useEffect(() => {
    if (estadoSos !== 'resuelta' && estadoSos !== 'descartada' && estadoSos !== 'cancelada') return
    setShowSosModal(false)
    setShowChatSOS(false)
    detenerSirena()
    apagarLinterna()
    setAviso(estadoSos === 'resuelta' ? 'La central cerró tu alerta SOS.' : 'Tu alerta SOS fue cerrada.')
    limpiarSos()
  }, [estadoSos, limpiarSos, detenerSirena, apagarLinterna])

  // Llamada entrante (un operador aceptó): se muestra el modal con "Contestar".
  // El micrófono recién se pide al contestar, nunca antes.
  const llamadaAvisadaRef = useRef<string | null>(null)
  useEffect(() => {
    if (!sesionLlamada || sesionLlamada.status !== 'connecting' || voz.fase !== 'inactiva') return
    if (llamadaAvisadaRef.current === sesionLlamada.id) return
    llamadaAvisadaRef.current = sesionLlamada.id
    setShowSosModal(true)
    try {
      if (!leerModoDiscreto()) navigator.vibrate?.([300, 150, 300, 150, 300])
    } catch {
      /* sin vibración */
    }
  }, [sesionLlamada, voz.fase])

  useAgitar(agitarSOS && !showSosModal && !cuentaSOS && !sos.abierta, () => setCuentaSOS('agitar'))

  // SOS sin operador a los 45 s: se dice con honestidad, se vuelve a mostrar la pantalla SOS
  // (con el 133 y los contactos al frente) aunque la persona la haya ocultado.
  const sinRespuesta = useSinRespuesta(
    sos.abierta ? sos.alerta?.id ?? null : null,
    sos.alerta?.estado === 'activa',
    sos.alerta?.creada_en ?? null,
    () => {
      setShowSosModal(true)
      if (!discreto) {
        try {
          navigator.vibrate?.([400, 200, 400])
        } catch {
          /* sin vibración */
        }
      }
      if (vozSOSRef.current) hablar('Ningún operador ha tomado tu alerta todavía. Llama al 133 y avisa a tus contactos.')
    },
  )

  // Contactos que acompañan desde el link de seguimiento, en el SOS o la ruta abierta.
  const acompanantes = useAcompanantes(
    sos.abierta && sos.alerta
      ? { alertaId: sos.alerta.id }
      : acomp && (acomp.estado === 'PENDIENTE' || acomp.estado === 'EN_CURSO')
        ? { acompanamientoId: acomp.id }
        : null,
    (nombre) => {
      setAviso(`${nombre}: "Aquí estoy"`)
      if (discreto) return
      try {
        navigator.vibrate?.(120)
      } catch {
        /* sin vibración */
      }
    },
  )
  const nombresAcompanando = acompanantes.filter((a) => a.activo).map((a) => a.nombre)

  const estadoPantallaSos: EstadoPantallaSOS = sosError
    ? 'error'
    : sos.enviando || !sos.alerta
      ? 'enviando'
      : sos.alerta.estado === 'en_atencion'
        ? 'en_atencion'
        : 'activa'

  // "¿Todo bien?": durante una ruta con operador, si la persona queda quieta o se demora mucho.
  const control = useControlBienestar({
    activo: acomp?.estado === 'EN_CURSO' && !!rutaActiva && !sos.abierta,
    obtenerPos: () => gpsRealRef.current,
    inicioEpoch: rutaActiva?.inicioEpoch ?? null,
    duracionS: infoRuta?.duracionS ?? null,
    onSinRespuesta: () => {
      if (vozSOSRef.current) hablar('No respondiste. Enviamos una alerta a la central.')
      void activarSOSRef.current()
    },
  })
  useEffect(() => {
    if (!control.motivo || leerModoDiscreto()) return
    try {
      navigator.vibrate?.([200, 100, 200])
    } catch {
      /* sin vibración */
    }
  }, [control.motivo])

  // ── Pin central: entrar / salir / confirmar ──────────────────────────
  // El mapa es 100% explorable (click, drag, zoom no eligen nada).
  // Solo al confirmar se geocodifica y se traza la ruta.
  function iniciarSeleccionEnMapa() {
    if (rutaActiva || !mapObj.current) return
    limpiarPreview()
    setSelReporte(false)
    setCentroRep(null)
    try {
      const c = mapObj.current.getCenter()
      setCentroMapa({ lat: c.lat, lng: c.lng })
    } catch {
      setCentroMapa({ lat: pos[1], lng: pos[0] })
    }
    setCentroMovido(false)
    setSeleccionandoDestino(true)
  }

  function cancelarSeleccion() {
    setSeleccionandoDestino(false)
    setCentroMapa(null)
    setCentroMovido(false)
  }

  async function confirmarCentro() {
    const c = centroMapa ?? (() => {
      try {
        const m = mapObj.current?.getCenter()
        return m ? { lat: m.lat, lng: m.lng } : null
      } catch { return null }
    })()
    if (!c || previewCargando) return
    setSeleccionandoDestino(false)
    setCentroMovido(false)
    previsualizar(c.lat, c.lng, null)
  }

  /** Vista previa de la ruta hasta (lat, lng). Sin etiqueta, la busca a partir de las coordenadas. */
  function previsualizar(lat: number, lng: number, etiqueta: string | null) {
    const { pos: p } = estadoRef.current
    setPreview({ lat, lng, etiqueta: etiqueta ?? 'Buscando dirección…' })
    setPreviewInfo(null)
    setPreviewLinea(null)
    setPreviewCargando(true)
    ;(async () => {
      try {
        const [dir, ruta] = await Promise.all([
          etiqueta ?? direccionDesdeCoords(lat, lng).catch(() => null),
          obtenerRutaCalles([p[0], p[1]], [lng, lat], undefined, puntosReportes()),
        ])
        setPreview({
          lat,
          lng,
          etiqueta: dir ?? `Punto del mapa · ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        })
        if (ruta) {
          setPreviewInfo({ distanciaM: ruta.distanciaM, duracionS: ruta.duracionS, reportesEvitados: ruta.reportesEvitados })
          setPreviewLinea(ruta.coords)
        } else {
          setPreviewLinea([[p[0], p[1]], [lng, lat]])
        }
      } finally {
        setPreviewCargando(false)
      }
    })()
  }

  // ── Ubicación del reporte: pin central + volver al modal ──────────
  // El modal se minimiza, el mapa entra en modo selección y al confirmar
  // las coords vuelven al formulario (el borrador se conserva).
  function abrirSelectorReporte() {
    if (!mapObj.current) return
    cancelarSeleccion()
    setShowReporte(false)
    try {
      const c = mapObj.current.getCenter()
      setCentroRep({ lat: c.lat, lng: c.lng })
    } catch {
      setCentroRep({ lat: pos[1], lng: pos[0] })
    }
    setSelReporte(true)
  }

  function confirmarUbicacionReporte() {
    let c = centroRep
    if (!c) {
      try {
        const m = mapObj.current?.getCenter()
        c = m ? { lat: m.lat, lng: m.lng } : null
      } catch {
        c = null
      }
    }
    if (!c) return
    setReportLoc(c)
    setSelReporte(false)
    setCentroRep(null)
    setShowReporte(true)
  }

  function cancelarSelectorReporte() {
    setSelReporte(false)
    setCentroRep(null)
    setShowReporte(true)
  }

  function limpiarPreview() {    setPreview(null)
    setPreviewInfo(null)
    setPreviewLinea(null)
    setPreviewCargando(false)
  }

  // Salir de los modos de selección si cambia de tab o inicia ruta
  useEffect(() => {
    if (tab !== 'inicio' || rutaActiva) {
      setSeleccionandoDestino(false)
      setCentroMapa(null)
      setCentroMovido(false)
      setSelReporte(false)
      setCentroRep(null)
    }
  }, [tab, rutaActiva])

  // Pin rojo del destino en previa + línea punteada (se confirma o se limpia)
  useEffect(() => {
    previewMarkerRef.current?.remove()
    previewMarkerRef.current = null
    const map = mapObj.current
    if (!map || !preview) return
    try {
      const el = document.createElement('div')
      el.title = preview.etiqueta
      el.style.cssText =
        'width:22px;height:22px;border-radius:9999px 9999px 9999px 0;background:#DC2626;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);transform:rotate(-45deg);'
      previewMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([preview.lng, preview.lat])
        .addTo(map)
    } catch { /* noop */ }
    return () => {
      previewMarkerRef.current?.remove()
      previewMarkerRef.current = null
    }
  }, [preview])

  useEffect(() => {
    const map = mapObj.current
    if (!map) return
    const dibujar = () => {
      try {
        if (map.getLayer('ruta-preview')) map.removeLayer('ruta-preview')
        if (map.getLayer('ruta-preview-casing')) map.removeLayer('ruta-preview-casing')
        if (map.getSource('ruta-preview')) map.removeSource('ruta-preview')
        if (previewLinea && previewLinea.length > 1) {
          map.addSource('ruta-preview', {
            type: 'geojson',
            data: {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: previewLinea },
            },
          })
          map.addLayer({
            id: 'ruta-preview-casing',
            type: 'line',
            source: 'ruta-preview',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#FFFFFF', 'line-width': 8, 'line-opacity': 0.9 },
          })
          map.addLayer({
            id: 'ruta-preview',
            type: 'line',
            source: 'ruta-preview',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#2563EB',
              'line-width': 4,
              'line-opacity': 0.9,
              'line-dasharray': [2, 2],
            },
          })
        }
      } catch { /* noop */ }
    }
    // estiloKey sube en cada 'load' y vuelve a correr este efecto. No usar isStyleLoaded(): da false
    // mientras algo se anima (el halo) y 'load' ya no se repite, así que la línea no se dibujaba.
    if (estiloKey > 0) dibujar()
  }, [previewLinea, estiloKey])

  async function activarRuta(
    destinoTxt: string,
    destCoords: { lat: number; lng: number } | null,
    origenTxtOverride?: string,
    origenCoordsOverride?: { lat: number; lng: number } | null,
  ) {
    if (!user) return
    if (acomp) {
      setAviso('Ya tienes una ruta segura en curso.')
      return
    }
    setSolicitandoRuta(true)
    try {
      await solicitarRutaSegura(destinoTxt, destCoords, origenTxtOverride, origenCoordsOverride)
    } finally {
      setSolicitandoRuta(false)
    }
  }

  async function solicitarRutaSegura(
    destinoTxt: string,
    destCoords: { lat: number; lng: number } | null,
    origenTxtOverride?: string,
    origenCoordsOverride?: { lat: number; lng: number } | null,
  ) {
    if (!user) return
    const inicioIso = new Date().toISOString()
    // Origen: manual exacto si el usuario lo escribió/eligió, si no GPS actual.
    const oLng = origenCoordsOverride?.lng ?? pos[0]
    const oLat = origenCoordsOverride?.lat ?? pos[1]
    let origenTxt = origenTxtOverride?.trim() || dirActual
    if (!origenTxt) {
      try {
        origenTxt = (await direccionDesdeCoords(oLat, oLng)) ?? 'Ubicación actual'
      } catch {
        origenTxt = 'Ubicación actual'
      }
      setDirActual(origenTxt)
    }
    let id = uid()
    let rutaGuardada = false
    try {
      const { data, error } = await supabase.from('rutas').insert({
        usuario_id: user.id,
        origen: origenTxt,
        origen_lat: oLat,
        origen_lng: oLng,
        destino: destinoTxt,
        destino_lat: destCoords?.lat ?? null,
        destino_lng: destCoords?.lng ?? null,
        inicio: inicioIso,
        estado: 'activa',
      }).select('id').maybeSingle()
      if (!error && data?.id) {
        id = data.id
        rutaGuardada = true
      }
    } catch { /* tolerante */ }

    // La ruta queda en espera ("Buscando operador…") hasta que un operador
    // acepta el acompañamiento; recién ahí se activa en el mapa.
    rutaPendienteRef.current = {
      id,
      origen: origenTxt,
      destino: destinoTxt,
      origenLng: oLng,
      origenLat: oLat,
      destinoLat: destCoords?.lat ?? null,
      destinoLng: destCoords?.lng ?? null,
    }
    const gps = gpsRealRef.current
    const error = await solicitarAcomp({
      origen: origenTxt,
      destino: destinoTxt,
      rutaId: rutaGuardada ? id : null,
      lat: gps ? gps[1] : null,
      lng: gps ? gps[0] : null,
      origenLat: oLat,
      origenLng: oLng,
      destinoLat: destCoords?.lat ?? null,
      destinoLng: destCoords?.lng ?? null,
    })
    if (error) {
      rutaPendienteRef.current = null
      if (rutaGuardada) {
        void supabase.from('rutas').update({ fin: new Date().toISOString(), estado: 'cancelada' }).eq('id', id)
      }
      setAviso(error)
    }
  }

  /** Datos de la ruta de un acompañamiento retomado (p. ej. tras recargar la página). */
  async function rutaDesdeAcompanamiento(a: Acompanamiento): Promise<RutaPendiente> {
    const base: RutaPendiente = {
      id: a.ruta_id ?? a.id,
      origen: a.origen,
      destino: a.destino,
      origenLng: a.lng_actual,
      origenLat: a.lat_actual,
      destinoLat: null,
      destinoLng: null,
    }
    if (!a.ruta_id) return base
    const { data } = await supabase
      .from('rutas')
      .select('origen_lat, origen_lng, destino_lat, destino_lng')
      .eq('id', a.ruta_id)
      .maybeSingle()
    if (!data) return base
    return {
      ...base,
      origenLat: data.origen_lat ?? base.origenLat,
      origenLng: data.origen_lng ?? base.origenLng,
      destinoLat: data.destino_lat,
      destinoLng: data.destino_lng,
    }
  }

  /** Un operador aceptó: la ruta se activa en el mapa y (si es una conexión nueva) el operador saluda. */
  function conectarRuta(r: RutaPendiente, saludar: boolean) {
    iniciarRuta({
      id: r.id,
      origen: r.origen,
      destino: r.destino,
      inicioEpoch: Date.now(),
      destinoLat: r.destinoLat ?? undefined,
      destinoLng: r.destinoLng ?? undefined,
    })
    // Ruta real por calles (no bloquea la activación)
    if (r.destinoLat != null && r.destinoLng != null && r.origenLat != null && r.origenLng != null) {
      const o: [number, number] = [r.origenLng, r.origenLat]
      const d: [number, number] = [r.destinoLng, r.destinoLat]
      obtenerRutaCalles(o, d, undefined, puntosReportes()).then((ruta) => {
        if (ruta) {
          setLineaRuta(ruta.coords)
          setInfoRuta({ distanciaM: ruta.distanciaM, duracionS: ruta.duracionS })
        } else {
          setLineaRuta([o, d])
          setInfoRuta(null)
        }
      })
    } else {
      setLineaRuta(null)
      setInfoRuta(null)
    }
    if (saludar) setAviso('Operador conectado. Tu ruta está siendo monitoreada.')
  }

  // Reacciona a los cambios del acompañamiento que llegan por Realtime.
  useEffect(() => {
    if (!acomp) return
    if (acomp.estado === 'PENDIENTE') {
      pendienteVistoRef.current = acomp.id
      return
    }
    if (acomp.estado === 'EN_CURSO') {
      if (useSeguridad.getState().rutaActiva) return
      const saludar = pendienteVistoRef.current === acomp.id
      const pendiente = rutaPendienteRef.current
      rutaPendienteRef.current = null
      if (pendiente) conectarRuta(pendiente, saludar)
      else void rutaDesdeAcompanamiento(acomp).then((r) => conectarRuta(r, saludar))
      return
    }
    // FINALIZADO por el operador (el usuario limpia el suyo antes de enviarlo),
    // DESCARTADA por la central, o CANCELADO.
    limpiarAcomp()
    rutaPendienteRef.current = null
    const enRuta = !!useSeguridad.getState().rutaActiva
    if (acomp.estado === 'FINALIZADO' && acomp.operador_id) setCalificar(acomp.id)
    if (acomp.estado === 'FINALIZADO' && enRuta) {
      void cerrarRuta('Tu operador finalizó el acompañamiento. ¡Llegaste bien!')
    } else if (acomp.estado === 'DESCARTADA') {
      if (enRuta) {
        void cerrarRuta('La central cerró tu acompañamiento.')
      } else {
        if (acomp.ruta_id) {
          void supabase.from('rutas').update({ fin: new Date().toISOString(), estado: 'cancelada' }).eq('id', acomp.ruta_id)
        }
        setAviso('La central no pudo tomar tu solicitud. Intenta de nuevo o usa el SOS si es urgente.')
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acomp?.id, acomp?.estado])

  async function cancelarSolicitud() {
    if (!acomp || acomp.estado !== 'PENDIENTE') return
    const rutaId = acomp.ruta_id
    setCancelandoAcomp(true)
    const cancelada = await cancelarAcomp()
    setCancelandoAcomp(false)
    // false: un operador la aceptó justo antes; el efecto de arriba la conecta.
    if (!cancelada) return
    rutaPendienteRef.current = null
    if (rutaId) {
      void supabase.from('rutas').update({ fin: new Date().toISOString(), estado: 'cancelada' }).eq('id', rutaId)
    }
    setAviso('Solicitud cancelada.')
  }

  async function confirmarRuta() {
    if (!destino.trim() || !user) return
    const origenTxt = origen.trim() || dirActual || 'Ubicación actual'
    const origenCoords = origenSel ? { lat: origenSel.lat, lng: origenSel.lng } : null
    const destinoTxt = destino.trim()
    const destCoords = destSel ? { lat: destSel.lat, lng: destSel.lng } : null
    // Se cierra primero: el usuario ve el botón pasar a "Buscando operador…".
    setShowRuta(false)
    setDestino('')
    setDestSel(null)
    setSugs([])
    await activarRuta(destinoTxt, destCoords, origenTxt, origenCoords)
  }

  async function confirmarPreview() {
    if (!preview || previewCargando || !user) return
    await activarRuta(preview.etiqueta, { lat: preview.lat, lng: preview.lng })
    limpiarPreview()
  }

  async function terminarRuta() {
    if (!rutaActiva || !user) return
    if (acomp?.estado === 'EN_CURSO' && acomp.operador_id) setCalificar(acomp.id)
    setLlegada(acompanantes.map((a) => a.nombre))
    void finalizarAcomp()
    await cerrarRuta('Llegaste. Ruta terminada.')
  }

  /** Cierre local de la ruta (la termine el usuario o su operador). */
  async function cerrarRuta(avisoTxt: string) {
    if (!rutaActiva || !user) return
    try {
      await supabase.from('rutas').update({ fin: new Date().toISOString(), estado: 'completada' }).eq('id', rutaActiva.id)
    } catch { /* tolerante */ }
    setHistorial([
      {
        id: rutaActiva.id,
        origen: rutaActiva.origen,
        destino: rutaActiva.destino,
        inicio: new Date(rutaActiva.inicioEpoch).toISOString(),
        fin: new Date().toISOString(),
        estado: 'completada',
      },
      ...historial,
    ])
    finalizarRuta()
    setLineaRuta(null)
    setInfoRuta(null)
    setShowChat(false)
    setAviso(avisoTxt)
  }

  function abrirNuevoContacto() {
    setEditandoContacto(null)
    setFormC({ nombre: '', telefono: '', relacion: 'familia' })
    setShowContacto(true)
  }

  function abrirEditarContacto(c: Contacto) {
    setEditandoContacto(c.id)
    setFormC({ nombre: c.nombre, telefono: c.telefono, relacion: c.relacion })
    setShowContacto(true)
  }

  function cerrarModalContacto() {
    setShowContacto(false)
    setEditandoContacto(null)
  }

  /** Guarda un cambio de la fila propia. false si la base no lo aplicó (sin red o sin permiso). */
  async function actualizarContacto(id: string, cambios: Partial<Contacto>): Promise<boolean> {
    try {
      const { data, error } = await supabase.from('contactos').update(cambios).eq('id', id).select('id')
      return !error && !!data && data.length > 0
    } catch {
      return false
    }
  }

  async function guardarContacto() {
    if (!formC.nombre.trim() || !formC.telefono.trim()) {
      setAviso('Completa nombre y teléfono.')
      return
    }
    if (!editandoContacto) {
      await agregarContacto()
      return
    }
    const cambios = { nombre: formC.nombre.trim(), telefono: formC.telefono.trim(), relacion: formC.relacion }
    if (!(await actualizarContacto(editandoContacto, cambios))) {
      setAviso('No pudimos guardar el cambio. Revisa tu conexión e intenta de nuevo.')
      return
    }
    setContactos(contactos.map((c) => (c.id === editandoContacto ? { ...c, ...cambios } : c)))
    cerrarModalContacto()
  }

  async function alternarPrioritario(id: string) {
    const actual = contactos.find((c) => c.id === id)
    if (!actual) return
    const prioritario = !actual.prioritario
    // Optimista: la estrella responde al toque; si la base no lo guarda, se revierte.
    setContactos(contactos.map((c) => (c.id === id ? { ...c, prioritario } : c)))
    if (!(await actualizarContacto(id, { prioritario }))) {
      // Lista actual del store, no la del cierre: así no se pisan cambios hechos mientras tanto.
      const ahora = useSeguridad.getState().contactos
      setContactos(ahora.map((c) => (c.id === id ? { ...c, prioritario: actual.prioritario } : c)))
      setAviso('No pudimos cambiar la prioridad. Revisa tu conexión e intenta de nuevo.')
    }
  }

  async function agregarContacto() {
    if (!user) return
    // Sin límite de contactos: el círculo es ilimitado.
    if (!formC.nombre.trim() || !formC.telefono.trim()) {
      setAviso('Completa nombre y teléfono.')
      return
    }
    let id = uid()
    try {
      const { data, error } = await supabase.from('contactos').insert({
        usuario_id: user.id,
        nombre: formC.nombre.trim(),
        telefono: formC.telefono.trim(),
        relacion: formC.relacion,
      }).select('id').maybeSingle()
      if (!error && data?.id) id = data.id
    } catch { /* tolerante */ }
    setContactos([...contactos, { id, nombre: formC.nombre.trim(), telefono: formC.telefono.trim(), relacion: formC.relacion, prioritario: false }])
    setFormC({ nombre: '', telefono: '', relacion: 'familia' })
    cerrarModalContacto()
  }

  async function eliminarContacto(id: string) {
    try {
      await supabase.from('contactos').delete().eq('id', id)
    } catch { /* tolerante */ }
    setContactos(contactos.filter((c) => c.id !== id))
  }

  function compartirUbicacion(c: Contacto) {
    const texto = `Hola ${c.nombre}, estoy en https://maps.google.com/?q=${pos[1]},${pos[0]} — CuidaChile`
    if (navigator.share) {
      navigator.share({ title: 'Mi ubicación — CuidaChile', text: texto }).catch(() => {})
    } else {
      navigator.clipboard?.writeText(texto).catch(() => {})
      setAviso('Ubicación copiada al portapapeles.')
    }
  }

  // ── Ubicación exacta: autocompletado de destino ────────────────────────
  function abrirRuta() {
    setSugs([])
    setDestSel(null)
    // Precargar origen con el GPS actual, pero dejarlo editable
    setOrigen(dirActual ?? '')
    setOrigenSel(null)
    setSugsOrigen([])
    setBuscandoOrigen(false)
    setShowRuta(true)
    ;(async () => {
      try {
        const d = await direccionDesdeCoords(pos[1], pos[0])
        if (d) {
          setDirActual(d)
          // Solo autocompletar el campo si el usuario aún no escribió nada
          setOrigen((actual) => (actual.trim() ? actual : d))
        }
      } catch { /* sin red: se mantiene "Ubicación actual" */ }
    })()
  }

  function onDestinoChange(v: string) {
    setDestino(v)
    setDestSel(null)
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    abortRef.current?.abort()
    if (v.trim().length < 3) {
      setSugs([])
      setBuscando(false)
      return
    }
    setBuscando(true)
    debounceRef.current = window.setTimeout(async () => {
      const ctl = new AbortController()
      abortRef.current = ctl
      try {
        setSugs(await buscarDirecciones(v, ctl.signal))
      } catch {
        if (!ctl.signal.aborted) setSugs([])
      } finally {
        if (!ctl.signal.aborted) setBuscando(false)
      }
    }, 400)
  }

  function elegirSug(s: ResultadoGeo) {
    setDestino(s.etiqueta)
    setDestSel(s)
    setSugs([])
    setBuscando(false)
  }

  // ── Origen editable: escribir la ubicación exacta ────────────────────
  function onOrigenChange(v: string) {
    setOrigen(v)
    setOrigenSel(null)
    if (debounceOrigenRef.current) window.clearTimeout(debounceOrigenRef.current)
    abortOrigenRef.current?.abort()
    if (v.trim().length < 3) {
      setSugsOrigen([])
      setBuscandoOrigen(false)
      return
    }
    setBuscandoOrigen(true)
    debounceOrigenRef.current = window.setTimeout(async () => {
      const ctl = new AbortController()
      abortOrigenRef.current = ctl
      try {
        setSugsOrigen(await buscarDirecciones(v, ctl.signal))
      } catch {
        if (!ctl.signal.aborted) setSugsOrigen([])
      } finally {
        if (!ctl.signal.aborted) setBuscandoOrigen(false)
      }
    }, 400)
  }

  function elegirOrigen(s: ResultadoGeo) {
    setOrigen(s.etiqueta)
    setOrigenSel(s)
    setSugsOrigen([])
    setBuscandoOrigen(false)
  }

  async function usarGpsComoOrigen() {
    abortOrigenRef.current?.abort()
    setSugsOrigen([])
    setBuscandoOrigen(false)
    setOrigenSel(null)
    try {
      const d = await direccionDesdeCoords(pos[1], pos[0])
      const etiqueta = d ?? 'Ubicación actual'
      setDirActual(etiqueta)
      setOrigen(etiqueta)
    } catch {
      setOrigen(dirActual ?? 'Ubicación actual')
    }
  }

  // Marcador del destino exacto + encuadre origen→destino
  const destKey = `${rutaActiva?.id ?? ''}:${rutaActiva?.destinoLat ?? ''},${rutaActiva?.destinoLng ?? ''}`
  useEffect(() => {
    destMarkerRef.current?.remove()
    destMarkerRef.current = null
    const map = mapObj.current
    if (!map || rutaActiva?.destinoLat == null || rutaActiva?.destinoLng == null) return
    try {
      const el = document.createElement('div')
      el.title = rutaActiva.destino
      el.style.cssText =
        'width:18px;height:18px;border-radius:9999px 9999px 9999px 0;background:#DC2626;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);transform:rotate(-45deg);'
      destMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([rutaActiva.destinoLng, rutaActiva.destinoLat])
        .addTo(map)
      encuadrar([pos, [rutaActiva.destinoLng, rutaActiva.destinoLat]], { ms: 600 })
    } catch { /* noop */ }
    return () => {
      destMarkerRef.current?.remove()
      destMarkerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destKey, estiloKey])

  const mapaListo = mapEstado === 'listo' && !!mapObj.current

  function centrarme() {
    if (!mapObj.current) {
      setAviso('Mapa aún cargando — prueba Buscar destino manual.')
      return
    }
    volarA(pos, { zoom: 15, ms: 600, suave: true })
  }

  function zoomIn() {
    if (!mapObj.current) return
    try { mapObj.current.zoomIn({ duration: 200 }) } catch { /* noop */ }
  }

  function zoomOut() {
    if (!mapObj.current) return
    try { mapObj.current.zoomOut({ duration: 200 }) } catch { /* noop */ }
  }

  const elapsedTxt = fmtDur(elapsed)
  const enDestino =
    !!rutaActiva &&
    rutaActiva.destinoLat != null &&
    rutaActiva.destinoLng != null &&
    gpsEstado === 'ok' &&
    metrosEntre(pos, [rutaActiva.destinoLng, rutaActiva.destinoLat]) < RADIO_LLEGADA_M
  const distanciaKm = infoRuta ? (infoRuta.distanciaM / 1000).toFixed(1) : null
  const etaHora =
    rutaActiva && infoRuta
      ? new Date(rutaActiva.inicioEpoch + infoRuta.duracionS * 1000).toLocaleTimeString('es-CL', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : null

  const distanciaNav = !nav
    ? ''
    : nav.estado === 'calculando'
      ? 'Calculando ruta…'
      : `${nav.restanteM < 1000 ? `${Math.round(nav.restanteM / 10) * 10} m` : `${(nav.restanteM / 1000).toFixed(1).replace('.', ',')} km`} · ~${nav.minutosPie} min a pie${nav.lineaRecta ? ' · en línea recta' : ''}`

  // Móvil: con una tarjeta abierta o navegando, el panel SOS se reduce a una barra delgada para
  // dejar ver el mapa. El botón SOS sigue siempre a mano.
  const hojaMovil = !panelLateral && !!itemMapa
  const sosCompacto = hojaMovil || (!panelLateral && !!navAyuda)
  const estadoCompacto = sos.abierta
    ? 'SOS activo'
    : acomp?.estado === 'PENDIENTE'
      ? 'Buscando operador…'
      : rutaActiva
        ? noLeidos > 0
          ? `${noLeidos} ${noLeidos === 1 ? 'mensaje' : 'mensajes'} del operador`
          : 'Viaje monitoreado'
        : navAyuda && hojaMovil
          ? nav?.estado === 'llegaste'
            ? 'Llegaste a tu destino'
            : distanciaNav
          : 'SOS listo'

  const tarjetaLugar = itemMapa && (
    <TarjetaMapa
      key={`${itemMapa.tipo}:${itemMapa.id}`}
      item={itemMapa}
      distanciaM={distanciaItem}
      onCerrar={() => setSeleccionMapa(null)}
      onComoLlegar={!rutaActiva && !acomp ? iniciarNavAyuda : null}
      onVerEnMapa={() => coordsItem && volarA([coordsItem.lng, coordsItem.lat], { zoom: 17 })}
      onEliminar={(id) => void eliminarReporte(id)}
    />
  )

  return (
    <CuidaChileMobileLayout
      alertaActiva={alertaActiva}
      header={<DashboardHeader alertaActiva={alertaActiva} />}
      mapa={
        <MapaSeguro
          mapRef={mapRef}
          mapEstado={mapEstado}
          gpsEstado={gpsEstado}
          detalle={mapDetalle}
          onReintentar={reintentarMapa}
          onBuscarManual={abrirRuta}
        />
      }
      mostrarControles={tab === 'inicio'}
      refSuperior={superiorRef}
      superior={
        <>
              <div className="pointer-events-auto sm:w-[400px] md:w-full flex h-12 shrink-0 items-center gap-1 rounded-full border border-blue-400/20 bg-slate-900/80 px-0.5 shadow-[0_8px_28px_rgba(0,0,0,0.45)] backdrop-blur-md md:bg-white/[0.04] md:shadow-none">
                <button
                  onClick={abrirRuta}
                  className="flex-1 min-w-0 h-full flex items-center gap-2.5 rounded-full pl-3.5 pr-2 text-left hover:bg-white/5 transition-colors"
                  aria-label="Buscar destino"
                >
                  <Search size={18} className="text-slate-300 shrink-0" />
                  <span className={`text-[15px] truncate ${rutaActiva ? 'text-white' : 'text-slate-400'}`}>
                    {rutaActiva ? rutaActiva.destino : '¿A dónde vas?'}
                  </span>
                </button>
                <button
                  onClick={iniciarSeleccionEnMapa}
                  disabled={!!rutaActiva || !mapaListo}
                  aria-label="Elegir destino en el mapa"
                  title="Elegir destino en el mapa"
                  className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center bg-blue-500/10 text-blue-300 hover:bg-blue-500/20 transition-colors disabled:opacity-40"
                >
                  <MapPinned size={19} />
                </button>
              </div>

              {/* Accesos rápidos: Casa y Trabajo guardados muestran la ruta al tiro; sin guardar, piden la dirección.
                  Una sola fila deslizable; -mx-3/px-3 deja que se deslicen hasta el borde de la pantalla. */}
              {!rutaActiva && !preview && !seleccionandoDestino && !selReporte && (panelLateral || !itemMapa) && (
                <div className="pointer-events-auto -mx-3 -my-1 flex shrink-0 flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain py-1 pl-3 pr-8 scrollbar-hide [mask-image:linear-gradient(to_right,transparent,#000_12px,#000_calc(100%-32px),transparent)] sm:mx-0 sm:w-[400px] sm:pl-0 sm:[mask-image:linear-gradient(to_right,#000,#000_calc(100%-32px),transparent)] md:w-full md:flex-wrap md:overflow-visible md:pr-0 md:[mask-image:none]">
                  {([
                    { t: 'Casa', tipo: 'casa', Icono: Home },
                    { t: 'Trabajo', tipo: 'trabajo', Icono: Briefcase },
                    { t: 'Otro', tipo: null, Icono: Star },
                  ] as const).map(({ t, tipo, Icono }) => {
                    const lugar = tipo ? lugares.find((l) => l.tipo === tipo) : undefined
                    return (
                    <button
                      key={t}
                      onClick={() => {
                        if (!tipo) abrirRuta()
                        else if (lugar) previsualizar(lugar.lat, lugar.lng, lugar.direccion)
                        else setLugarEditando(tipo)
                      }}
                      aria-label={tipo && !lugar ? `Guardar ${t}` : lugar ? `Ruta a ${t}` : 'Otro destino'}
                      className="relative h-9 min-w-max shrink-0 flex items-center gap-1.5 rounded-full border before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] border-white/10 bg-slate-900/80 px-3.5 text-[13px] font-medium text-slate-100 backdrop-blur-md hover:border-blue-400/40 hover:bg-slate-800/80 transition-colors"
                    >
                      <Icono size={15} className="text-blue-400" aria-hidden />
                      {t}
                      {tipo && !lugar && <Plus size={13} className="text-slate-400" aria-hidden />}
                    </button>
                    )
                  })}
                  {/* Explora tu entorno: qué capas se ven y la vista en lista */}
                  <span className="my-1.5 w-px shrink-0 bg-white/15 md:hidden" aria-hidden />
                  <button
                    onClick={() => setVerAyuda((v) => !v)}
                    aria-pressed={verAyuda}
                    className={`relative h-9 min-w-max shrink-0 flex items-center gap-1.5 rounded-full border before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] px-3.5 text-[13px] font-medium backdrop-blur-md transition-colors ${
                      verAyuda ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100' : 'border-white/10 bg-slate-900/80 text-slate-400'
                    }`}
                  >
                    <ShieldCheck size={15} className={verAyuda ? 'text-cyan-300' : 'text-slate-500'} aria-hidden />
                    Ayuda cercana
                  </button>
                  <button
                    onClick={() => setVerAvisos((v) => !v)}
                    aria-pressed={verAvisos}
                    className={`relative h-9 min-w-max shrink-0 flex items-center gap-1.5 rounded-full border before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] px-3.5 text-[13px] font-medium backdrop-blur-md transition-colors ${
                      verAvisos ? 'border-amber-400/50 bg-amber-500/15 text-amber-100' : 'border-white/10 bg-slate-900/80 text-slate-400'
                    }`}
                  >
                    <MapPin size={15} className={verAvisos ? 'text-amber-300' : 'text-slate-500'} aria-hidden />
                    Avisos de vecinos
                  </button>
                  <button
                    onClick={() => setShowListaEntorno(true)}
                    className="relative h-9 min-w-max shrink-0 flex items-center gap-1.5 rounded-full border before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] border-white/10 bg-slate-900/80 px-3.5 text-[13px] font-medium text-slate-100 backdrop-blur-md hover:border-blue-400/40 transition-colors"
                  >
                    <List size={15} className="text-blue-400" aria-hidden />
                    Ver como lista
                  </button>
                </div>
              )}

              {/* Localizando: el pin del mapa ya lo muestra; solo se anuncia a lectores de pantalla */}
              <p className="sr-only" aria-live="polite">
                {gpsEstado === 'pendiente' ? 'Localizando tu ubicación…' : ''}
              </p>

              {gpsEstado === 'denegado' && (
                <button
                  onClick={reintentarGps}
                  aria-label="Reintentar obtener mi ubicación"
                  className="pointer-events-auto sm:max-w-[400px] md:max-w-none flex items-center gap-2 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-2.5 shadow-sm text-left"
                >
                  <LocateFixed size={16} className="text-[#D97706] shrink-0" />
                  <p className="text-[12px] font-medium text-[#92400E] leading-snug">
                    {permisoGps === 'denied'
                      ? 'Ubicación bloqueada en el navegador — actívala en el candado de la URL y toca para reintentar.'
                      : permisoGps === 'prompt'
                        ? 'Permiso de ubicación pendiente — toca para permitir tu ubicación.'
                        : 'GPS desactivado — ubicación aproximada. Toca para reintentar.'}
                  </p>
                </button>
              )}

              {gpsEstado === 'error' && (
                <button
                  onClick={reintentarGps}
                  aria-label="Reintentar obtener mi ubicación"
                  className="pointer-events-auto sm:max-w-[400px] md:max-w-none flex items-center gap-2 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-2.5 shadow-sm text-left"
                >
                  <LocateFixed size={16} className="text-sos shrink-0" />
                  <p className="text-[12px] font-medium text-sos leading-snug">
                    No pudimos obtener tu ubicación{gpsDetalle ? ` — ${gpsDetalle}` : ''} Toca para reintentar.
                  </p>
                </button>
              )}

              {gpsEstado === 'sin-soporte' && (
                <div className="pointer-events-auto sm:max-w-[400px] md:max-w-none flex items-center gap-2 rounded-2xl bg-slate-900/80 backdrop-blur-md border border-white/10 px-4 py-2.5">
                  <LocateFixed size={16} className="text-slate-400 shrink-0" />
                  <p className="text-[12px] font-medium text-slate-300 leading-snug">
                    {gpsDetalle ?? 'Este dispositivo no tiene GPS — ubicación aproximada.'}
                  </p>
                </div>
              )}

              {/* Card del destino elegido en el mapa */}
              {!rutaActiva && preview && (
                <div className="pointer-events-auto sm:w-[400px] md:w-full rounded-2xl bg-slate-900/90 backdrop-blur-xl px-4 py-3 border border-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.35)]">
                  <div className="flex items-start gap-2.5">
                    <span className="w-9 h-9 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
                      <MapPin size={18} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                        Destino seleccionado
                      </p>
                      <p className="text-[14px] font-semibold text-white leading-snug">
                        {previewCargando ? 'Buscando dirección…' : preview.etiqueta}
                      </p>
                      {previewInfo && (
                        <p className="mt-0.5 text-[12px] text-slate-400 tabular-nums">
                          {(previewInfo.distanciaM / 1000).toFixed(1)} km · ~
                          {Math.max(1, Math.round(previewInfo.duracionS / 60))} min en auto
                        </p>
                      )}
                      {previewInfo && previewInfo.reportesEvitados > 0 && (
                        <p className="mt-0.5 text-[12px] font-medium text-emerald-300">
                          Ruta elegida para evitar {previewInfo.reportesEvitados}{' '}
                          {previewInfo.reportesEvitados === 1 ? 'reporte' : 'reportes'} de la comunidad
                        </p>
                      )}
                    </div>
                    <button
                      onClick={limpiarPreview}
                      aria-label="Cancelar destino"
                      className="w-11 h-11 -mr-2 -mt-1.5 rounded-full hover:bg-white/10 text-slate-400 flex items-center justify-center transition-colors shrink-0"
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <button
                    onClick={confirmarPreview}
                    disabled={previewCargando}
                    className="w-full mt-2.5 h-12 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[14px] font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                  >
                    <Navigation size={16} /> Iniciar ruta aquí
                  </button>
                </div>
              )}

              {panelLateral && tarjetaLugar}
        </>
      }
      pinCentral={
        !rutaActiva && (seleccionandoDestino || selReporte) && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
                {/* halo */}
                <span className="absolute w-16 h-16 rounded-full bg-[#2563EB]/15 animate-ping" />
                <span className="relative flex flex-col items-center -translate-y-4">
                  <span
                    className="w-11 h-11 rounded-full rounded-br-none rotate-45 bg-[#2563EB] border-4 border-white dark:border-slate-700 shadow-[0_10px_28px_rgba(37,99,235,0.5)] flex items-center justify-center"
                  >
                    <MapPin size={20} className="text-white -rotate-45" />
                  </span>
                  <span className="mt-1 w-8 h-2 rounded-full bg-black/20 blur-[2px]" />
                </span>
              </div>
            )
      }
      controles={
        <>
              {/* Fila de controles sobre la tarjeta: Reportar a la izquierda, mapa a la derecha.
                  Ya no comparten columna, así que no se enciman. */}
              <div className={`${hojaMovil ? 'hidden' : 'flex'} shrink-0 items-end justify-between gap-3`}>
                {!rutaActiva && !preview && !seleccionandoDestino && !selReporte ? (
                  <div className="pointer-events-auto">
                    <BotonReportar onClick={() => setShowReporte(true)} cantidad={reportes.length} />
                  </div>
                ) : (
                  <span aria-hidden />
                )}
                {/* Recentrar siempre; el zoom +/− solo desde 768 px (en el teléfono se usa el gesto de pellizco) */}
                <div className="pointer-events-auto flex flex-col items-center gap-2">
                <button
                  onClick={centrarme}
                  disabled={!mapaListo}
                  aria-label="Centrar en mi ubicación"
                  title={mapaListo ? 'Centrar en mi ubicación' : 'Mapa cargando…'}
                  className="w-11 h-11 md:w-12 md:h-12 rounded-full flex items-center justify-center border border-white/10 bg-slate-800/80 text-white backdrop-blur-md shadow-[0_6px_24px_rgba(0,0,0,0.4)] hover:bg-slate-700/80 active:bg-slate-600/80 transition-colors disabled:opacity-40"
                >
                  <Crosshair size={20} />
                </button>
                <div className="hidden md:flex flex-col overflow-hidden rounded-full border border-white/10 bg-slate-800/80 backdrop-blur-md shadow-[0_6px_24px_rgba(0,0,0,0.4)]">
                  <button
                    onClick={zoomIn}
                    disabled={!mapaListo}
                    aria-label="Acercar"
                    title={mapaListo ? 'Acercar' : 'Mapa cargando…'}
                    className="w-12 h-12 flex items-center justify-center text-white hover:bg-white/10 active:bg-white/20 transition-colors disabled:opacity-40"
                  >
                    <Plus size={20} />
                  </button>
                  <span className="mx-2.5 h-px bg-white/10" aria-hidden />
                  <button
                    onClick={zoomOut}
                    disabled={!mapaListo}
                    aria-label="Alejar"
                    title={mapaListo ? 'Alejar' : 'Mapa cargando…'}
                    className="w-12 h-12 flex items-center justify-center text-white hover:bg-white/10 active:bg-white/20 transition-colors disabled:opacity-40"
                  >
                    <Minus size={20} />
                  </button>
                </div>
                </div>
              </div>
        </>
      }
      refDock={dockRef}
      dock={
        <>
              {/* Modo "ubicar reporte": confirmar vuelve al modal con las coords */}
              {!rutaActiva && selReporte ? (
                <div className="pointer-events-auto w-full max-w-[420px] mx-auto shrink-0 rounded-[20px] bg-slate-900/90 backdrop-blur-xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.45)] p-3">
                  <p className="text-center text-[13px] font-medium text-slate-300 leading-snug">
                    Arrastra el mapa para ubicar el reporte bajo el pin
                  </p>
                  {centroRep && (
                    <p className="mt-0.5 text-center text-[11px] text-slate-500 tabular-nums">
                      {centroRep.lat.toFixed(5)}, {centroRep.lng.toFixed(5)}
                    </p>
                  )}
                  <div className="mt-2.5 flex gap-2">
                    <button
                      onClick={cancelarSelectorReporte}
                      className="flex-1 h-12 rounded-xl border border-white/15 text-[14px] font-semibold text-slate-200 hover:bg-white/10 transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={confirmarUbicacionReporte}
                      disabled={!centroRep && !mapObj.current}
                      className="flex-[2] h-12 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-slate-950 text-[14px] font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                    >
                      <MapPin size={16} />
                      Confirmar ubicación
                    </button>
                  </div>
                </div>
              ) : !rutaActiva && seleccionandoDestino ? (
                /* Modo "elegir destino en el mapa" (se entra desde el modal de ruta) */
                <div className="pointer-events-auto w-full max-w-[420px] mx-auto shrink-0 rounded-[20px] bg-slate-900/90 backdrop-blur-xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.45)] p-3">
                  <p className="text-center text-[13px] font-medium text-slate-300 leading-snug">
                    Arrastra el mapa para fijar tu destino bajo el pin
                  </p>
                  {centroMapa && (
                    <p className="mt-0.5 text-center text-[11px] text-slate-500 tabular-nums">
                      {centroMapa.lat.toFixed(5)}, {centroMapa.lng.toFixed(5)}
                    </p>
                  )}
                  <div className="mt-2.5 flex gap-2">
                    <button
                      onClick={cancelarSeleccion}
                      className="flex-1 h-12 rounded-xl border border-white/15 text-[14px] font-semibold text-slate-200 hover:bg-white/10 transition-colors"
                    >
                      Cancelar
                    </button>
                    {centroMovido && (
                      <button
                        onClick={confirmarCentro}
                        disabled={!centroMapa || previewCargando}
                        className="flex-[2] h-12 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[14px] font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                      >
                        <Navigation size={16} />
                        {previewCargando ? 'Buscando…' : 'Confirmar Destino'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Llamada con la central en curso y modal cerrado: volver a ella */}
                  {!showSosModal && sos.abierta && !(enLlamada || sesionLlamada?.status === 'connecting') && (
                    <button
                      onClick={() => setShowSosModal(true)}
                      className="pointer-events-auto w-full max-w-[420px] mx-auto shrink-0 h-12 rounded-2xl bg-red-600 text-white text-[14px] font-bold flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(239,68,68,0.5)]"
                    >
                      <span className="w-2 h-2 rounded-full bg-white animate-pulse" aria-hidden />
                      SOS activo{sirena.activa ? ' · Sirena encendida' : ''}
                      {noLeidosSOS > 0 ? ` · ${noLeidosSOS} mensaje${noLeidosSOS > 1 ? 's' : ''}` : ''} · Abrir
                    </button>
                  )}
                  {!showSosModal && (enLlamada || sesionLlamada?.status === 'connecting') && (
                    <button
                      onClick={() => setShowSosModal(true)}
                      className="pointer-events-auto w-full max-w-[420px] mx-auto shrink-0 h-12 rounded-2xl bg-emerald-600 text-white text-[14px] font-bold flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.5)]"
                    >
                      <span className="w-2 h-2 rounded-full bg-white animate-pulse" aria-hidden />
                      {voz.fase === 'conectada'
                        ? `En llamada con la central${voz.duracion != null ? ` · ${formatoDuracion(voz.duracion)}` : ''}`
                        : voz.fase === 'inactiva'
                          ? 'La central te está llamando · Contestar'
                          : 'Llamada con la central'}
                    </button>
                  )}

                  {/* Solicitud enviada: detalles y acciones, encima de la barra */}
                  {acomp?.estado === 'PENDIENTE' && !hojaMovil && (
                    <div className="pointer-events-auto shrink-0">
                      <BuscandoOperador
                        destino={acomp.destino}
                        cancelando={cancelandoAcomp}
                        onCancelar={cancelarSolicitud}
                        onChat={() => abrirChat(true)}
                      />
                    </div>
                  )}

                  {/* Móvil: hoja inferior encima de la barra de SOS. Se encoge y hace scroll si no cabe,
                      así nunca empuja la barra fuera de la pantalla ni sube sobre el buscador. */}
                  {hojaMovil && (
                    <div className="pointer-events-auto mx-auto w-full max-h-[48dvh] max-w-[420px] min-h-0 overflow-y-auto overscroll-contain rounded-2xl scrollbar-hide">
                      {tarjetaLugar}
                    </div>
                  )}

                  {/* Navegación directa a un lugar de ayuda: destino, lo que falta y cómo salir */}
                  {navAyuda && nav && !rutaActiva && !hojaMovil && (
                    <div
                      className="pointer-events-auto mx-auto w-full max-w-[420px] shrink-0 rounded-[20px] border border-cyan-400/25 bg-[#0F1626]/95 p-3 shadow-[0_16px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl"
                      role="status"
                      aria-live="polite"
                    >
                      {nav.estado === 'llegaste' ? (
                        <div className="flex items-center gap-3">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300" aria-hidden>
                            <CheckCircle2 size={22} />
                          </span>
                          <p className="min-w-0 flex-1 text-[15px] font-bold leading-snug text-white">Has llegado a {navAyuda.nombre}</p>
                          <button
                            type="button"
                            onClick={() => setNavAyuda(null)}
                            className="h-11 shrink-0 rounded-xl bg-emerald-600 px-4 text-[14px] font-bold text-white transition-colors duration-200 hover:bg-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                          >
                            Terminar
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl max-[379px]:hidden"
                            style={{ backgroundColor: `${COLOR_AYUDA[navAyuda.tipo]}26`, color: COLOR_AYUDA[navAyuda.tipo] }}
                            aria-hidden
                          >
                            <Navigation size={20} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[15px] font-bold leading-snug text-white">{navAyuda.nombre}</p>
                            <p className="text-[13px] leading-snug text-[#94A3B8] tabular-nums">
                              {distanciaNav}
                            </p>
                          </div>
                          <a
                            href={urlMapasExternos(navAyuda)}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Abrir ${navAyuda.nombre} en tu app de mapas`}
                            title="Abrir en GPS externo"
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.12] text-slate-100 transition-colors duration-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                          >
                            <ExternalLink size={17} aria-hidden />
                          </a>
                          <button
                            type="button"
                            onClick={() => setNavAyuda(null)}
                            aria-label="Cancelar ruta"
                            className="h-11 shrink-0 rounded-xl border border-white/[0.12] px-3 text-[13px] font-semibold text-slate-100 transition-colors duration-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Tarjeta única: estado en una línea + Ruta (izquierda) y SOS (derecha, pulgar), mismo tamaño */}
                  <div className="pointer-events-auto w-full max-w-[420px] mx-auto shrink-0 rounded-2xl md:rounded-[20px] bg-slate-900/90 backdrop-blur-xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.5)]">
                    {sosCompacto ? (
                      <div className="flex items-center gap-2 p-2 pl-3">
                        <ShieldCheck size={16} className={`shrink-0 ${sos.abierta ? 'text-red-400' : 'text-emerald-400'}`} aria-hidden />
                        <p className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white tabular-nums">{estadoCompacto}</p>
                        <div className="w-[168px] shrink-0">
                          <BotonSOS forma="fina" abierta={sos.abierta} onActivar={() => void activarSOS()} />
                        </div>
                      </div>
                    ) : !rutaActiva ? (
                      <div className="p-3">
                        {/* Estado en reposo: solo cuando no hay alerta ni solicitud en curso */}
                        {!alertaActiva && !sos.abierta && !acomp && (
                          <p className="mb-2 md:mb-3 flex items-center gap-2 px-1 text-[13px] leading-tight">
                            <ShieldCheck size={16} className="shrink-0 text-emerald-400" aria-hidden />
                            <span className="font-semibold text-white">SOS listo</span>
                            <span className="min-w-0 truncate text-slate-400">
                              · {gpsEstado === 'ok' ? 'Ubicación activa' : 'Ubicación aproximada'}
                            </span>
                          </p>
                        )}
                        <div className="grid grid-cols-2 gap-2 md:gap-3">
                        <BotonIniciarRuta
                          onClick={abrirRuta}
                          buscando={solicitandoRuta || acomp?.estado === 'PENDIENTE'}
                        />
                        <BotonSOS forma="barra" abierta={sos.abierta} onActivar={() => void activarSOS()} />
                        </div>
                      </div>
                    ) : (
                      <div className="p-3.5">
                        <div className="flex items-center justify-between gap-3">
                          <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                            <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-[#10B981] animate-pulse" />
                            <span className="truncate">Operador conectado</span>
                          </span>
                          <BotonSOS size="sm" abierta={sos.abierta} onActivar={() => void activarSOS()} />
                        </div>
                        <p className="mt-1 text-[15px] font-bold text-white leading-snug">
                          Tu viaje está siendo monitoreado
                        </p>
                        {nombresAcompanando.length > 0 && (
                          <p className="mt-1 flex items-center gap-1.5 text-[12px] font-semibold text-cyan-300">
                            <Heart size={13} className="shrink-0" aria-hidden />
                            <span className="truncate">
                              {nombresAcompanando.join(', ')} {nombresAcompanando.length === 1 ? 'te acompaña' : 'te acompañan'}
                            </span>
                          </p>
                        )}
                        {enDestino && (
                          <p className="mt-1 text-[12px] font-semibold text-emerald-300">Estás en tu destino. Toca «Llegué» para terminar.</p>
                        )}
                        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] leading-snug text-slate-400 tabular-nums">
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                            <Clock3 size={13} className="text-[#60A5FA]" />
                            {elapsedTxt}
                          </span>
                          {distanciaKm && <span className="whitespace-nowrap">· {distanciaKm} km</span>}
                          {etaHora && <span className="whitespace-nowrap">· llegada ~{etaHora}</span>}
                        </p>
                        <div className="mt-3 flex gap-2">
                          <button
                            onClick={() => abrirChat(true)}
                            className="relative flex-[7] min-w-0 h-12 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[14px] font-bold flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                          >
                            <MessageCircle size={16} /> Hablar con operador
                            {noLeidos > 0 && (
                              <span
                                className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-sos text-white text-[11px] font-bold flex items-center justify-center ring-2 ring-slate-900"
                                aria-label={`${noLeidos} mensajes sin leer`}
                              >
                                {noLeidos}
                              </span>
                            )}
                          </button>
                          <button
                            onClick={() => setShowCompartirRuta(true)}
                            aria-label="Compartir tu trayecto con tus contactos"
                            title="Compartir trayecto"
                            className="h-12 w-12 shrink-0 rounded-xl border border-white/15 text-slate-200 hover:bg-white/10 transition-colors flex items-center justify-center"
                          >
                            <Share2 size={18} />
                          </button>
                          <button
                            onClick={terminarRuta}
                            aria-label="Llegué: terminar la ruta"
                            className={`flex-[3] min-w-0 h-12 rounded-xl border px-2 text-[14px] font-semibold transition-colors ${
                              enDestino
                                ? 'border-emerald-400 bg-emerald-600 text-white hover:bg-emerald-500'
                                : 'border-white/15 text-slate-200 hover:bg-white/10'
                            }`}
                          >
                            Llegué
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
        </>
      }
      hoja={
        <>
        {/* ── Tabs Red / Actividad / Perfil: sheets sobre el mapa ── */}
        {tab !== 'inicio' && (
          <div className="absolute inset-0 z-10 bg-canvas dark:bg-slate-950 overflow-y-auto">
            <div className="p-4 pb-6 max-w-lg mx-auto flex flex-col gap-4">
              {tab === 'red' && (
                <CirculoLista
                  contactos={contactos}
                  onAgregar={abrirNuevoContacto}
                  onCompartir={compartirUbicacion}
                  onEditar={abrirEditarContacto}
                  onAlternarPrioritario={(id) => void alternarPrioritario(id)}
                  onEliminar={eliminarContacto}
                />
              )}
              {tab === 'actividad' && <HistorialLista historial={historial} />}
              {tab === 'perfil' && (
                <>
                  <section className="card p-5 flex items-center gap-4">
                    <span className="w-14 h-14 rounded-full bg-gradient-to-br from-[#2563EB] to-[#3B82F6] text-white text-[22px] font-bold flex items-center justify-center shrink-0">
                      {nombre.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[17px] font-bold text-heading dark:text-white truncate">{nombre}</p>
                      <p className="text-[13px] text-muted dark:text-slate-400 truncate">{user?.email}</p>
                      <span
                        className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          alertaActiva ? 'bg-[#FEF2F2] text-sos' : 'bg-canvas text-muted dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <Crosshair size={12} />
                        {alertaActiva ? 'Alerta activa' : 'Sin alerta activa'}
                      </span>
                    </div>
                  </section>
                  <StatsRuta elapsed={elapsedTxt} conRuta={!!rutaActiva} acc={acc} nContactos={contactos.length} />
                  {telefono !== undefined && (
                    <button
                      onClick={() => setModalTelefono('perfil')}
                      className="card w-full p-4 flex items-center gap-3 text-left hover:bg-canvas dark:hover:bg-slate-800 transition-colors"
                    >
                      <span className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-slate-800 text-brand-600 dark:text-[#93C5FD] flex items-center justify-center shrink-0">
                        <Phone size={19} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[14px] font-semibold text-heading dark:text-white">Tu teléfono</span>
                        <span className={`block text-[12px] ${telefono ? 'text-muted dark:text-slate-400' : 'font-semibold text-amber-700 dark:text-amber-300'}`}>
                          {telefono ? formatearTelefono(telefono) : 'Falta: la central no podrá llamarte'}
                        </span>
                      </span>
                      <ChevronRight size={18} className="text-faint dark:text-slate-500 shrink-0" />
                    </button>
                  )}
                  <div className="card w-full p-4">
                    <p className="text-[14px] font-semibold text-heading dark:text-white">Mis lugares</p>
                    <p className="text-[12px] text-muted dark:text-slate-400">Para iniciar la ruta con un toque. Solo tú los ves.</p>
                    <ul className="mt-1">
                      {(['casa', 'trabajo'] as const).map((tipo) => {
                        const lugar = lugares.find((l) => l.tipo === tipo)
                        const Icono = tipo === 'casa' ? Home : Briefcase
                        return (
                          <li key={tipo}>
                            <button
                              onClick={() => setLugarEditando(tipo)}
                              className="flex w-full items-center gap-3 py-2.5 text-left"
                            >
                              <span className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-slate-800 text-brand-600 dark:text-[#93C5FD] flex items-center justify-center shrink-0">
                                <Icono size={19} />
                              </span>
                              <span className="flex-1 min-w-0">
                                <span className="block text-[14px] font-semibold text-heading dark:text-white">{NOMBRE_LUGAR[tipo]}</span>
                                <span className="block truncate text-[12px] text-muted dark:text-slate-400">
                                  {lugar ? lugar.direccion : 'Sin guardar'}
                                </span>
                              </span>
                              <ChevronRight size={18} className="text-faint dark:text-slate-500 shrink-0" />
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                  {/* Tema y cerrar sesión: fuera del header para despejarlo */}
                  <button
                    onClick={toggleTheme}
                    aria-pressed={esOscuro}
                    className="card w-full p-4 flex items-center gap-3 text-left hover:bg-canvas dark:hover:bg-slate-800 transition-colors"
                  >
                    <span className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-slate-800 text-brand-600 dark:text-[#93C5FD] flex items-center justify-center shrink-0">
                      {esOscuro ? <Sun size={19} /> : <Moon size={19} />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-semibold text-heading dark:text-white">Modo oscuro</span>
                      <span className="block text-[12px] text-muted dark:text-slate-400">
                        {esOscuro ? 'Activado' : 'Desactivado'}
                      </span>
                    </span>
                    <span
                      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${esOscuro ? 'bg-brand-600' : 'bg-line dark:bg-slate-700'}`}
                      aria-hidden
                    >
                      <span
                        className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${esOscuro ? 'left-[22px]' : 'left-0.5'}`}
                      />
                    </span>
                  </button>
                  {vozDisponible() && (
                    <button
                      onClick={() => {
                        const activa = !vozSOS
                        setVozSOS(activa)
                        guardarPreferenciaVoz(activa)
                        if (activa) hablar('Avisos por voz activados.')
                        else callar()
                      }}
                      aria-pressed={vozSOS}
                      className="card w-full p-4 flex items-center gap-3 text-left hover:bg-canvas dark:hover:bg-slate-800 transition-colors"
                    >
                      <span className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-slate-800 text-brand-600 dark:text-[#93C5FD] flex items-center justify-center shrink-0">
                        <Volume2 size={19} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[14px] font-semibold text-heading dark:text-white">Avisos por voz en el SOS</span>
                        <span className="block text-[12px] text-muted dark:text-slate-400">
                          {vozSOS
                            ? 'Te decimos en voz alta cuando tu alerta llega y cuando la atienden'
                            : 'Desactivado. Úsalo solo si hablar en voz alta no te pone en riesgo'}
                        </span>
                      </span>
                      <span
                        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${vozSOS ? 'bg-brand-600' : 'bg-line dark:bg-slate-700'}`}
                        aria-hidden
                      >
                        <span
                          className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${vozSOS ? 'left-[22px]' : 'left-0.5'}`}
                        />
                      </span>
                    </button>
                  )}
                  {tienePin && tieneCoaccion != null && (
                    <button
                      onClick={() => setShowCoaccion(true)}
                      className="card w-full p-4 flex items-center gap-3 text-left hover:bg-canvas dark:hover:bg-slate-800 transition-colors"
                    >
                      <span className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-slate-800 text-brand-600 dark:text-[#93C5FD] flex items-center justify-center shrink-0">
                        <EyeOff size={19} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[14px] font-semibold text-heading dark:text-white">PIN de coacción</span>
                        <span className="block text-[12px] text-muted dark:text-slate-400">
                          {tieneCoaccion
                            ? 'Activo. Cancela en apariencia y avisa en silencio'
                            : 'Por si alguien te obliga a cancelar una alerta'}
                        </span>
                      </span>
                      <ChevronRight size={18} className="text-faint dark:text-slate-500 shrink-0" />
                    </button>
                  )}
                  {agitarDisponible() && (
                    <button
                      onClick={async () => {
                        const activo = !agitarSOS
                        if (activo && !(await pedirPermisoMovimiento())) {
                          setAviso('Sin permiso del sensor de movimiento.')
                          return
                        }
                        setAgitarSOS(activo)
                        guardarAgitarSOS(activo)
                      }}
                      aria-pressed={agitarSOS}
                      className="card w-full p-4 flex items-center gap-3 text-left hover:bg-canvas dark:hover:bg-slate-800 transition-colors"
                    >
                      <span className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-slate-800 text-brand-600 dark:text-[#93C5FD] flex items-center justify-center shrink-0">
                        <Vibrate size={19} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[14px] font-semibold text-heading dark:text-white">Agitar para SOS</span>
                        <span className="block text-[12px] text-muted dark:text-slate-400">
                          {agitarSOS
                            ? 'Agita fuerte el teléfono con la app abierta: tienes 5 s para cancelar'
                            : 'Desactivado. Funciona solo con la app abierta'}
                        </span>
                      </span>
                      <span
                        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${agitarSOS ? 'bg-brand-600' : 'bg-line dark:bg-slate-700'}`}
                        aria-hidden
                      >
                        <span
                          className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${agitarSOS ? 'left-[22px]' : 'left-0.5'}`}
                        />
                      </span>
                    </button>
                  )}
                  <div className="card w-full p-4">
                    <div className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-slate-800 text-brand-600 dark:text-[#93C5FD] flex items-center justify-center shrink-0">
                        <Zap size={19} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[14px] font-semibold text-heading dark:text-white">Acceso rápido al SOS</span>
                        <span className="block text-[12px] text-muted dark:text-slate-400">
                          Un link que abre la app y envía el SOS tras 5 s para cancelar
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          const link = `${window.location.origin}/usuario?sos=1`
                          try {
                            await navigator.clipboard.writeText(link)
                            setAviso('Link de SOS copiado.')
                          } catch {
                            setAviso(`Copia este link: ${link}`)
                          }
                        }}
                        aria-label="Copiar link de SOS"
                        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-brand-600 dark:text-[#93C5FD] hover:bg-canvas dark:hover:bg-slate-800 transition-colors"
                      >
                        <Copy size={18} />
                      </button>
                    </div>
                    <details className="mt-3 text-[12px] leading-relaxed text-muted dark:text-slate-400">
                      <summary className="cursor-pointer font-semibold text-brand-600 dark:text-[#93C5FD]">Cómo configurarlo</summary>
                      <ul className="mt-2 list-disc space-y-1.5 pl-4">
                        <li>
                          <b>Android:</b> instala la app en tu pantalla de inicio, mantén presionado su ícono y elige “Enviar SOS”.
                        </li>
                        <li>
                          <b>iPhone:</b> en la app Atajos crea un atajo con la acción “Abrir URL” y pega el link. Después
                          asígnalo a Toque atrás (Ajustes → Accesibilidad → Tocar), al Botón de Acción, o díselo a Siri.
                        </li>
                        <li>El link se abre en el navegador: deja tu sesión iniciada ahí.</li>
                      </ul>
                    </details>
                  </div>
                  <button
                    onClick={() => {
                      const activo = !discreto
                      setDiscreto(activo)
                      guardarModoDiscreto(activo)
                      if (activo) callar()
                    }}
                    aria-pressed={discreto}
                    className="card w-full p-4 flex items-center gap-3 text-left hover:bg-canvas dark:hover:bg-slate-800 transition-colors"
                  >
                    <span className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-slate-800 text-brand-600 dark:text-[#93C5FD] flex items-center justify-center shrink-0">
                      <VolumeX size={19} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-semibold text-heading dark:text-white">Modo discreto</span>
                      <span className="block text-[12px] text-muted dark:text-slate-400">
                        {discreto
                          ? 'Sin voz, sin vibración y sin sirena: la pantalla SOS no llama la atención'
                          : 'Para pedir ayuda sin que nadie lo note'}
                      </span>
                    </span>
                    <span
                      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${discreto ? 'bg-brand-600' : 'bg-line dark:bg-slate-700'}`}
                      aria-hidden
                    >
                      <span
                        className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${discreto ? 'left-[22px]' : 'left-0.5'}`}
                      />
                    </span>
                  </button>
                  <button
                    onClick={() => setPinPerfil('cambiar')}
                    className="card w-full p-4 flex items-center gap-3 text-left hover:bg-canvas dark:hover:bg-slate-800 transition-colors"
                  >
                    <span className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-slate-800 text-brand-600 dark:text-[#93C5FD] flex items-center justify-center shrink-0">
                      <KeyRound size={19} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-semibold text-heading dark:text-white">PIN de seguridad</span>
                      <span className="block text-[12px] text-muted dark:text-slate-400">
                        {tienePin === false ? 'Sin crear' : 'Cambiar o restablecer'}
                      </span>
                    </span>
                    <ChevronRight size={18} className="text-faint dark:text-slate-500 shrink-0" />
                  </button>
                  <button
                    onClick={() => signOut()}
                    className="btn-secondary w-full py-3 text-[14px]"
                  >
                    Cerrar sesión
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Chat real con la central: disponible mientras hay un acompañamiento abierto */}
        {acomp && (
          <ChatConOperador
            abierto={showChat}
            onCerrar={() => abrirChat(false)}
            estado={acomp.estado}
            mensajes={chat.mensajes}
            cargando={chat.cargando}
            error={chat.error}
            onEnviar={chat.enviar}
            otroEscribiendo={chat.otroEscribiendo}
            onEscribiendo={chat.avisarEscribiendo}
            onAgregarTelefono={telefono ? undefined : () => setModalTelefono('pedido')}
          />
        )}
        </>
      }
      nav={<BottomNav tab={tab} onTab={setTab} />}
    >
      {showRuta && (
        <ModalRuta
          dirActual={dirActual}
          pos={pos}
          acc={acc}
          origen={origen}
          origenSel={origenSel}
          sugsOrigen={sugsOrigen}
          buscandoOrigen={buscandoOrigen}
          destino={destino}
          sugs={sugs}
          buscando={buscando}
          destSel={destSel}
          onOrigenChange={onOrigenChange}
          onElegirOrigen={elegirOrigen}
          onUsarGps={usarGpsComoOrigen}
          onDestinoChange={onDestinoChange}
          onElegir={elegirSug}
          onCerrar={() => setShowRuta(false)}
          onElegirEnMapa={() => {
            setShowRuta(false)
            iniciarSeleccionEnMapa()
          }}
          onConfirmar={confirmarRuta}
        />
      )}

      {showContacto && (
        <ModalContacto
          titulo={editandoContacto ? 'Editar contacto' : 'Agregar contacto'}
          form={formC}
          onForm={(patch) => setFormC((f) => ({ ...f, ...patch }))}
          onCerrar={cerrarModalContacto}
          onGuardar={() => void guardarContacto()}
        />
      )}

      {showReporte && (
        <ModalReporte
          form={formRep}
          onForm={(patch) => setFormRep((f) => ({ ...f, ...patch }))}
          coordsTxt={
            reportLoc
              ? `${reportLoc.lat.toFixed(5)}, ${reportLoc.lng.toFixed(5)} · elegida en mapa`
              : `${pos[1].toFixed(5)}, ${pos[0].toFixed(5)} · tu GPS`
          }
          ubicacionElegida={reportLoc != null}
          guardando={repGuardando}
          onSeleccionarUbicacion={abrirSelectorReporte}
          onCerrar={() => setShowReporte(false)}
          onGuardar={enviarReporte}
        />
      )}

      {showSosModal && (
        <PantallaSOS
          estado={estadoPantallaSos}
          operadorNombre={sos.alerta?.operador_nombre ?? null}
          sinUbicacion={gpsEstado !== 'ok'}
          llamada={sesionLlamada && sesionLlamada.status !== 'pending' ? { estado: sesionLlamada.status, voz } : null}
          chatNoLeidos={noLeidosSOS}
          sirena={sirena}
          linterna={linterna}
          cancelando={cancelandoSos}
          onAbrirChat={() => abrirChatSOS(true)}
          onReintentarEnvio={() => void activarSOS()}
          onOcultar={() => {
            setShowSosModal(false)
            setSosError(false)
          }}
          onCancelar={cancelarSOS}
          alertaId={sos.abierta ? sos.alerta?.id ?? null : null}
          contactos={contactos}
          discreto={discreto}
          sinRespuesta={sinRespuesta}
          acompanantes={sos.abierta ? nombresAcompanando : []}
        />
      )}

      {control.motivo && !showSosModal && (
        <ModalTodoBien
          motivo={control.motivo}
          segundos={control.segundos}
          onBien={control.estoyBien}
          onAyuda={() => {
            control.estoyBien()
            void activarSOS()
          }}
        />
      )}

      {showListaEntorno && (
        <ListaEntorno
          filas={filasEntorno()}
          onCerrar={() => setShowListaEntorno(false)}
          onElegir={(clave) => {
            setShowListaEntorno(false)
            const [tipo, id] = clave.split(':') as ['aviso' | 'ayuda', string]
            elegirEnMapa({ tipo, id })
          }}
        />
      )}

      {llegada && <ModalLlegaste acompanantes={llegada} contactos={contactos} onCerrar={() => setLlegada(null)} />}

      {lugarEditando && user && (
        <ModalLugar
          tipo={lugarEditando}
          actual={lugares.find((l) => l.tipo === lugarEditando) ?? null}
          obtenerGps={() => gpsRealRef.current}
          onGuardar={async (l) => {
            const err = await guardarLugar(l, user.id)
            if (err) return err
            setLugares((prev) => [...prev.filter((x) => x.tipo !== l.tipo), l])
            setLugarEditando(null)
            setAviso(`Lugar guardado: ${NOMBRE_LUGAR[l.tipo]}.`)
            return null
          }}
          onBorrar={
            lugares.some((l) => l.tipo === lugarEditando)
              ? () => {
                  const tipo = lugarEditando
                  void borrarLugar(tipo).then((ok) => {
                    if (!ok) {
                      setAviso('No pudimos quitar el lugar.')
                      return
                    }
                    setLugares((prev) => prev.filter((x) => x.tipo !== tipo))
                    setLugarEditando(null)
                  })
                }
              : null
          }
          onCerrar={() => setLugarEditando(null)}
        />
      )}

      {calificar && !llegada && (
        <ModalCalificar
          acompanamientoId={calificar}
          operador={null}
          onCerrar={(gracias) => {
            setCalificar(null)
            if (gracias) setAviso('Gracias por tu nota.')
          }}
        />
      )}

      {showCompartirRuta && acomp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Compartir tu trayecto"
          className="fixed inset-0 z-[55] flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCompartirRuta(false)
          }}
        >
          <div className="relative w-full max-w-md">
            <button
              type="button"
              onClick={() => setShowCompartirRuta(false)}
              aria-label="Cerrar"
              className="absolute right-3 top-9 z-10 flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X size={20} />
            </button>
            <AvisarContactos tipo="ruta" objetivo={{ acompanamientoId: acomp.id }} contactos={contactos} />
          </div>
        </div>
      )}

      {showCoaccion && tieneCoaccion != null && (
        <ModalPinCoaccion
          tiene={tieneCoaccion}
          onCerrar={() => setShowCoaccion(false)}
          onListo={(mensaje, tiene) => {
            setShowCoaccion(false)
            setTieneCoaccion(tiene)
            setAviso(mensaje)
          }}
        />
      )}

      {/* Chat de la alerta SOS (plan B cuando la voz falla), por encima de la pantalla SOS */}
      {sos.alerta && (
        <ChatConOperador
          abierto={showChatSOS}
          onCerrar={() => abrirChatSOS(false)}
          estado={sos.alerta.estado === 'en_atencion' ? 'EN_CURSO' : 'PENDIENTE'}
          mensajes={chatSOS.mensajes}
          cargando={chatSOS.cargando}
          error={chatSOS.error}
          onEnviar={chatSOS.enviar}
          otroEscribiendo={chatSOS.otroEscribiendo}
          onEscribiendo={chatSOS.avisarEscribiendo}
          onAgregarTelefono={telefono ? undefined : () => setModalTelefono('pedido')}
          sobreSOS
        />
      )}

      {cuentaSOS && !sos.abierta && (
        <CuentaRegresivaSOS
          origen={cuentaSOS}
          discreto={discreto}
          onEnviar={() => {
            setCuentaSOS(null)
            void activarSOS()
          }}
          onCancelar={() => setCuentaSOS(null)}
        />
      )}

      {/* Cuentas sin teléfono: se pide al entrar, sin bloquear y nunca durante un SOS o una ruta */}
      {user && (modalTelefono || (
        telefono === null && !telefonoPospuesto && tienePin && !showSosModal && !sos.abierta && !cuentaSOS && !acomp && !rutaActiva
      )) && (
        <ModalTelefono
          uid={user.id}
          actual={telefono ?? null}
          pedido={modalTelefono === 'pedido'}
          onGuardado={(t) => {
            setTelefono(t)
            setModalTelefono(null)
            setAviso('Teléfono guardado.')
          }}
          onCerrar={() => {
            setModalTelefono(null)
            setTelefonoPospuesto(true)
            try { sessionStorage.setItem('cuida:telefono-pospuesto', '1') } catch { /* se pide de nuevo */ }
          }}
        />
      )}

      {/* Primer ingreso sin PIN: bloqueante, pero nunca encima de un SOS en curso */}
      {tienePin === false && !showSosModal && !sos.abierta && (
        <ModalCrearPin
          onCreado={() => {
            setTienePin(true)
            setAviso('PIN de seguridad creado.')
          }}
        />
      )}

      {pinPerfil && tienePin !== false && (
        <ModalPinPerfil
          pasoInicial={pinPerfil}
          sosAbierto={sos.abierta}
          onCerrar={() => setPinPerfil(null)}
          onListo={(mensaje) => {
            setPinPerfil(null)
            setTienePin(true)
            setAviso(mensaje)
          }}
        />
      )}

      {/* Cierre del círculo: resultado de la revisión de un reporte propio */}
      {avisoReporte && (
        <div className="fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[45] flex justify-center px-4">
          <div
            role="status"
            className={`flex w-full max-w-md items-start gap-3 rounded-2xl border p-4 text-white shadow-2xl backdrop-blur-xl ${
              avisoReporte === 'validado' ? 'border-emerald-500/40 bg-slate-900/90' : 'border-white/10 bg-slate-900/90'
            }`}
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                avisoReporte === 'validado' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/10 text-slate-300'
              }`}
              aria-hidden
            >
              {avisoReporte === 'validado' ? <ShieldCheck size={21} /> : <CheckCircle2 size={21} />}
            </span>
            <p className="min-w-0 flex-1 pt-0.5 text-[14px] font-semibold leading-snug">
              {avisoReporte === 'validado'
                ? 'Tu reporte fue validado. Se alertó a los vecinos.'
                : 'Tu reporte fue revisado y descartado.'}
              <span className="mt-0.5 block text-[12px] font-normal text-slate-400">
                {avisoReporte === 'validado' ? 'Gracias por cuidar a tu barrio.' : 'Gracias igual: cada aviso ayuda a la central.'}
              </span>
            </p>
            <button
              type="button"
              onClick={() => setAvisoReporte(null)}
              aria-label="Cerrar aviso"
              className="-m-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X size={17} />
            </button>
          </div>
        </div>
      )}

      {aviso && (
        <div className="fixed bottom-[calc(12rem+env(safe-area-inset-bottom))] md:bottom-32 left-1/2 -translate-x-1/2 z-50 bg-heading text-white rounded-full px-5 py-2.5 text-[13px] shadow-lg flex items-center gap-2 whitespace-nowrap max-w-[calc(100vw-2rem)] overflow-hidden">
          <CheckCircle2 size={16} className="shrink-0" /> <span className="truncate">{aviso}</span>
        </div>
      )}
    </CuidaChileMobileLayout>
  )
}
