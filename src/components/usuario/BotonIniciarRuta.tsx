import { Loader2, ShieldCheck } from 'lucide-react'

interface Props {
  onClick: () => void
  /** Solicitud en curso: se expande y muestra "Buscando operador…". */
  buscando?: boolean
}

/**
 * Acción principal: pastilla azul neón con brillo (shimmer) en reposo.
 * Al solicitar, se expande levemente y pasa a "Buscando operador…".
 */
export default function BotonIniciarRuta({ onClick, buscando = false }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={buscando}
      aria-busy={buscando}
      className={`relative overflow-hidden w-full h-full min-h-[60px] md:min-h-[76px] rounded-2xl bg-gradient-to-b from-blue-500 to-blue-700 border border-blue-300/30 text-white text-[15px] max-[379px]:text-[14px] font-bold flex items-center justify-center gap-2.5 max-[379px]:gap-2 px-3 py-2 md:py-3 [-webkit-tap-highlight-color:transparent] shadow-[0_0_22px_rgba(59,130,246,0.6),0_8px_24px_rgba(37,99,235,0.35)] transition-all duration-300 ease-out focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/60 ${
        buscando ? 'scale-[1.02] cursor-wait' : 'hover:bg-blue-500 hover:shadow-[0_0_30px_rgba(59,130,246,0.8),0_8px_24px_rgba(37,99,235,0.4)] active:scale-[0.97]'
      }`}
    >
      {!buscando && <span className="shimmer pointer-events-none absolute inset-0" aria-hidden />}
      {buscando ? (
        <>
          <Loader2 size={20} strokeWidth={2.5} className="animate-spin" />
          <span aria-live="polite" className="text-left leading-tight">Buscando operador…</span>
        </>
      ) : (
        <>
          <ShieldCheck size={24} strokeWidth={2} className="shrink-0" />
          {/* Dos líneas: entra en media barra incluso en teléfonos de 320 px */}
          <span className="text-left leading-tight">
            Iniciar
            <br />
            Ruta Segura
          </span>
        </>
      )}
    </button>
  )
}
