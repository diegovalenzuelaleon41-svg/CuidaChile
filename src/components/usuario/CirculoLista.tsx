import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { MoreVertical, Pencil, Phone, Plus, Search, Share2, Star, Trash2, X } from 'lucide-react'
import type { Contacto } from '../../store/usoSeguridad'

interface Props {
  contactos: Contacto[]
  onAgregar: () => void
  onCompartir: (c: Contacto) => void
  onEditar: (c: Contacto) => void
  onAlternarPrioritario: (id: string) => void
  onEliminar: (id: string) => void
}

type Filtro = 'todos' | 'prioritarios'

/** Desde cuántos contactos aparecen el buscador y el scroll interno con fade. */
const MUCHOS = 6

const RELACION: Record<string, string> = {
  familia: 'Familia',
  amigo: 'Amigo/a',
  pareja: 'Pareja',
  vecino: 'Vecino/a',
  otro: 'Otro',
}

const TRANSICION = 'transition-colors duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]'
const FOCO = 'outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#0F1626]'
const BOTON_ICONO = `flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${TRANSICION} ${FOCO}`

/** Sin tildes ni mayúsculas, para que "maria" encuentre a "María". */
const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * Círculo de confianza: contactos ilimitados, con un subconjunto de prioritarios que aparecen primero
 * al avisar a los contactos durante un SOS o una ruta (AvisarContactos). Oscuro según la guía
 * "deep dark": tarjeta #0F1626, texto #FFFFFF / #94A3B8, acento #60A5FA, estrella #FBBF24.
 *
 * Contraste sobre #0F1626: #FFFFFF 18,1:1 · #94A3B8 7:1 · #60A5FA 7,1:1 · #FBBF24 10,8:1 · #F87171 6,5:1.
 */
