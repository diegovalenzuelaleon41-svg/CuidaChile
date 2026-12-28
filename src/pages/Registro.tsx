import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  AlertCircle, ArrowLeft, ArrowRight, Check, ChevronDown, Eye, EyeOff, Loader2, Lock, Mail, MailCheck, MapPin, ShieldCheck, User,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../lib/supabase'
import { COMUNAS_SANTIAGO } from '../lib/comunas'
import { TERMINOS_PENDIENTES_KEY, TERMINOS_VERSION } from '../lib/terminos'
import Logo from '../components/Logo'
import AuthBackground from '../components/auth/AuthBackground'
import FuerzaContrasena from '../components/auth/FuerzaContrasena'
import IconoGoogle from '../components/auth/IconoGoogle'
import { BOTON_PRINCIPAL } from '../components/auth/estilos'

type Campo = 'nombre' | 'telefono' | 'comuna' | 'email' | 'password' | 'confirmPassword' | 'terminos'
type Errores = Partial<Record<Campo, string>>

/** Orden en pantalla: al enviar, el foco va al primero con error. */
const ORDEN: Campo[] = ['nombre', 'telefono', 'comuna', 'email', 'password', 'confirmPassword', 'terminos']
const ERROR_TERMINOS = 'Debes aceptar los términos y la política de privacidad para crear tu cuenta.'

// 16 px en el teléfono: con menos, iOS hace zoom al enfocar.
const CAMPO =
  'input-oscuro h-12 w-full min-w-0 rounded-xl border bg-white/[0.03] text-[16px] text-white caret-cyan-400 placeholder:text-slate-500 transition-[border-color,box-shadow,background-color] duration-200 focus:outline-none focus:ring-2 sm:text-[14px]'
const CAMPO_OK = 'border-white/10 hover:border-white/20 focus:border-cyan-400/60 focus:ring-cyan-400/20'
const CAMPO_ERROR = 'border-red-400/60 focus:border-red-400 focus:ring-red-400/20'
const ICONO = 'pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400'
const ENLACE =
  'font-medium text-[#22D3EE] underline-offset-4 hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400'

/**
 * Los 8 dígitos que siguen al +56 9. Acepta que peguen o autocompleten el número completo
 * ("+56 9 1234 5678", "912345678").
 */
function digitosTelefono(texto: string) {
  let d = texto.replace(/\D/g, '')
  if (d.length > 8) d = d.replace(/^(00)?56/, '')
  if (d.length > 8) d = d.replace(/^9/, '')
  return d.slice(0, 8)
}

