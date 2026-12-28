import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

/**
 * Contactar al ciudadano de un caso propio y abierto (20261229000000_contacto_del_caso.sql).
 * El número solo llega al pedir una llamada, y cada entrega queda en la bitácora.
 * Nunca escribir teléfonos en la consola.
 */

export interface ContactoPrioritario {
  id: string
  nombre: string
  relacion: string | null
  tiene_telefono: boolean
}

export interface ContactoCaso {
  tiene_telefono: boolean
  /** "•••• 5678" */
  telefono_oculto: string | null
  contactos: number
  prioritarios: ContactoPrioritario[]
}

export type CodigoLlamada =
  | 'PHONE_NOT_REGISTERED'
  | 'CASE_NOT_ASSIGNED'
  | 'DURESS_ACTIVE'
  | 'CONTACT_NOT_FOUND'
  | 'PHONE_ALREADY_REGISTERED'
  | 'ALREADY_REQUESTED'
  | 'NOT_AVAILABLE'
  | 'NETWORK'

export type ResultadoLlamada = { ok: true; telefono: string } | { ok: false; codigo: CodigoLlamada }
export type ResultadoSolicitud = { ok: true } | { ok: false; codigo: CodigoLlamada }

export const MENSAJE_CODIGO: Record<CodigoLlamada, string> = {
  PHONE_NOT_REGISTERED: 'No hay un teléfono registrado.',
  CASE_NOT_ASSIGNED: 'Solo puedes contactar a quien estás atendiendo.',
  DURESS_ACTIVE: 'Está bajo coacción: contactarlo podría delatarlo.',
  CONTACT_NOT_FOUND: 'Ese contacto ya no está disponible.',
  PHONE_ALREADY_REGISTERED: 'El ciudadano ya agregó su teléfono.',
  ALREADY_REQUESTED: 'Ya se lo pediste hace un momento. Espera 2 minutos para insistir.',
  NOT_AVAILABLE: 'Falta actualizar la base de datos para usar esta función.',
  NETWORK: 'No se pudo completar. Revisa tu conexión e intenta de nuevo.',
}

type EventoBitacora =
  | 'llamada_iniciada'
  | 'llamada_sin_telefono'
  | 'contacto_llamado'
  | 'telefono_solicitado'
  | 'telefono_registrado'

interface FilaBitacora {
  id: string
  evento: EventoBitacora
  contacto_id: string | null
  creado_en: string
}

/** La función no existe todavía: la migración no está aplicada. */
const sinMigracion = (codigo?: string) => codigo === 'PGRST202' || codigo === '42883'

function textoEvento(f: FilaBitacora, contactos: ContactoPrioritario[]) {
  const c = f.contacto_id ? contactos.find((x) => x.id === f.contacto_id) : undefined
  const quien = c ? `${c.nombre} (contacto prioritario)` : 'contacto prioritario'
  switch (f.evento) {
    case 'llamada_iniciada':
      return 'Llamada al ciudadano iniciada'
    case 'contacto_llamado':
      return `Llamada a ${quien} iniciada`
    case 'llamada_sin_telefono':
      return f.contacto_id
        ? `Intento de llamada a ${quien} fallido: teléfono no válido`
        : 'Intento de llamada fallido: teléfono no registrado'
    case 'telefono_solicitado':
      return 'Solicitud de teléfono enviada'
    case 'telefono_registrado':
      return 'El ciudadano registró su teléfono'
  }
}

interface Opciones {
  tipo: 'alerta_id' | 'acompanamiento_id'
  /** Solo mientras falte la migración: el teléfono que traía la fila de la alerta. */
  telefonoAnterior?: string
  onTelefonoRegistrado?: () => void
}

