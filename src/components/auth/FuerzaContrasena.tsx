const NIVELES = [
  { texto: 'Débil', barra: 'bg-red-500', color: 'text-red-300' },
  { texto: 'Media', barra: 'bg-amber-400', color: 'text-amber-300' },
  { texto: 'Fuerte', barra: 'bg-gradient-to-r from-cyan-400 to-emerald-400', color: 'text-emerald-300' },
]

/** 0 débil · 1 media · 2 fuerte. Con menos de 8 caracteres siempre es débil: el registro no la acepta. */
function nivelDe(clave: string) {
  if (clave.length < 8 || new Set(clave).size < 5) return 0
  const tipos = [/\p{Ll}/u, /\p{Lu}/u, /\d/, /[^\p{L}\d]/u].filter((r) => r.test(clave)).length
  // El largo vale tanto como la mezcla de caracteres: una frase larga también es fuerte.
  return (clave.length >= 12 && tipos >= 2) || clave.length >= 16 || (clave.length >= 10 && tipos >= 3) ? 2 : 1
}

/** Barra de 3 segmentos que aparece al escribir la contraseña. */
export default function FuerzaContrasena({ clave }: { clave: string }) {
  if (!clave) return null
  const nivel = nivelDe(clave)
  const { texto, barra, color } = NIVELES[nivel]
  const consejo = clave.length < 8 ? `Faltan ${8 - clave.length} para el mínimo` : nivel < 2 ? 'Hazla más larga o agrega números y símbolos' : 'Buena contraseña'
  return (
    <div className="mt-2">
      <div className="grid grid-cols-3 gap-1.5" aria-hidden>
        {NIVELES.map((n, i) => (
          <span key={n.texto} className={`h-1 rounded-full transition-colors duration-300 ${i <= nivel ? barra : 'bg-white/10'}`} />
        ))}
      </div>
      <p className="mt-1.5 text-[12px] leading-snug text-slate-400" aria-live="polite">
        <span className="sr-only">Seguridad de la contraseña: </span>
        <span className={`font-semibold ${color}`}>{texto}</span> · {consejo}
      </p>
    </div>
  )
}