export default function Registro() {
  const { session, signUp, user } = useAuth()
  const navigate = useNavigate()
  const formRef = useRef<HTMLFormElement | null>(null)
  const [nombre, setNombre] = useState('')
  /** Solo los 8 dígitos; el +56 9 es fijo. */
  const [telefono, setTelefono] = useState('')
  const [comuna, setComuna] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [acepta, setAcepta] = useState(false)
  const [errores, setErrores] = useState<Errores>({})
  const [error, setError] = useState<string | null>(null)
  /** Correo al que se envió la confirmación: reemplaza el formulario. */
  const [enviadoA, setEnviadoA] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Ya autenticado: /auth/callback consulta perfil.rol y redirige a su panel.
  if (session) return <Navigate to="/auth/callback" replace />

  /** Al corregir un campo, su error desaparece. */
  function limpiar(campo: Campo) {
    setErrores((e) => (e[campo] ? { ...e, [campo]: undefined } : e))
  }

  function mostrarErrores(e: Errores) {
    setErrores(e)
    const primero = ORDEN.find((c) => e[c])
    if (primero) formRef.current?.querySelector<HTMLElement>(`#${primero}`)?.focus()
    return !!primero
  }

  function validar(): Errores {
    const e: Errores = {}
    if (!nombre.trim()) e.nombre = 'Escribe tu nombre.'
    if (telefono && telefono.length !== 8) e.telefono = 'Deben ser 8 dígitos después del 9.'
    if (!comuna) e.comuna = 'Elige tu comuna.'
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) e.email = 'Escribe un correo válido, como nombre@correo.com.'
    if (password.length < 8) e.password = 'Usa al menos 8 caracteres.'
    if (!confirmPassword) e.confirmPassword = 'Repite tu contraseña.'
    else if (password !== confirmPassword) e.confirmPassword = 'Las contraseñas no coinciden.'
    if (!acepta) e.terminos = ERROR_TERMINOS
    return e
  }

  async function handleGoogleSignUp() {
    setError(null)
    if (!acepta) {
      mostrarErrores({ terminos: ERROR_TERMINOS })
      return
    }
    // El consentimiento se registra en perfil al volver a /auth/callback
    // (sessionStorage sobrevive al redirect de OAuth en la misma pestaña).
    try {
      sessionStorage.setItem(TERMINOS_PENDIENTES_KEY, TERMINOS_VERSION)
    } catch {
      // Sin storage no se registra el consentimiento, pero no bloquea el registro
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    })
    if (error) {
      console.error(error)
      setError('No se pudo registrar con Google. Intenta de nuevo.')
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (mostrarErrores(validar())) return
    setBusy(true)
    const { error: err, needsConfirmation } = await signUp(email.trim(), password, nombre.trim())
    if (err) {
      setError(err)
      setBusy(false)
      return
    }
    // Completar perfil (telefono, comuna en direccion, consentimiento).
    // El trigger crea la fila; aquí la actualizamos si ya hay sesión.
    try {
      const { data } = await supabase.auth.getSession()
      const uid = data.session?.user?.id ?? user?.id
      if (uid) {
        await supabase.from('perfil').update({
          telefono: telefono ? `+569${telefono}` : null,
          direccion: comuna || null,
          terminos_version: TERMINOS_VERSION,
          terminos_aceptado_en: new Date().toISOString(),
        }).eq('id', uid)
      }
    } catch {
      // No bloquea el registro si el perfil aún no es escribible
    }
    setBusy(false)
    if (needsConfirmation) setEnviadoA(email.trim())
    else navigate('/auth/callback', { replace: true })
  }

  return (
    // Alto fijo a la pantalla: si el formulario no cabe se desplaza dentro de la tarjeta, y el enlace
    // de abajo queda siempre a la vista. Así hay un solo scroll, no dos.
    <main className="relative flex h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[#050B14] px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] selection:bg-cyan-400/30 selection:text-white sm:px-6 sm:pt-6">
      <AuthBackground />

      <Link
        to="/"
        className="group absolute left-6 top-6 z-10 hidden min-h-11 items-center gap-2 rounded-lg px-2 text-[14px] font-medium text-slate-400 transition-colors duration-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/60 lg:inline-flex"
      >
        <ArrowLeft size={18} className="transition-transform duration-200 group-hover:-translate-x-0.5" />
        Volver al inicio
      </Link>

      <div className="scroll-fino relative z-10 min-h-0 w-full max-w-[440px] overflow-y-auto overscroll-contain scroll-smooth rounded-3xl border border-white/10 bg-[#0B1220]/75 p-5 shadow-2xl shadow-cyan-950/40 backdrop-blur-xl motion-reduce:scroll-auto sm:p-7">
        <div className="relative flex flex-col items-center text-center">
          {/* Halo detrás del isotipo */}
          <span
            className="pointer-events-none absolute -top-10 h-36 w-64 rounded-full bg-[radial-gradient(closest-side,rgba(34,211,238,0.22),rgba(37,99,235,0.14)_55%,transparent)]"
            aria-hidden
          />
          <span className="relative">
            <Logo size={44} textoClaro textoClase="text-2xl" />
          </span>
          <h1 className="relative mt-4 text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">
            {enviadoA ? 'Revisa tu correo' : 'Crea tu cuenta'}
          </h1>
          {!enviadoA && (
            <p className="mt-2 max-w-[320px] text-balance text-[15px] leading-relaxed text-[#94A3B8]">
              Empieza a cuidarte y mantén conectada a tu red de confianza.
            </p>
          )}
        </div>

        {enviadoA ? (
          <div role="status" className="mt-6 flex flex-col items-center gap-4 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300" aria-hidden>
              <MailCheck size={28} />
            </span>
            <p className="text-[15px] leading-relaxed text-slate-300">
              Enviamos un enlace de confirmación a <strong className="break-all font-semibold text-white">{enviadoA}</strong>. Ábrelo para
              activar tu cuenta. Si no lo ves, revisa el correo no deseado.
            </p>
          </div>
        ) : (
          <>
            <form ref={formRef} onSubmit={onSubmit} className="mt-6 flex flex-col gap-4 sm:gap-3.5" noValidate>
              <CampoTexto
                id="nombre" etiqueta="Nombre completo" Icono={User} autoComplete="name" placeholder="Tu nombre completo"
                valor={nombre} error={errores.nombre}
                onCambio={(v) => { setNombre(v); limpiar('nombre') }}
              />

              {/* Una columna en el teléfono. En sm+ la comuna es más ancha para que su texto entre completo. */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,146px)_minmax(0,1fr)] sm:gap-3">
                <Grupo id="telefono" etiqueta="Teléfono" opcional error={errores.telefono}>
                  <span
                    className="pointer-events-none absolute inset-y-0 left-0 flex items-center border-r border-white/10 px-3 text-[16px] text-slate-300 sm:px-2 sm:text-[14px]"
                    aria-hidden
                  >
                    +56 9
                  </span>
                  <input
                    id="telefono" type="tel" inputMode="numeric" autoComplete="tel"
                    aria-label="Teléfono celular, 8 dígitos después de +56 9 (opcional)"
                    aria-invalid={!!errores.telefono} aria-describedby={errores.telefono ? 'telefono-error' : undefined}
                    value={telefono} placeholder="1234 5678"
                    onChange={(e) => { setTelefono(digitosTelefono(e.target.value)); limpiar('telefono') }}
                    className={`${CAMPO} ${errores.telefono ? CAMPO_ERROR : CAMPO_OK} pl-[78px] pr-2 sm:pl-[62px] sm:pr-1.5`}
                  />
                </Grupo>

                <Grupo id="comuna" etiqueta="Comuna" error={errores.comuna}>
                  <MapPin size={17} className={`${ICONO} sm:left-3`} aria-hidden />
                  <select
                    id="comuna" required autoComplete="address-level2" value={comuna}
                    aria-invalid={!!errores.comuna} aria-describedby={errores.comuna ? 'comuna-error' : undefined}
                    onChange={(e) => { setComuna(e.target.value); limpiar('comuna') }}
                    className={`${CAMPO} ${errores.comuna ? CAMPO_ERROR : CAMPO_OK} cursor-pointer appearance-none truncate pl-10 pr-9 sm:pl-9 sm:pr-8 [color-scheme:dark] ${comuna ? '' : '!text-slate-400'}`}
                  >
                    <option value="" className="bg-[#0B1220] text-slate-400">Selecciona tu comuna</option>
                    {COMUNAS_SANTIAGO.map((c) => <option key={c} value={c} className="bg-[#0B1220] text-white">{c}</option>)}
                  </select>
                  <ChevronDown size={17} className="pointer-events-none absolute right-3 sm:right-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                </Grupo>
              </div>

              <CampoTexto
                id="email" etiqueta="Correo electrónico" Icono={Mail} type="email" autoComplete="email" placeholder="ejemplo@correo.com"
                valor={email} error={errores.email}
                onCambio={(v) => { setEmail(v); limpiar('email') }}
              />

              <CampoClave
                id="password" etiqueta="Contraseña" placeholder="Mínimo 8 caracteres" valor={password} error={errores.password}
                onCambio={(v) => { setPassword(v); limpiar('password') }}
                pie={<FuerzaContrasena clave={password} />}
              />

              <CampoClave
                id="confirmPassword" etiqueta="Confirmar contraseña" placeholder="Repite tu contraseña" valor={confirmPassword}
                error={errores.confirmPassword ?? (confirmPassword && !password.startsWith(confirmPassword) ? 'Las contraseñas no coinciden.' : undefined)}
                onCambio={(v) => { setConfirmPassword(v); limpiar('confirmPassword') }}
              />

              <div>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-[13px] leading-relaxed text-slate-300">
                  <span className="relative mt-px flex h-5 w-5 shrink-0">
                    <input
                      id="terminos" type="checkbox" required checked={acepta}
                      aria-invalid={!!errores.terminos} aria-describedby={errores.terminos ? 'terminos-error' : undefined}
                      onChange={(e) => { setAcepta(e.target.checked); limpiar('terminos') }}
                      className={`peer h-5 w-5 cursor-pointer appearance-none rounded-md border bg-white/[0.03] transition-colors duration-200 checked:border-cyan-400 checked:bg-cyan-400/15 hover:border-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1220] ${errores.terminos ? 'border-red-400/70' : 'border-white/20'}`}
                    />
                    <Check
                      size={14} strokeWidth={3} aria-hidden
                      className="pointer-events-none absolute left-[3px] top-[3px] scale-50 text-cyan-300 opacity-0 transition duration-150 peer-checked:scale-100 peer-checked:opacity-100"
                    />
                  </span>
                  <span>
                    Acepto los <a href="/terminos" target="_blank" rel="noopener" className={ENLACE}>términos</a> y la{' '}
                    <a href="/privacidad" target="_blank" rel="noopener" className={ENLACE}>política de privacidad</a> (Ley 19.628 y 21.719)
                  </span>
                </label>
                <MensajeError id="terminos-error" texto={errores.terminos} />
              </div>

              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-3 text-[14px] text-red-300">
                  <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden /> {error}
                </div>
              )}

              <button type="submit" disabled={busy} aria-busy={busy} className={BOTON_PRINCIPAL}>
                {busy ? <><Loader2 size={17} className="animate-spin" /> Creando cuenta…</> : <>Crear cuenta <ArrowRight size={18} aria-hidden /></>}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-gradient-to-r from-transparent via-white/10 to-white/10" />
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">O regístrate con</span>
              <span className="h-px flex-1 bg-gradient-to-l from-transparent via-white/10 to-white/10" />
            </div>

            <button
              type="button"
              onClick={handleGoogleSignUp}
              className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] text-[15px] font-medium text-white transition-colors duration-200 hover:bg-white/[0.06] active:bg-white/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <IconoGoogle /> Registrarse con Google
            </button>
          </>
        )}

        <p className="mt-5 flex items-center justify-center gap-1.5 text-[13px] text-[#94A3B8]">
          <ShieldCheck size={16} aria-hidden /> Conexión segura · Datos protegidos
        </p>
      </div>

      <p className="relative z-10 mt-1 shrink-0 text-center text-[15px] text-slate-300">
        ¿Ya tienes una cuenta?{' '}
        <Link to="/login" className={`${ENLACE} inline-flex min-h-11 items-center !font-semibold`}>Inicia sesión</Link>
      </p>
    </main>
  )
}

