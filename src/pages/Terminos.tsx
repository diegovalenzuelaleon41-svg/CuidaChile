import { Link } from 'react-router-dom'
import Header from '../components/Header'
import Footer from '../components/Footer'
import { BORRADOR, RESPONSABLE } from '../lib/legal'

/**
 * Condiciones del servicio. Cada afirmación sobre la aplicación sale del código (ver PRODUCT.md). Es un
 * BORRADOR: falta la revisión de un abogado, y el responsable legal y el correo de src/lib/legal.ts.
 * Al cambiar el texto, actualizar ACTUALIZADO y TERMINOS_VERSION (src/lib/terminos.ts).
 */
const ACTUALIZADO = '22 de diciembre de 2026'

const SECCIONES: { titulo: string; parrafos: string[] }[] = [
  {
    titulo: 'Qué es CuidaChile',
    parrafos: [
      'CuidaChile es una aplicación web que acompaña tus trayectos y te conecta con una central de operadores propia. Al crear una cuenta o usar la aplicación aceptas estas condiciones.',
      'Con ella puedes pedir ayuda con el botón SOS, compartir una ruta acompañada, escribir o llamar a la central, guardar contactos de confianza y reportar lo que pasa en tu barrio.',
    ],
  },
  {
    titulo: 'Lo que CuidaChile no reemplaza',
    parrafos: [
      'CuidaChile no es un servicio público de emergencia ni reemplaza a Carabineros (133), Bomberos (132) o SAMU (131). Si tú u otra persona están en peligro inmediato, llama primero a esos números.',
      'Los operadores te acompañan y te orientan a distancia. No van al lugar ni pueden garantizar que Carabineros u otro servicio llegue.',
      'Puede que no haya operadores conectados cuando pidas ayuda. Si nadie toma tu alerta en 45 segundos, la aplicación te lo dice y te sugiere llamar al 133 y avisar a tus contactos.',
    ],
  },
  {
    titulo: 'Tu cuenta',
    parrafos: [
      'Para usar CuidaChile debes tener al menos 18 años, o entre 14 y 17 con la autorización de tu madre, padre o representante legal.',
      'Entrega datos verdaderos y mantenlos al día, sobre todo tu teléfono: la central lo usa para ayudarte. La cuenta es personal.',
      'Cuida tu contraseña y tu PIN de seguridad, y no los compartas. Tras 5 intentos fallidos, el PIN se bloquea durante 15 minutos.',
      'Las cuentas de operador necesitan la aprobación del equipo de CuidaChile antes de acceder al panel.',
    ],
  },
  {
    titulo: 'Uso del SOS y de las rutas',
    parrafos: [
      'El SOS se envía al mantener presionado el botón. Úsalo solo cuando necesites ayuda de verdad: una alerta falsa puede quitarle atención a otra persona.',
      'Si lo activaste por error, cancélalo con tu PIN de seguridad. Un operador también puede cerrar una alerta, por ejemplo si es falsa o está duplicada.',
      'Mientras tengas una ruta acompañada o una alerta abierta, tu ubicación llega a la central. Si compartes un link de seguimiento, elige bien a quién se lo mandas: quien lo tenga puede ver tu ubicación mientras siga vigente.',
      'Antes de agregar a alguien como contacto de confianza, pídele permiso para guardar su nombre y su teléfono.',
    ],
  },
  {
    titulo: 'Reportes del barrio',
    parrafos: [
      'Reporta solo hechos que hayas visto o de los que tengas buenas razones para creer que son ciertos. Un reporte no reemplaza una denuncia ante Carabineros, la PDI o la Fiscalía.',
      'No publiques datos personales, acusaciones contra personas identificables, ni fotos o audios que vulneren la privacidad de otros.',
      'Lo que subes sigue siendo tuyo. Nos autorizas a guardarlo, revisarlo y mostrarlo dentro de CuidaChile para que el servicio funcione.',
      'La central revisa los reportes antes de mostrarlos a la comunidad y puede descartarlos. Aun así, un reporte validado puede tener errores: tómalo como una referencia.',
    ],
  },
  {
    titulo: 'Lo que no está permitido',
    parrafos: [
      'Enviar alertas o reportes falsos a propósito, o hacerte pasar por otra persona.',
      'Acosar, amenazar o insultar a operadores o a otros usuarios, o usar la aplicación para vigilar a alguien sin su consentimiento.',
      'Entrar a cuentas o datos ajenos, interferir con el servicio o usarlo para algo ilegal.',
      'Si no cumples estas condiciones, podemos limitar, suspender o cerrar tu cuenta según la gravedad del caso. Puedes pedirnos que revisemos la decisión.',
    ],
  },
  {
    titulo: 'Disponibilidad y límites del servicio',
    parrafos: [
      'CuidaChile está pensada para Santiago. Para funcionar depende de tu teléfono, la batería, los permisos de ubicación, el GPS y la conexión a internet: sin señal, una alerta puede atrasarse o no llegar.',
      'Los mapas, las rutas y las direcciones vienen de servicios externos y pueden tener errores. Una ruta sugerida no es garantía de que el camino sea seguro.',
      'Trabajamos para que el servicio esté disponible, pero puede tener fallas o interrupciones por mantención.',
      'Nada de esto limita los derechos que te da la ley, incluida la Ley 19.496 de protección al consumidor, ni la responsabilidad que legalmente nos corresponda.',
    ],
  },
  {
    titulo: 'Planes y pagos',
    parrafos: [
      'Hoy la aplicación no cobra ni pide datos de pago. Elegir un plan en la página de inicio no genera ningún cargo.',
      'Si más adelante activamos planes pagados, antes de cobrarte te mostraremos el precio, qué incluye y cómo cancelar, y te pediremos tu aceptación.',
    ],
  },
  {
    titulo: 'Cambios y término',
    parrafos: [
      'Puedes dejar de usar CuidaChile cuando quieras y pedir que eliminemos tu cuenta.',
      'Podemos actualizar estas condiciones. Si el cambio es importante, te avisaremos antes de que empiece a regir. La fecha de la última versión está al inicio de esta página.',
      'Estas condiciones se rigen por las leyes de Chile. Cualquier conflicto lo resuelven los tribunales chilenos que correspondan según la ley.',
    ],
  },
]

