import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { ThemeProvider } from './hooks/useTheme'
import Protected from './components/Protected'
import RoleGuard from './components/RoleGuard'
import PrecargaRutas from './components/PrecargaRutas'
import ScrollArriba from './components/ScrollArriba'
import { PantallaCarga } from './components/EstadoPantalla'
import Landing from './pages/Landing'
import { cargarRuta } from './rutas'

// La landing va en el bundle inicial (es la página de entrada); el resto se carga por ruta.
const Login = lazy(cargarRuta.login)
const Registro = lazy(cargarRuta.registro)
const SeleccionarRol = lazy(cargarRuta.seleccionarRol)
const AuthCallback = lazy(cargarRuta.authCallback)
const Usuario = lazy(cargarRuta.usuario)
const OperadorDashboard = lazy(cargarRuta.operadorDashboard)
const OperadorPendiente = lazy(cargarRuta.operadorPendiente)
const Seguimiento = lazy(cargarRuta.seguimiento)
const Privacidad = lazy(cargarRuta.privacidad)
const Terminos = lazy(cargarRuta.terminos)

function App() {
  return (
    <ThemeProvider>
    <AuthProvider>
      <PrecargaRutas />
      <BrowserRouter>
        <ScrollArriba />
        <Suspense fallback={<PantallaCarga />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/registro" element={<Registro />} />
          {/* Alias legacy */}
          <Route path="/registrarse" element={<Navigate to="/registro" replace />} />
          <Route path="/seguir/:token" element={<Seguimiento />} />
          <Route path="/privacidad" element={<Privacidad />} />
          <Route path="/terminos" element={<Terminos />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/seleccionar-rol"element={<Protected><SeleccionarRol /></Protected>} />
          <Route
            path="/usuario"
            element={
              <Protected>
                <RoleGuard requiredRole="usuario">
                  <Usuario />
                </RoleGuard>
              </Protected>
            }
          />
          <Route
            path="/operador/dashboard"
            element={
              <Protected>
                <RoleGuard requiredRole="operador">
                  <OperadorDashboard />
                </RoleGuard>
              </Protected>
            }
          />
          <Route path="/operador/pendiente" element={<Protected><OperadorPendiente /></Protected>} />
          <Route path="*"element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
    </ThemeProvider>
  )
}

export default App
