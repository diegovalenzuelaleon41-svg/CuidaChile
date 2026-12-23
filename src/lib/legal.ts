/**
 * Responsable legal que muestran /privacidad y /terminos. Mientras falte el nombre o el correo,
 * ambas páginas llevan el aviso de borrador. Completar solo después de la revisión de un abogado.
 */
export const RESPONSABLE = {
  nombre: '',
  correo: '',
}
export const BORRADOR = !RESPONSABLE.nombre || !RESPONSABLE.correo
