import { Home, Users, History, User } from 'lucide-react'

export type TabId = 'inicio' | 'red' | 'actividad' | 'perfil'

interface Props {
  tab: TabId
  onTab: (t: TabId) => void
}

const TABS: { id: TabId; label: string; icon: typeof Home }[] = [
  { id: 'inicio', label: 'Inicio', icon: Home },
  { id: 'red', label: 'Red', icon: Users },
  { id: 'actividad', label: 'Actividad', icon: History },
  { id: 'perfil', label: 'Perfil', icon: User },
]

/** Curva y duración de todas las transiciones de la barra. */
const TRANSICION = 'duration-[250ms] ease-[cubic-bezier(0.4,0,0.2,1)]'

/**
 * Barra inferior "deep dark minimal": vidrio oscuro con borde hairline arriba, 4 columnas iguales de 68 px.
 * El activo se marca con una píldora sutil detrás del ícono y un micro-indicador de 16×2 px abajo.
 * Píldora e indicador existen en todas las pestañas y solo cambian opacidad y escala, para que el cambio
 * de pestaña se anime sin mover el layout.
 *
 * Contraste (WCAG AA) sobre #0B0F19: inactivo #8B95A7 6,3:1, activo #FFFFFF 19:1, ícono #60A5FA 7,5:1
 * (6,1:1 sobre la píldora). Tema claro sobre blanco: inactivo #64748B 4,8:1, activo #0F172A 17,9:1.
 */
export default function BottomNav({ tab, onTab }: Props) {
  return (
    <nav
      aria-label="Navegación principal"
      className="relative z-50 shrink-0 border-t border-black/[0.06] bg-white/[0.92] pb-[env(safe-area-inset-bottom)] backdrop-blur-[14px] dark:border-white/[0.07] dark:bg-[#0B0F19]/[0.92]"
    >
      <div className="grid grid-cols-4">
        {TABS.map((t) => {
          const activo = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onTab(t.id)}
              aria-label={t.label}
              aria-current={activo ? 'page' : undefined}
              className={`group relative flex h-[68px] min-h-12 flex-col items-center justify-center gap-1 outline-none [-webkit-tap-highlight-color:transparent] transition-transform ${TRANSICION} active:scale-[0.94] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#60A5FA]`}
            >
              {/* Píldora del ícono: solo visible en la pestaña activa */}
              <span className="relative flex h-8 w-14 items-center justify-center">
                <span
                  aria-hidden
                  className={`absolute inset-0 rounded-full bg-blue-500/10 ring-1 ring-inset ring-blue-500/20 transition-[opacity,transform] ${TRANSICION} dark:bg-[rgba(59,130,246,0.16)] dark:ring-[rgba(96,165,250,0.25)] ${
                    activo ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
                  }`}
                />
                <t.icon
                  size={22}
                  strokeWidth={1.8}
                  aria-hidden
                  className={`relative transition-colors ${TRANSICION} ${
                    activo
                      ? 'text-[#2563EB] dark:text-[#60A5FA]'
                      : 'text-[#64748B] group-hover:text-[#334155] dark:text-[#8B95A7] dark:group-hover:text-[#CBD5E1]'
                  }`}
                />
              </span>

              <span
                className={`text-[11px] leading-[14px] transition-colors ${TRANSICION} ${
                  activo
                    ? 'font-semibold text-[#0F172A] dark:text-white'
                    : 'font-medium text-[#64748B] group-hover:text-[#334155] dark:text-[#8B95A7] dark:group-hover:text-[#CBD5E1]'
                }`}
              >
                {t.label}
              </span>

              {/* Micro-indicador inferior de 16×2 px */}
              <span
                aria-hidden
                className={`absolute bottom-1 left-1/2 h-0.5 w-4 -translate-x-1/2 rounded-full bg-[#2563EB] transition-[opacity,transform] ${TRANSICION} dark:bg-[#60A5FA] dark:shadow-[0_0_6px_rgba(96,165,250,0.6)] ${
                  activo ? 'scale-x-100 opacity-100' : 'scale-x-0 opacity-0'
                }`}
              />
            </button>
          )
        })}
      </div>
    </nav>
  )
}
