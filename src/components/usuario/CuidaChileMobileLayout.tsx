import type { ReactNode, Ref } from 'react'

interface Props {
  /** Fondo de alerta (SOS abierto) en vez del fondo normal. */
  alertaActiva: boolean
  header: ReactNode
  /** Mapa a pantalla completa (sus marcadores viven dentro de su propio contexto de apilado). */
  mapa: ReactNode
  /** false en Red / Actividad / Perfil: solo se ve `hoja` sobre el mapa. */
  mostrarControles: boolean
  /** Buscador, chips y avisos. En md+ es el panel lateral. */
  superior: ReactNode
  refSuperior: Ref<HTMLDivElement>
  /** Pin fijo al centro del mapa (elegir destino o ubicar un reporte). */
  pinCentral?: ReactNode
  /** Reportar (izquierda) y recentrar (derecha), siempre por encima del dock. */
  controles: ReactNode
  /** Tarjeta del lugar, navegación y panel SOS. */
  dock: ReactNode
  refDock: Ref<HTMLDivElement>
  /** Contenido de las otras pestañas y chat, por encima del mapa. */
  hoja?: ReactNode
  nav: ReactNode
  /** Modales y avisos (z-50 o más). */
  children?: ReactNode
}

/**
 * Esqueleto del dashboard, mobile-first. Todo está en flujo flex, nada con coordenadas fijas:
 *
 *   header            z-20  ~53 px + safe-area superior
 *   main (mapa z-0)
 *     ├ superior      z-20  buscador + chips
 *     ├ (mapa libre)
 *     └ controles + dock  z-30  crecen hacia arriba, nunca sobre la barra de navegación
 *   nav               z-20  64 px + safe-area inferior
 *   modales           z-50+
 *
 * md (768 px): `superior` pasa a panel lateral de 320 px y el dock queda en el área libre del mapa.
 * lg (1024 px): panel de 372 px.
 *
 * `refSuperior` y `refDock` miden lo que la interfaz tapa del mapa: ver useCamaraVisible.
 */
export default function CuidaChileMobileLayout({
  alertaActiva, header, mapa, mostrarControles, superior, refSuperior, pinCentral, controles, dock, refDock, hoja, nav, children,
}: Props) {
  return (
    <div
      className={`flex h-[100dvh] w-full flex-col overflow-hidden ${alertaActiva ? 'bg-[#FEF2F2]' : 'bg-canvas dark:bg-[#070D19]'}`}
    >
      {header}

      {/* min-h-0 es obligatorio: sin él el canvas de MapLibre puede quedar con altura 0.
          Los estilos inline duplican lo crítico por si faltara alguna clase de Tailwind. */}
      <main
        className="relative min-h-0 w-full flex-1 overflow-hidden"
        style={{ flex: '1 1 0%', minHeight: 0, minWidth: 0, position: 'relative', overflow: 'hidden', width: '100%' }}
      >
        {mapa}

        {mostrarControles && (
          // Sin z-index propio: así cada zona se apila con el suyo (z-20 / z-30).
          <div className="pointer-events-none absolute inset-0 flex flex-col md:block">
            <div
              ref={refSuperior}
              className="relative z-20 flex shrink-0 flex-col items-stretch gap-2 px-3 pt-2 sm:items-start md:pointer-events-auto md:absolute md:left-4 md:top-4 md:max-h-[calc(100%-2rem)] md:w-80 md:items-stretch md:gap-3 md:overflow-y-auto md:overscroll-contain md:rounded-[20px] md:border md:border-white/[0.08] md:bg-[rgba(11,17,29,0.88)] md:p-3 md:shadow-[0_16px_40px_rgba(0,0,0,0.4)] md:backdrop-blur-xl md:scrollbar-hide lg:left-5 lg:top-5 lg:max-h-[calc(100%-2.5rem)] lg:w-[372px]"
            >
              {superior}
            </div>

            {pinCentral}

            <div className="relative z-30 flex min-h-0 flex-1 flex-col items-stretch justify-end gap-2 px-3 pb-2 pt-2 md:absolute md:inset-auto md:bottom-4 md:left-[22rem] md:right-4 md:gap-3 md:p-0 lg:bottom-5 lg:left-[calc(372px+2.5rem)] lg:right-5">
              {controles}
              <div ref={refDock} className="flex min-h-0 flex-col justify-end gap-2 md:gap-3">
                {dock}
              </div>
            </div>
          </div>
        )}

        {hoja}
      </main>

      {nav}
      {children}
    </div>
  )
}
