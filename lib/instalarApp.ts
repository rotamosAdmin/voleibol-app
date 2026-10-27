// Aviso para instalar la aplicación en el móvil (feature #1020): reglas puras,
// sin navegador, que usa components/ui/AvisoInstalarApp.tsx. Sin dependencias
// de servidor: acaba en el bundle del navegador.

/** Clave de localStorage con el instante (ms) en que se pulsó «Ahora no». */
export const CLAVE_AVISO_INSTALAR_DESCARTADO = 'aviso-instalar-descartado'

/** Cuánto tarda en volver a salir el aviso tras «Ahora no». */
export const DIAS_SIN_AVISO_TRAS_DESCARTAR = 30

const MS_POR_DIA = 24 * 60 * 60 * 1000

/**
 * iPhone, iPod y iPad. Desde iPadOS 13 el iPad se presenta como un Mac: se
 * distingue por la pantalla táctil.
 */
export function esDispositivoIos(userAgent: string, puntosTactiles: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && puntosTactiles > 1)
}

/**
 * Solo Safari instala en iOS («Añadir a pantalla de inicio»): Chrome, Firefox,
 * Edge y las vistas de otras apps (`FBAN`, `Instagram`…) no ofrecen el menú
 * Compartir con esa opción, así que ahí no se muestra la guía.
 */
export function esSafariIos(userAgent: string): boolean {
  return /Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram|Line\//.test(userAgent)
}

/** `true` si «Ahora no» se pulsó hace menos de `DIAS_SIN_AVISO_TRAS_DESCARTAR` días. */
export function avisoDescartadoReciente(valorGuardado: string | null, ahoraMs: number): boolean {
  if (!valorGuardado) return false
  const descartadoMs = Number(valorGuardado)
  if (!Number.isFinite(descartadoMs)) return false
  const transcurrido = ahoraMs - descartadoMs
  return transcurrido >= 0 && transcurrido < DIAS_SIN_AVISO_TRAS_DESCARTAR * MS_POR_DIA
}
