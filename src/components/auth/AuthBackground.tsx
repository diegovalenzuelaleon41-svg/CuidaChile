import HeroBackdrop from '../HeroBackdrop'
import PlanetaHolografico from '../PlanetaHolografico'

/**
 * Fondo de las pantallas de cuenta (login y registro): noche #050B14, constelación azul/cian y el
 * horizonte luminoso de un planeta abajo. Decorativo. El padre debe ser `relative overflow-hidden`.
 * En el teléfono va más tenue y con menos nodos (la constelación escala con el área de la pantalla).
 */
export default function AuthBackground() {
  return (
    <div className="pointer-events-none absolute inset-0 opacity-80 sm:opacity-100" aria-hidden>
      <HeroBackdrop horizonte={false} />
      <PlanetaHolografico className="h-[26vh] max-h-[440px] sm:h-[40vh]" />
    </div>
  )
}
