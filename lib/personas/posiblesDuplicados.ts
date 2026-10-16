import type { PoolClient } from 'pg'
import type { Rol } from '@/lib/auth/roles'
import { nombreCompleto, type NombrePersona } from './nombrePersona'

// Bugfix #668: el alta de un deportista (individual y por CSV) solo
// detectaba duplicados por email, así que una persona que ya existía con
// otro rol (p. ej. una entrenadora que también juega) se creaba dos veces.
// El nombre no es único en la base de datos (feature #144, por los
// homónimos): la coincidencia solo avisa, y quien da de alta decide.
//
// "Parecido" y no "igual": en el caso real de Producción una de las dos
// fichas tenía una errata ("Carrilllo"), así que también cuenta un nombre
// completo a MAX_DIFERENCIAS letras o menos (una de más, una de menos o
// una cambiada), aparte de tildes, mayúsculas y espacios.

export const MAX_DIFERENCIAS = 2

export type PersonaNombreParecido = { id: string; nombre: string; roles: Rol[] }

const ETIQUETA_ROL: Record<Rol, string> = {
  admin: 'administración',
  secretaria: 'secretaría',
  director_tecnico: 'dirección técnica',
  tesorero: 'tesorería',
  responsable_material: 'responsable de material',
  arbitro: 'árbitro',
  entrenador: 'entrenador',
  tutor: 'tutor',
  deportista: 'deportista',
}

/** Nombre completo comparable: sin tildes, sin mayúsculas y con un solo espacio entre palabras. */
export function claveNombre(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

/**
 * Distancia de edición (letras de más, de menos o cambiadas) entre dos
 * textos, o `null` si supera `maximo` — corta en cuanto lo sabe, porque se
 * compara cada alta contra todas las personas del club.
 */
export function distanciaHasta(a: string, b: string, maximo: number): number | null {
  if (Math.abs(a.length - b.length) > maximo) return null
  let anterior = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const actual = [i]
    let minimoFila = i
    for (let j = 1; j <= b.length; j++) {
      actual[j] = Math.min(anterior[j] + 1, actual[j - 1] + 1, anterior[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      minimoFila = Math.min(minimoFila, actual[j])
    }
    if (minimoFila > maximo) return null
    anterior = actual
  }
  return anterior[b.length] <= maximo ? anterior[b.length] : null
}

/** ¿Igual o casi igual (a `MAX_DIFERENCIAS` letras o menos), una vez pasados por `claveNombre`? */
export function nombresParecidos(claveA: string, claveB: string): boolean {
  return distanciaHasta(claveA, claveB, MAX_DIFERENCIAS) !== null
}

/** "Paula Carrillo Bernal (entrenador, tutor)". */
export function describirPersonaNombreParecido(persona: PersonaNombreParecido): string {
  const roles = persona.roles.map((rol) => ETIQUETA_ROL[rol] ?? rol).join(', ')
  return roles ? `${persona.nombre} (${roles})` : persona.nombre
}

export type PersonasDelClub = (PersonaNombreParecido & { clave: string })[]

/** Todas las personas del club, con sus roles y su `claveNombre`. */
export async function cargarPersonasDelClub(client: PoolClient): Promise<PersonasDelClub> {
  const { rows } = await client.query<PersonaNombreParecido>(
    `select p.id, p.nombre,
            coalesce(array_agg(pr.rol order by pr.rol) filter (where pr.rol is not null), '{}') as roles
       from personas p
       left join persona_roles pr on pr.persona_id = p.id
      where p.club_id = club_unico_id()
      group by p.id, p.nombre`
  )
  return rows.map((persona) => ({ ...persona, clave: claveNombre(persona.nombre) }))
}

/** Personas de `personas` con el nombre igual o casi igual a `nombre`. */
export function personasNombreParecido(personas: PersonasDelClub, nombre: NombrePersona): PersonaNombreParecido[] {
  const clave = claveNombre(nombreCompleto(nombre))
  return personas.filter((p) => nombresParecidos(p.clave, clave)).map(({ id, nombre, roles }) => ({ id, nombre, roles }))
}

export async function buscarPersonasNombreParecido(client: PoolClient, nombre: NombrePersona): Promise<PersonaNombreParecido[]> {
  return personasNombreParecido(await cargarPersonasDelClub(client), nombre)
}
