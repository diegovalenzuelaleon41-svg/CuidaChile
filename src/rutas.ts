/**
 * Cargadores de las páginas que no son la landing. Cada una queda en su propio chunk:
 * quien abre "/" ya no descarga el panel del usuario, el del operador ni MapLibre.
 * App.tsx las envuelve en React.lazy; PrecargaRutas las pide en reposo para que la
 * navegación siga siendo instantánea y el service worker las guarde para abrir sin señal.
 */
export const cargarRuta = {
  login: () => import('./pages/Login'),
  registro: () => import('./pages/Registro'),
  seleccionarRol: () => import('./pages/SeleccionarRol'),
  authCallback: () => import('./pages/AuthCallback'),
  usuario: () => import('./pages/Usuario'),
  operadorDashboard: () => import('./pages/OperadorDashboard'),
  operadorPendiente: () => import('./pages/OperadorPendiente'),
  seguimiento: () => import('./pages/Seguimiento'),
  privacidad: () => import('./pages/Privacidad'),
  terminos: () => import('./pages/Terminos'),
}
