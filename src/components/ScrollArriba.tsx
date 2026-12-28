import { useLayoutEffect } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * Cada página nueva empieza desde arriba (el router conserva el scroll de la anterior).
 * Con "atrás" no hace nada: el navegador devuelve a la persona donde estaba.
 */
export default function ScrollArriba() {
  const { pathname, hash } = useLocation()
  const tipo = useNavigationType()
  useLayoutEffect(() => {
    if (tipo !== 'POP' && !hash) window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    // Solo al cambiar de página, no por un #ancla o ?parámetro dentro de la misma.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])
  return null
}
