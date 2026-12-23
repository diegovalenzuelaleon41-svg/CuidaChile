import { useEffect } from 'react'
import { useAuth } from '../auth/AuthContext'
import { cargarRuta } from '../rutas'

type Cargador = () => Promise<unknown>

/** Ejecuta fn cuando el navegador queda libre (o tras 2 s donde no existe requestIdleCallback). */
function enReposo(fn: () => void): () => void {
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(fn, { timeout: 4000 })
    return () => window.cancelIdleCallback(id)
  }
  const id = setTimeout(fn, 2000)
  return () => clearTimeout(id)
}

/**
 * Pide en segundo plano los chunks de las páginas a las que probablemente irá esta persona,
 * después de que la página actual ya cargó. No renderiza nada.
 * · Sin sesión: login y registro.
 * · Con sesión: su panel según el rol. Así el service worker lo deja en caché y la app
 *   abre sin señal igual que cuando todo venía en un solo archivo.
 */
export default function PrecargaRutas() {
  const { session, loading, rol, rolLoading } = useAuth()

  useEffect(() => {
    if (loading || (session && rolLoading)) return
    const pendientes: Cargador[] = !session
      ? [cargarRuta.login, cargarRuta.registro]
      : rol === 'usuario'
        ? [cargarRuta.usuario]
        : rol === 'operador'
          ? [cargarRuta.operadorDashboard, cargarRuta.operadorPendiente]
          : [cargarRuta.seleccionarRol]

    let cancelar = () => {}
    const iniciar = () => {
      cancelar = enReposo(() => {
        // Un fallo (sin red) no importa: la ruta se vuelve a pedir al navegar.
        for (const cargar of pendientes) cargar().catch(() => {})
      })
    }
    if (document.readyState === 'complete') iniciar()
    else window.addEventListener('load', iniciar, { once: true })
    return () => {
      window.removeEventListener('load', iniciar)
      cancelar()
    }
  }, [session, loading, rol, rolLoading])

  return null
}
