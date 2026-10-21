/**
 * Tipos de balón que se pueden asignar a una cancha (feature #845). Añadir un
 * tipo es añadir una entrada aquí: la pantalla, las acciones y los faltantes
 * recorren este catálogo, y `canchas_balones` guarda una fila por cancha y tipo.
 */
export const TIPOS_BALON = [
  { id: 'v4000', etiqueta: 'V4000' },
  { id: 'v5000', etiqueta: 'V5000' },
] as const

export type TipoBalonId = (typeof TIPOS_BALON)[number]['id']

/** Cantidad esperada por tipo; un tipo ausente está sin configurar (distinto de 0). */
export type BalonesAsignados = Partial<Record<string, number>>

/** Lo que se envía al guardar: `null` deja el tipo sin configurar. */
export type BalonesAGuardar = Partial<Record<string, number | null>>

export const ERROR_CANTIDAD_BALONES = 'Las cantidades de balones deben ser números enteros, 0 o más.'

/** Tope de los contadores de balones de una sesión o un partido. */
export const MAXIMO_BALONES_CONTADOR = 999

export const ERROR_CONTADOR_BALONES = `El número de balones debe ser un entero entre 0 y ${MAXIMO_BALONES_CONTADOR}.`

/**
 * Lo que llega a una Server Action es lo que mande el navegador, no lo que
 * dice su tipo: un contador solo admite enteros de 0 al tope (techdebt #893).
 */
export function esContadorBalonesValido(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isInteger(valor) && valor >= 0 && valor <= MAXIMO_BALONES_CONTADOR
}

export function esTipoBalon(valor: string): valor is TipoBalonId {
  return TIPOS_BALON.some((t) => t.id === valor)
}

/** Texto del campo → cantidad (`null` si está vacío) o `undefined` si no es un entero no negativo. */
export function cantidadDeTexto(texto: string): number | null | undefined {
  const limpio = texto.trim()
  if (limpio === '') return null
  if (!/^\d{1,9}$/.test(limpio)) return undefined
  return Number(limpio)
}

export function validarBalonesAGuardar(
  balones: BalonesAGuardar
): { ok: true; valor: Array<[TipoBalonId, number | null]> } | { ok: false; error: string } {
  const valor: Array<[TipoBalonId, number | null]> = []
  for (const [tipo, cantidad] of Object.entries(balones)) {
    if (!esTipoBalon(tipo)) return { ok: false, error: `El tipo de balón «${tipo}» no existe.` }
    if (cantidad === undefined || cantidad === null) {
      valor.push([tipo, null])
      continue
    }
    if (!Number.isInteger(cantidad) || cantidad < 0) return { ok: false, error: ERROR_CANTIDAD_BALONES }
    valor.push([tipo, cantidad])
  }
  return { ok: true, valor }
}
