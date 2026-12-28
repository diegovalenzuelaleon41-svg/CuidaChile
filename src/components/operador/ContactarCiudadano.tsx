import { useEffect, useState } from 'react'
import { Check, Copy, Loader2, MessageSquareText, Phone, PhoneOff, RotateCcw, Smartphone, Star, X } from 'lucide-react'
import { MENSAJE_CODIGO, type useContactoCaso } from '../../hooks/useContactoCaso'
import { MODO_LLAMADA, formatearTelefono } from '../../lib/telefono'

/** El número deja de verse solo: el panel suele quedar a la vista de otras personas. */
const OCULTAR_MS = 60_000

interface Props {
  contacto: ReturnType<typeof useContactoCaso>
  nombre: string
  /** El caso está tomado por este operador y sigue abierto. */
  enAtencion: boolean
  estadoTexto: 'pendiente' | 'cerrado'
  coaccion: boolean
  /** Abre el chat con la plantilla escrita, sin enviarla. */
  onEscribir: () => void
}

const ALTERNATIVA =
  'flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-slate-600/70 bg-slate-800/70 px-3.5 py-2 text-left text-[13px] font-semibold text-slate-100 transition-colors hover:border-slate-500 hover:bg-slate-700/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50'
const PRINCIPAL =
  'mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-3 py-3 text-[15px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300'

/**
 * "Llamar al ciudadano" y sus alternativas. Sin teléfono registrado el botón cambia de texto pero
 * se puede tocar: así el intento queda en la bitácora.
 */
