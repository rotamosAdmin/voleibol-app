import { POSICIONES, type Posicion } from '@/lib/posicionesDeportista'
import type { PosicionAsignada } from '@/lib/db/equipoDeportistas'
import type { Capitania } from '@/lib/capitaniaEquipo'
import { DORSAL_MAXIMO, DORSAL_MINIMO, errorDorsal } from '@/lib/dorsalCamiseta'

// Importación de deportistas por CSV (feature #637). Aquí solo vive lo que
// no toca la base de datos — columnas, plantilla y lectura de cada celda —,
// para poder probarlo sin Supabase; la ruta POST /api/importar-deportistas
// aplica después las mismas reglas que el alta individual
// (lib/deportista/altaDeportista.ts) y el alta en equipo.

// Feature #144: nombre y apellidos por separado; sin columna de usuario —
// lo calcula la base de datos al crear la cuenta.
export const COLUMNAS_IMPORTAR_DEPORTISTAS = [
  'nombre',
  'apellido1',
  'apellido2',
  'fecha_nacimiento',
  'mayor_de_14',
  'email',
  'crear_cuenta',
  'equipo',
  'dorsal',
  'posicion_principal',
  'otras_posiciones',
  'capitania',
] as const

export type ColumnaImportarDeportistas = (typeof COLUMNAS_IMPORTAR_DEPORTISTAS)[number]

/**
 * Columnas que un CSV puede no traer (se leen como vacías): el segundo
 * apellido y la casilla de cuenta sin email (feature #144) y la capitanía
 * (feature #640).
 */
export const COLUMNAS_OPCIONALES_IMPORTAR_DEPORTISTAS: readonly ColumnaImportarDeportistas[] = [
  'apellido2',
  'crear_cuenta',
  'capitania',
]

/**
 * Plantilla de ejemplo con datos inventados y sin validaciones: si quien la
 * rellena se equivoca, el error sale al importar, fila a fila.
 */
export const PLANTILLA_IMPORTAR_DEPORTISTAS = [
  COLUMNAS_IMPORTAR_DEPORTISTAS.join(';'),
  'Lucía;Martín;Pérez;14/03/2013;;;;Infantil Femenino A;7;Colocadora;;Capitana',
  'Pablo;Sanz;Gil;2010;;pablo.sanz@ejemplo.com;;Cadete Masculino;12;Central;Opuesto;',
  'Marta;Ruiz;Ortega;;sí;;sí;Juvenil Femenino;3;Líbero;;Subcapitana',
  'Hugo;Díaz;;2015;;;;;;;;',
]

/** Minúsculas, sin tildes y con espacios/guiones bajos como guion — para comparar sin depender de cómo se escribió. */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
}

// Además del código y la etiqueta del catálogo, la forma en masculino y en
// femenino ("Colocadora", "Líbero", "Receptora-atacante").
const ALIAS_POSICIONES: Record<Posicion, string[]> = {
  colocador: ['colocador', 'colocadora'],
  central: ['central'],
  receptor_atacante: ['receptor-atacante', 'receptora-atacante', 'receptor', 'receptora'],
  opuesto: ['opuesto', 'opuesta'],
  libero: ['libero', 'libera'],
}

const POSICION_POR_TEXTO = new Map<string, Posicion>(
  POSICIONES.flatMap(({ valor, etiqueta }) =>
    [valor, etiqueta, ...ALIAS_POSICIONES[valor]].map((texto) => [normalizar(texto), valor] as const)
  )
)

export function interpretarPosicion(texto: string): Posicion | null {
  return POSICION_POR_TEXTO.get(normalizar(texto)) ?? null
}

// Feature #640: masculino, femenino, inclusivo ("capitán/a" se normaliza a
// "capitan/a") y la abreviatura del distintivo (C / SC).
const CAPITANIA_POR_TEXTO = new Map<string, Capitania>([
  ...['capitan', 'capitana', 'capitan/a', 'c'].map((t) => [t, 'capitan'] as const),
  ...['subcapitan', 'subcapitana', 'subcapitan/a', 'sc'].map((t) => [t, 'subcapitan'] as const),
])

export function interpretarCapitania(texto: string): Capitania | null {
  return CAPITANIA_POR_TEXTO.get(normalizar(texto)) ?? null
}

