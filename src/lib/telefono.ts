/**
 * Teléfonos. Mismas reglas que public.normalizar_telefono() (20261229000000):
 * la base de datos tiene la última palabra, esto solo avisa antes de enviar.
 */

/** Los 8 dígitos que siguen al +56 9. Acepta que peguen o autocompleten el número completo. */
export function digitosTelefono(texto: string) {
  let d = texto.replace(/\D/g, '')
  if (d.length > 8) d = d.replace(/^(00)?56/, '')
  if (d.length > 8) d = d.replace(/^9/, '')
  return d.slice(0, 8)
}

/** Celular en E.164 a partir de los 8 dígitos del formulario, o null si están incompletos. */
export function celularE164(digitos: string): string | null {
  return /^\d{8}$/.test(digitos) ? `+569${digitos}` : null
}

/** "+56912345678" → "+56 9 1234 5678" */
export function formatearTelefono(e164: string) {
  const m = e164.match(/^\+569(\d{4})(\d{4})$/)
  return m ? `+56 9 ${m[1]} ${m[2]}` : e164
}

/**
 * 'simulada': muestra el número pero no abre el marcador (desarrollo: evita llamar a alguien por
 * error). 'tel': llamada real. VITE_MODO_LLAMADA lo fuerza.
 * La voz por internet (LiveKit) es aparte: solo existe en los SOS.
 */
export const MODO_LLAMADA: 'tel' | 'simulada' =
  import.meta.env.VITE_MODO_LLAMADA === 'tel' || import.meta.env.VITE_MODO_LLAMADA === 'simulada'
    ? import.meta.env.VITE_MODO_LLAMADA
    : import.meta.env.DEV
      ? 'simulada'
      : 'tel'
