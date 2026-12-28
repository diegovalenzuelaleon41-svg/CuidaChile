import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { celularE164, digitosTelefono } from '../../lib/telefono'

/** Guarda el celular en perfil. Devuelve un mensaje de error o null. */
export async function guardarTelefono(uid: string, e164: string): Promise<string | null> {
  const { data, error } = await supabase.from('perfil').update({ telefono: e164 }).eq('id', uid).select('id')
  if (error) console.error('[perfil] no se pudo guardar el teléfono:', error.code)
  if (error?.code === '22023') return 'Ese número no es válido.'
  return error || !data?.length ? 'No pudimos guardar tu teléfono. Revisa tu conexión e intenta de nuevo.' : null
}

/** Campo de celular chileno: el +56 9 es fijo y se escriben 8 dígitos. */
export function CampoCelular({ id, digitos, onDigitos, error }: {
  id: string
  digitos: string
  onDigitos: (d: string) => void
  error?: string | null
}) {
  return (
    <div>
      <label className="label-cuida mb-2 block" htmlFor={id}>Tu celular</label>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center px-3 text-[16px] text-muted dark:text-slate-300" aria-hidden>+56 9</span>
        <input
          id={id} type="tel" inputMode="numeric" autoComplete="tel" placeholder="1234 5678"
          value={digitos} onChange={(e) => onDigitos(digitosTelefono(e.target.value))}
          aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
          className="input-cuida !h-12 !pl-[68px] !text-[16px] tabular-nums"
        />
      </div>
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-[13px] text-sos dark:text-red-300">{error}</p>}
    </div>
  )
}

interface Props {
  uid: string
  actual: string | null
  /** La central lo pidió durante un caso. */
  pedido?: boolean
  onGuardado: (telefono: string) => void
  onCerrar: () => void
}

export function ModalTelefono({ uid, actual, pedido = false, onGuardado, onCerrar }: Props) {
  const [digitos, setDigitos] = useState(() => digitosTelefono(actual ?? ''))
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const formRef = useRef<HTMLFormElement | null>(null)
  const cerrarRef = useRef(onCerrar)
  useEffect(() => {
    cerrarRef.current = onCerrar
  })
  useEffect(() => {
    formRef.current?.querySelector('input')?.focus()
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && cerrarRef.current()
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  async function guardar(e: FormEvent) {
    e.preventDefault()
    const tel = celularE164(digitos)
    if (!tel) {
      setError('Deben ser 8 dígitos después del 9.')
      return
    }
    setGuardando(true)
    const err = await guardarTelefono(uid, tel)
    setGuardando(false)
    if (err) setError(err)
    else onGuardado(tel)
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-4 sm:items-center" onClick={onCerrar}>
      <form ref={formRef} noValidate onSubmit={guardar} onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-labelledby="tel-titulo" className="card w-full max-w-[440px] p-6">
        <h3 id="tel-titulo" className="text-[18px] font-bold text-heading dark:text-white">
          {actual ? 'Cambiar tu teléfono' : 'Agrega tu teléfono'}
        </h3>
        <p className="mb-4 mt-1.5 text-[14px] leading-relaxed text-muted dark:text-slate-300">
          {pedido ? 'El operador lo necesita para llamarte. ' : 'Si pides ayuda, la central podrá llamarte. '}
          Solo lo ve el operador que atiende tu caso.
        </p>
        <CampoCelular id="tel-perfil" digitos={digitos} error={error} onDigitos={(d) => { setDigitos(d); setError(null) }} />
        <div className="mt-6 flex gap-3">
          <button type="button" onClick={onCerrar} className="btn-secondary min-h-11 flex-1 text-[14px]">{actual || pedido ? 'Cancelar' : 'Ahora no'}</button>
          <button type="submit" disabled={guardando} className="btn-primary flex min-h-11 flex-1 items-center justify-center gap-2 text-[14px] disabled:opacity-60">
            {guardando && <Loader2 size={16} className="animate-spin" />} Guardar
          </button>
        </div>
      </form>
    </div>
  )
}