/* ── Campos ────────────────────────────────────────────────────────── */

function MensajeError({ id, texto }: { id: string; texto?: string }) {
  if (!texto) return null
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-[12px] leading-snug text-red-300">
      <AlertCircle size={14} className="mt-px shrink-0" aria-hidden /> {texto}
    </p>
  )
}

/** Etiqueta + control + error. Los íconos y botones van absolutos dentro del control. */
function Grupo({ id, etiqueta, opcional = false, error, pie, children }: {
  id: string
  etiqueta: string
  opcional?: boolean
  error?: string
  pie?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-slate-200">
        {etiqueta}
        {opcional && <span className="font-normal text-slate-400"> (opcional)</span>}
      </label>
      <div className="relative">{children}</div>
      {pie}
      <MensajeError id={`${id}-error`} texto={error} />
    </div>
  )
}

interface CampoProps {
  id: Campo
  etiqueta: string
  valor: string
  error?: string
  placeholder: string
  onCambio: (v: string) => void
}

function CampoTexto({ id, etiqueta, valor, error, placeholder, onCambio, Icono, type = 'text', autoComplete }: CampoProps & {
  Icono: LucideIcon
  type?: 'text' | 'email'
  autoComplete: string
}) {
  return (
    <Grupo id={id} etiqueta={etiqueta} error={error}>
      <Icono size={17} className={ICONO} aria-hidden />
      <input
        id={id} type={type} required autoComplete={autoComplete} value={valor} placeholder={placeholder}
        aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onCambio(e.target.value)}
        className={`${CAMPO} ${error ? CAMPO_ERROR : CAMPO_OK} pl-10 pr-3.5`}
      />
    </Grupo>
  )
}

function CampoClave({ id, etiqueta, valor, error, placeholder, onCambio, pie }: CampoProps & { pie?: ReactNode }) {
  const [visible, setVisible] = useState(false)
  return (
    <Grupo id={id} etiqueta={etiqueta} error={error} pie={pie}>
      <Lock size={17} className={ICONO} aria-hidden />
      <input
        id={id} type={visible ? 'text' : 'password'} required minLength={8} autoComplete="new-password" value={valor} placeholder={placeholder}
        aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onCambio(e.target.value)}
        className={`${CAMPO} ${error ? CAMPO_ERROR : CAMPO_OK} pl-10 pr-12`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={`${visible ? 'Ocultar' : 'Mostrar'}: ${etiqueta.toLowerCase()}`}
        className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors duration-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
      >
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </Grupo>
  )
}