export default function Terminos() {
  return (
    <div className="min-h-screen bg-[#050B14] text-slate-300">
      <Header />
      <main className="mx-auto max-w-3xl px-4 pb-24 pt-32 md:px-8">
        {BORRADOR && (
          <p className="mb-10 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
            Borrador en revisión. Estas condiciones describen cómo funciona hoy la aplicación, pero todavía no tienen la
            revisión legal final.
          </p>
        )}
        <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">Condiciones del servicio</p>
        <h1 className="mt-4 text-balance text-4xl font-bold leading-tight tracking-tight text-white md:text-5xl">
          Las reglas para usar CuidaChile
        </h1>
        <p className="mt-5 text-pretty text-base text-slate-400">
          Qué puedes esperar de CuidaChile, qué te pedimos a ti y qué cosas no puede hacer la aplicación. Cómo tratamos tus
          datos está en la{' '}
          <Link to="/privacidad" className="text-cyan-300 underline underline-offset-4">
            política de privacidad
          </Link>
          .
        </p>

        <p className="mt-3 text-sm text-slate-400">Última actualización: {ACTUALIZADO}</p>

        {SECCIONES.map((s) => (
          <section key={s.titulo} className="mt-12">
            <h2 className="text-2xl font-semibold text-white">{s.titulo}</h2>
            <ul className="mt-4 space-y-3">
              {s.parrafos.map((p) => (
                <li key={p} className="flex items-start gap-3 text-pretty text-base leading-relaxed">
                  <span aria-hidden className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
                  {p}
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section className="mt-12">
          <h2 className="text-2xl font-semibold text-white">Contacto</h2>
          <p className="mt-4 text-base leading-relaxed">
            {RESPONSABLE.correo ? (
              <>
                Si tienes dudas o un reclamo sobre estas condiciones, escribe a{' '}
                <a href={`mailto:${RESPONSABLE.correo}`} className="text-cyan-300 underline underline-offset-4">
                  {RESPONSABLE.correo}
                </a>
                . Responsable del servicio: {RESPONSABLE.nombre}.
              </>
            ) : (
              'Muy pronto publicaremos aquí el correo de contacto y el responsable del servicio.'
            )}
          </p>
        </section>

        <Link to="/" className="mt-16 inline-block text-sm text-slate-400 hover:text-white">
          ← Volver al inicio
        </Link>
      </main>
      <Footer />
    </div>
  )
}