/** casoId: null si el caso no es propio o ya se cerró. */
export function useContactoCaso(casoId: string | null, { tipo, telefonoAnterior, onTelefonoRegistrado }: Opciones) {
  const [estado, setEstado] = useState<{
    id: string | null
    datos: ContactoCaso | null
    error: CodigoLlamada | null
    filas: FilaBitacora[]
  }>({ id: null, datos: null, error: null, filas: [] })
  const avisoRef = useRef(onTelefonoRegistrado)
  useEffect(() => {
    avisoRef.current = onTelefonoRegistrado
  })

  const cargar = useCallback(async () => {
    if (!casoId) return
    const [contacto, bitacora] = await Promise.all([
      supabase.rpc('contacto_caso', { p_caso: casoId }),
      supabase.from('caso_bitacora').select('id, evento, contacto_id, creado_en').eq(tipo, casoId).order('creado_en'),
    ])
    const r = contacto.data as ({ ok: true } & ContactoCaso) | { ok: false; codigo: CodigoLlamada } | null
    const error: CodigoLlamada | null = contacto.error
      ? sinMigracion(contacto.error.code) ? 'NOT_AVAILABLE' : 'NETWORK'
      : !r ? 'NETWORK' : r.ok ? null : r.codigo
    if (contacto.error) console.error('[contacto] no se pudo cargar:', contacto.error.code)
    setEstado((prev) => ({
      id: casoId,
      // Un corte de red no borra lo que ya se sabía del caso.
      datos: r?.ok ? r : error === 'NETWORK' && prev.id === casoId ? prev.datos : null,
      error,
      filas: (bitacora.data as FilaBitacora[] | null) ?? (prev.id === casoId ? prev.filas : []),
    }))
  }, [casoId, tipo])

  useEffect(() => {
    if (!casoId) return
    void cargar()
    const canal = supabase
      .channel(`bitacora-${casoId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'caso_bitacora', filter: `${tipo}=eq.${casoId}` },
        (payload) => {
          if ((payload.new as FilaBitacora).evento === 'telefono_registrado') avisoRef.current?.()
          void cargar()
        },
      )
      .subscribe((s) => {
        if (s === 'SUBSCRIBED') void cargar()
      })
    return () => {
      supabase.removeChannel(canal)
    }
  }, [casoId, tipo, cargar])

  /** Pide el número del ciudadano, o el de un contacto prioritario. */
  const iniciarLlamada = useCallback(
    async (contactoId?: string): Promise<ResultadoLlamada> => {
      if (!casoId) return { ok: false, codigo: 'CASE_NOT_ASSIGNED' }
      const { data, error } = await supabase.rpc('iniciar_llamada', { p_caso: casoId, p_contacto: contactoId ?? null })
      if (error) {
        console.error('[contacto] no se pudo iniciar la llamada:', error.code)
        if (!sinMigracion(error.code)) return { ok: false, codigo: 'NETWORK' }
        if (contactoId) return { ok: false, codigo: 'NOT_AVAILABLE' }
        return telefonoAnterior
          ? { ok: true, telefono: telefonoAnterior }
          : { ok: false, codigo: 'PHONE_NOT_REGISTERED' }
      }
      void cargar()
      return data as ResultadoLlamada
    },
    [casoId, telefonoAnterior, cargar],
  )

  const solicitarTelefono = useCallback(async (): Promise<ResultadoSolicitud> => {
    if (!casoId) return { ok: false, codigo: 'CASE_NOT_ASSIGNED' }
    const { data, error } = await supabase.rpc('solicitar_telefono', { p_caso: casoId })
    if (error) {
      console.error('[contacto] no se pudo pedir el teléfono:', error.code)
      return { ok: false, codigo: sinMigracion(error.code) ? 'NOT_AVAILABLE' : 'NETWORK' }
    }
    void cargar()
    return data as ResultadoSolicitud
  }, [casoId, cargar])

  const vigente = !!casoId && estado.id === casoId
  const datos: ContactoCaso | null = !vigente
    ? null
    : estado.error === 'NOT_AVAILABLE'
      ? { tiene_telefono: !!telefonoAnterior, telefono_oculto: null, contactos: 0, prioritarios: [] }
      : estado.datos
  return {
    datos,
    cargando: !!casoId && !vigente,
    error: vigente ? estado.error : null,
    /** Entradas para la bitácora, con su hora ISO. */
    eventos: vigente
      ? estado.filas.map((f) => ({ en: f.creado_en, texto: textoEvento(f, estado.datos?.prioritarios ?? []) }))
      : [],
    recargar: cargar,
    iniciarLlamada,
    solicitarTelefono,
  }
}