const VALORES_SI = new Set(['si', 's', 'x', '1', 'true'])
const VALORES_NO = new Set(['', 'no', 'n', '0', 'false'])

export type FilaDeportistaCSV = {
  nombre: string
  primerApellido: string
  segundoApellido: string
  fechaNacimiento: string
  mayorDe14SinFecha: boolean
  crearCuenta: boolean
  email: string
  equipo: string | null
  dorsal: number | null
  posiciones: PosicionAsignada[]
  capitania: Capitania | null
}

/**
 * Lee las celdas de una fila (ya mapeadas por nombre de columna) y comprueba
 * lo que se puede comprobar sin base de datos. La cuenta se crea si la fila
 * trae email (con invitación) o "sí" en crear_cuenta (sin email, con
 * contraseña temporal); su usuario lo calcula la base de datos (feature #144).
 */
export function interpretarFilaDeportista(
  valor: (columna: ColumnaImportarDeportistas) => string
): { error: string; fila: null } | { error: null; fila: FilaDeportistaCSV } {
  const fallo = (error: string) => ({ error, fila: null })

  const textoMayorDe14 = normalizar(valor('mayor_de_14'))
  if (!VALORES_SI.has(textoMayorDe14) && !VALORES_NO.has(textoMayorDe14)) {
    return fallo(`"${valor('mayor_de_14')}" no es un valor válido para mayor_de_14 (usa "sí" o déjalo vacío).`)
  }

  const textoCrearCuenta = normalizar(valor('crear_cuenta'))
  if (!VALORES_SI.has(textoCrearCuenta) && !VALORES_NO.has(textoCrearCuenta)) {
    return fallo(`"${valor('crear_cuenta')}" no es un valor válido para crear_cuenta (usa "sí" o déjalo vacío).`)
  }

  const email = valor('email')

  const equipo = valor('equipo') || null
  const textoDorsal = valor('dorsal')
  const textoPrincipal = valor('posicion_principal')
  const textosOtras = valor('otras_posiciones').split(',').map((t) => t.trim()).filter(Boolean)
  const textoCapitania = valor('capitania')

  if (!equipo && (textoDorsal || textoPrincipal || textosOtras.length > 0 || textoCapitania)) {
    return fallo('El dorsal, las posiciones y la capitanía solo se pueden indicar junto con un equipo.')
  }

  const capitania = textoCapitania ? interpretarCapitania(textoCapitania) : null
  if (textoCapitania && !capitania) {
    return fallo(`"${textoCapitania}" no es un valor válido para capitania (usa "capitán", "capitana", "subcapitán", "subcapitana", "C" o "SC", o déjalo vacío).`)
  }

  let dorsal: number | null = null
  if (textoDorsal) {
    dorsal = /^\d{1,3}$/.test(textoDorsal) ? Number(textoDorsal) : NaN
    if (errorDorsal(dorsal)) {
      return fallo(`"${textoDorsal}" no es un dorsal válido (un número entero entre ${DORSAL_MINIMO} y ${DORSAL_MAXIMO}, p. ej. 7).`)
    }
  }

  if (textosOtras.length > 0 && !textoPrincipal) {
    return fallo('Indica la posición principal en posicion_principal antes de añadir otras posiciones.')
  }

  const posiciones: PosicionAsignada[] = []
  for (const [texto, esPrincipal] of [
    ...(textoPrincipal ? [[textoPrincipal, true] as const] : []),
    ...textosOtras.map((t) => [t, false] as const),
  ]) {
    const posicion = interpretarPosicion(texto)
    if (!posicion) {
      return fallo(`"${texto}" no es una posición válida (${POSICIONES.map((p) => p.etiqueta).join(', ')}).`)
    }
    if (posiciones.some((p) => p.posicion === posicion)) {
      return fallo(`La posición "${texto}" está repetida.`)
    }
    posiciones.push({ posicion, esPrincipal })
  }

  return {
    error: null,
    fila: {
      nombre: valor('nombre'),
      primerApellido: valor('apellido1'),
      segundoApellido: valor('apellido2'),
      fechaNacimiento: valor('fecha_nacimiento'),
      mayorDe14SinFecha: VALORES_SI.has(textoMayorDe14),
      crearCuenta: Boolean(email) || VALORES_SI.has(textoCrearCuenta),
      email,
      equipo,
      dorsal,
      posiciones,
      capitania,
    },
  }
}