export default function CirculoLista({ contactos, onAgregar, onCompartir, onEditar, onAlternarPrioritario, onEliminar }: Props) {
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [busqueda, setBusqueda] = useState('')
  const [abierto, setAbierto] = useState<string | null>(null)
  const idBusqueda = useId()

  const total = contactos.length
  const nPrioritarios = contactos.filter((c) => c.prioritario).length
  const muchos = total > MUCHOS

  const { prioritarios, red } = useMemo(() => {
    const q = normalizar(busqueda.trim())
    const visibles = contactos
      .filter((c) => !q || normalizar(`${c.nombre} ${c.telefono} ${RELACION[c.relacion] ?? c.relacion}`).includes(q))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    return {
      prioritarios: visibles.filter((c) => c.prioritario),
      red: filtro === 'todos' ? visibles.filter((c) => !c.prioritario) : [],
    }
  }, [contactos, busqueda, filtro])

  const sinResultados = prioritarios.length === 0 && red.length === 0

  return (
    <section
      aria-labelledby="circulo-titulo"
      className="rounded-2xl border border-line bg-white p-5 dark:border-white/[0.08] dark:bg-[#0F1626]"
    >
      {/* Header: título + conteo, y Agregar a la derecha */}
      <div className="flex items-start justify-between gap-3">
        {/* El conteo baja a una segunda línea cuando no cabe junto al título (pantallas angostas) */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pt-2.5">
          <h2 id="circulo-titulo" className="text-base font-semibold text-heading dark:text-white">
            Círculo de confianza
          </h2>
          <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-xs font-medium text-muted dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#94A3B8]">
            {total} {total === 1 ? 'contacto' : 'contactos'}
          </span>
        </div>
        <button
          type="button"
          onClick={onAgregar}
          className={`-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-semibold text-brand-600 hover:bg-brand-50 dark:text-[#60A5FA] dark:hover:bg-[#60A5FA]/10 ${TRANSICION} ${FOCO}`}
        >
          <Plus size={16} strokeWidth={2.25} aria-hidden /> Agregar
        </button>
      </div>
      <p className="mt-1 text-[13px] leading-5 text-muted dark:text-[#94A3B8]">
        Agrega todos los contactos que quieras. Los prioritarios reciben alertas primero.
      </p>

      {total === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-line p-4 text-center text-[13px] leading-5 text-muted dark:border-white/[0.15] dark:text-[#94A3B8]">
          Aún no tienes contactos. Agrega a todas las personas de tu confianza y marca las prioritarias para alertas
          inmediatas.
        </p>
      ) : (
        <>
          {/* Filtro Todos | Prioritarios (n) */}
          <div role="group" aria-label="Filtrar contactos" className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-line bg-canvas p-1 dark:border-white/[0.08] dark:bg-white/[0.03]">
            {(['todos', 'prioritarios'] as const).map((f) => {
              const activo = filtro === f
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => setFiltro(f)}
                  className={`min-h-9 rounded-lg px-3 text-[13px] ${TRANSICION} ${FOCO} ${
                    activo
                      ? 'bg-white font-semibold text-heading shadow-sm dark:bg-white/[0.08] dark:text-white dark:shadow-none'
                      : 'font-medium text-muted hover:text-heading dark:text-[#94A3B8] dark:hover:text-white'
                  }`}
                >
                  {f === 'todos' ? 'Todos' : `Prioritarios (${nPrioritarios})`}
                </button>
              )
            })}
          </div>

          {/* Buscador: solo cuando la lista ya es larga */}
          {muchos && (
            <div className="relative mt-3">
              <label htmlFor={idBusqueda} className="sr-only">Buscar contacto</label>
              <Search size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted dark:text-[#94A3B8]" />
              <input
                id={idBusqueda}
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por nombre o teléfono"
                className={`h-11 w-full rounded-xl border border-line bg-canvas pl-9 pr-10 text-sm text-heading placeholder:text-faint dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-white dark:placeholder:text-[#64748B] ${TRANSICION} ${FOCO} focus-visible:ring-offset-0`}
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda('')}
                  aria-label="Borrar búsqueda"
                  className={`absolute right-1 top-1/2 h-9 w-9 -translate-y-1/2 ${BOTON_ICONO} text-muted hover:text-heading dark:text-[#94A3B8] dark:hover:text-white`}
                >
                  <X size={16} aria-hidden />
                </button>
              )}
            </div>
          )}

          {/* Lista: con muchos contactos, scroll interno con fade arriba y abajo */}
          <div
            className={
              muchos
                ? '-mx-1 mt-3 max-h-[26rem] overflow-y-auto px-1 py-3 [mask-image:linear-gradient(to_bottom,transparent,black_16px,black_calc(100%-16px),transparent)]'
                : 'mt-4'
            }
          >
            {sinResultados ? (
              <p className="py-6 text-center text-[13px] text-muted dark:text-[#94A3B8]">
                {busqueda.trim()
                  ? `Sin resultados para «${busqueda.trim()}».`
                  : 'Aún no tienes prioritarios. Toca la estrella de un contacto para marcarlo.'}
              </p>
            ) : (
              <div className="flex flex-col gap-5">
                {prioritarios.length > 0 && (
                  <Seccion titulo="Prioritarios" cantidad={prioritarios.length}>
                    {prioritarios.map((c) => (
                      <Fila key={c.id} c={c} abierto={abierto === c.id} onAbrir={setAbierto}
                        onCompartir={onCompartir} onEditar={onEditar} onAlternarPrioritario={onAlternarPrioritario} onEliminar={onEliminar} />
                    ))}
                  </Seccion>
                )}
                {red.length > 0 && (
                  <Seccion titulo="Red de confianza" cantidad={red.length}>
                    {red.map((c) => (
                      <Fila key={c.id} c={c} abierto={abierto === c.id} onAbrir={setAbierto}
                        onCompartir={onCompartir} onEditar={onEditar} onAlternarPrioritario={onAlternarPrioritario} onEliminar={onEliminar} />
                    ))}
                  </Seccion>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function Seccion({ titulo, cantidad, children }: { titulo: string; cantidad: number; children: ReactNode }) {
  const id = useId()
  return (
    <div>
      <h3 id={id} className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted dark:text-[#94A3B8]">
        {titulo === 'Prioritarios' && <Star size={12} aria-hidden className="fill-[#D97706] text-[#D97706] dark:fill-[#FBBF24] dark:text-[#FBBF24]" />}
        {titulo} <span className="font-medium normal-case tracking-normal">· {cantidad}</span>
      </h3>
      <ul aria-labelledby={id} className="flex flex-col gap-2">{children}</ul>
    </div>
  )
}

interface FilaProps {
  c: Contacto
  abierto: boolean
  onAbrir: (id: string | null) => void
  onCompartir: (c: Contacto) => void
  onEditar: (c: Contacto) => void
  onAlternarPrioritario: (id: string) => void
  onEliminar: (id: string) => void
}

function Fila({ c, abierto, onAbrir, onCompartir, onEditar, onAlternarPrioritario, onEliminar }: FilaProps) {
  const [confirmar, setConfirmar] = useState(false)
  const idAcciones = useId()
  const prioritario = !!c.prioritario
  const relacion = RELACION[c.relacion] ?? c.relacion

  function cerrar() {
    onAbrir(null)
    setConfirmar(false)
  }

  function teclas(e: KeyboardEvent) {
    if (e.key === 'Escape' && abierto) cerrar()
  }

  const accion = `inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-medium ${TRANSICION} ${FOCO}`

  return (
    <li
      onKeyDown={teclas}
      className={`rounded-xl border ${TRANSICION} ${
        prioritario
          ? 'border-amber-500/30 bg-amber-50/60 dark:border-[#FBBF24]/25 dark:bg-[#FBBF24]/[0.05]'
          : 'border-line dark:border-white/[0.08]'
      }`}
    >
      <div className="flex items-center gap-2 p-3 pr-1.5">
        <span
          aria-hidden
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
            prioritario
              ? 'bg-amber-100 text-amber-700 ring-1 ring-amber-500/40 dark:bg-[#FBBF24]/15 dark:text-[#FBBF24] dark:ring-[#FBBF24]/40'
              : 'bg-brand-50 text-brand-600 dark:bg-[#60A5FA]/10 dark:text-[#60A5FA]'
          }`}
        >
          {c.nombre.charAt(0).toUpperCase()}
        </span>

        {/* El nombre tiene la línea entera; la etiqueta "Prioritario" va junto al parentesco */}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-heading dark:text-white">{c.nombre}</p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted dark:text-[#94A3B8]">
            {prioritario && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/10 px-1.5 py-px text-[11px] font-semibold text-amber-700 dark:bg-[#FBBF24]/10 dark:text-[#FBBF24]">
                <Star size={10} aria-hidden className="fill-current" /> Prioritario
              </span>
            )}
            <span className="truncate">{relacion} · {c.telefono}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => onAlternarPrioritario(c.id)}
          aria-pressed={prioritario}
          aria-label={prioritario ? `Quitar a ${c.nombre} de prioritarios` : `Marcar a ${c.nombre} como prioritario`}
          className={`${BOTON_ICONO} ${
            prioritario
              ? 'text-[#D97706] hover:bg-amber-500/10 dark:text-[#FBBF24] dark:hover:bg-[#FBBF24]/10'
              : 'text-muted hover:bg-canvas hover:text-heading dark:text-[#94A3B8] dark:hover:bg-white/[0.06] dark:hover:text-[#FBBF24]'
          }`}
        >
          <Star size={18} aria-hidden className={prioritario ? 'fill-current' : ''} />
        </button>
        <button
          type="button"
          onClick={() => (abierto ? cerrar() : onAbrir(c.id))}
          aria-expanded={abierto}
          aria-controls={idAcciones}
          aria-label={`Más acciones para ${c.nombre}`}
          className={`${BOTON_ICONO} text-muted hover:bg-canvas hover:text-heading dark:text-[#94A3B8] dark:hover:bg-white/[0.06] dark:hover:text-white ${
            abierto ? 'bg-canvas text-heading dark:bg-white/[0.06] dark:text-white' : ''
          }`}
        >
          <MoreVertical size={18} aria-hidden />
        </button>
      </div>

      {/* Acciones de la fila: se despliegan dentro de la tarjeta (no un menú flotante que el scroll recorte) */}
      {abierto && (
        <div id={idAcciones} className="grid grid-cols-2 gap-1 border-t border-line p-1.5 dark:border-white/[0.08]">
          {confirmar ? (
            <>
              <button type="button" onClick={() => setConfirmar(false)}
                className={`${accion} text-muted hover:bg-canvas dark:text-[#94A3B8] dark:hover:bg-white/[0.06]`}>
                Cancelar
              </button>
              <button type="button" onClick={() => { onEliminar(c.id); cerrar() }} autoFocus
                className={`${accion} bg-red-500/10 font-semibold text-red-600 hover:bg-red-500/15 dark:text-[#F87171]`}>
                <Trash2 size={15} aria-hidden /> Eliminar a {c.nombre.split(' ')[0]}
              </button>
            </>
          ) : (
            <>
              <a href={`tel:${c.telefono}`} onClick={cerrar}
                className={`${accion} text-brand-600 hover:bg-brand-50 dark:text-[#60A5FA] dark:hover:bg-[#60A5FA]/10`}>
                <Phone size={15} aria-hidden /> Llamar
              </a>
              <button type="button" onClick={() => { onCompartir(c); cerrar() }}
                className={`${accion} text-heading hover:bg-canvas dark:text-white dark:hover:bg-white/[0.06]`}>
                <Share2 size={15} aria-hidden /> Ubicación
              </button>
              <button type="button" onClick={() => { onEditar(c); cerrar() }}
                className={`${accion} text-heading hover:bg-canvas dark:text-white dark:hover:bg-white/[0.06]`}>
                <Pencil size={15} aria-hidden /> Editar
              </button>
              <button type="button" onClick={() => setConfirmar(true)}
                className={`${accion} text-red-600 hover:bg-red-500/10 dark:text-[#F87171]`}>
                <Trash2 size={15} aria-hidden /> Eliminar
              </button>
            </>
          )}
        </div>
      )}
    </li>
  )
}