export default function ContactarCiudadano({ contacto, nombre, enAtencion, estadoTexto, coaccion, onEscribir }: Props) {
  const { datos, cargando, error } = contacto
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [numero, setNumero] = useState<{ de: string; telefono: string } | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [pedido, setPedido] = useState(false)
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    if (!numero) return
    const t = setTimeout(() => setNumero(null), OCULTAR_MS)
    return () => clearTimeout(t)
  }, [numero])

  async function llamar(contactoId?: string, de = nombre) {
    setOcupado(contactoId ?? 'ciudadano')
    setFallo(null)
    setPedido(false)
    setCopiado(false)
    const r = await contacto.iniciarLlamada(contactoId)
    setOcupado(null)
    if (!r.ok) {
      setNumero(null)
      setFallo(MENSAJE_CODIGO[r.codigo])
      return
    }
    setNumero({ de, telefono: r.telefono })
    // Desde un teléfono se marca de inmediato. En un computador se muestra el número: "tel:" suele
    // abrir una app sin teléfono vinculado, que falla con su propio error.
    if (MODO_LLAMADA === 'tel' && window.matchMedia('(pointer: coarse)').matches) {
      window.location.assign(`tel:${r.telefono}`)
    }
  }

  async function solicitar() {
    setOcupado('solicitar')
    setFallo(null)
    setPedido(false)
    const r = await contacto.solicitarTelefono()
    setOcupado(null)
    if (r.ok) setPedido(true)
    else setFallo(MENSAJE_CODIGO[r.codigo])
  }

  if (coaccion) return null // La tarjeta ya explica por qué no se le debe llamar.

  if (!enAtencion) {
    const texto = estadoTexto === 'pendiente' ? 'Toma el caso para poder llamar' : 'Caso cerrado'
    return (
      <button type="button" disabled title={texto} className={`${PRINCIPAL} cursor-not-allowed border border-slate-700 bg-slate-800/60 text-slate-400`}>
        <Phone size={17} /> {texto}
      </button>
    )
  }

  if (cargando) {
    return (
      <button type="button" disabled className={`${PRINCIPAL} border border-slate-700 bg-slate-800/60 text-slate-400`}>
        <Loader2 size={17} className="animate-spin" /> Buscando teléfono…
      </button>
    )
  }

  if (!datos) {
    return (
      <div role="alert">
        <p className="mt-4 text-[13px] text-amber-200">{MENSAJE_CODIGO[error ?? 'NETWORK']}</p>
        <button type="button" onClick={() => void contacto.recargar()} className={`${ALTERNATIVA} mt-2 justify-center`}>
          <RotateCcw size={15} /> Reintentar
        </button>
      </div>
    )
  }

  const sinTelefono = !datos.tiene_telefono
  return (
    <div>
      {sinTelefono ? (
        <button
          type="button"
          onClick={() => void llamar()}
          disabled={ocupado !== null}
          title="El ciudadano no tiene teléfono registrado. Al tocar, el intento queda en la bitácora."
          className={`${PRINCIPAL} border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/15`}
        >
          {ocupado === 'ciudadano' ? <Loader2 size={17} className="animate-spin" /> : <PhoneOff size={17} />}
          Sin teléfono registrado
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void llamar()}
          disabled={ocupado !== null}
          title="La llamada queda registrada en la bitácora"
          className={`${PRINCIPAL} bg-blue-600 text-white shadow-[0_0_14px_rgba(37,99,235,0.35)] hover:bg-blue-500 disabled:opacity-60`}
        >
          {ocupado === 'ciudadano' ? <Loader2 size={17} className="animate-spin" /> : <Phone size={17} />}
          Llamar al ciudadano
          {datos.telefono_oculto && <span className="text-[13px] font-medium tabular-nums text-blue-100">{datos.telefono_oculto}</span>}
        </button>
      )}

      <div aria-live="polite">
        {fallo && <p role="alert" className="mt-2 text-[13px] leading-snug text-amber-200">{fallo}</p>}

        {pedido && sinTelefono && (
          <p className="mt-2 text-[13px] leading-snug text-emerald-300">
            Le pedimos su teléfono por el chat. Este botón se activará cuando lo agregue.
          </p>
        )}

        {numero && (
          <div className="mt-2 rounded-xl border border-blue-400/40 bg-blue-500/10 px-3.5 py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-[12px] text-slate-300">
                  {numero.de}
                  {MODO_LLAMADA === 'simulada' && <span className="ml-1.5 font-semibold text-amber-300">Prueba: no se marca</span>}
                </p>
                <p className="mt-0.5 select-all whitespace-nowrap text-[18px] font-bold tabular-nums text-white">
                  {formatearTelefono(numero.telefono)}
                </p>
              </div>
              <button type="button" onClick={() => setNumero(null)} aria-label="Ocultar número"
                className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:text-white">
                <X size={17} />
              </button>
            </div>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(numero.telefono)
                    setCopiado(true)
                  } catch {
                    setFallo('No se pudo copiar. Selecciona el número y cópialo.')
                  }
                }}
                className={`${ALTERNATIVA} justify-center`}
              >
                {copiado ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
                {copiado ? 'Copiado' : 'Copiar'}
              </button>
              {MODO_LLAMADA === 'tel' && (
                <a href={`tel:${numero.telefono}`} className={`${ALTERNATIVA} justify-center`}>
                  <Phone size={15} /> Marcar
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {sinTelefono && (
        <div className="mt-3 space-y-2">
          <p className="text-[12px] text-slate-400">Otras formas de contactarlo</p>
          <button type="button" onClick={() => void solicitar()} disabled={ocupado !== null} className={ALTERNATIVA}>
            {ocupado === 'solicitar' ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <Smartphone size={16} className="shrink-0 text-cyan-300" />}
            Solicitar teléfono por el chat
          </button>
          <ContactosPrioritarios contacto={contacto} ocupado={ocupado} onLlamar={(id, n) => void llamar(id, n)} />
          <button type="button" onClick={onEscribir} className={ALTERNATIVA}>
            <MessageSquareText size={16} className="shrink-0 text-cyan-300" /> Escribirle en el chat
          </button>
        </div>
      )}
      {!sinTelefono && datos.prioritarios.length > 0 && (
        <details className="mt-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-[13px] font-medium text-slate-300 hover:text-white">
            ¿No contesta? Llamar a un contacto prioritario
          </summary>
          <div className="space-y-2">
            <ContactosPrioritarios contacto={contacto} ocupado={ocupado} onLlamar={(id, n) => void llamar(id, n)} />
          </div>
        </details>
      )}
    </div>
  )
}

function ContactosPrioritarios({
  contacto,
  ocupado,
  onLlamar,
}: {
  contacto: Props['contacto']
  ocupado: string | null
  onLlamar: (id: string, nombre: string) => void
}) {
  return contacto.datos?.prioritarios.map((c) => (
    <button
      key={c.id}
      type="button"
      onClick={() => onLlamar(c.id, c.nombre)}
      disabled={ocupado !== null || !c.tiene_telefono}
      title={c.tiene_telefono ? undefined : 'Su teléfono no es válido'}
      className={ALTERNATIVA}
    >
      {ocupado === c.id ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <Star size={16} className="shrink-0 fill-amber-400 text-amber-400" />}
      <span className="min-w-0 flex-1 truncate">Llamar a {c.nombre}</span>
      <span className="shrink-0 text-[12px] font-normal capitalize text-slate-400">{c.tiene_telefono ? c.relacion : 'sin teléfono válido'}</span>
    </button>
  ))
}
