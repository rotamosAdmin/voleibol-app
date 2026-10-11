import type { PoolClient } from 'pg'
import { CATEGORIAS, GENEROS } from '@/lib/clasificacionEquipos'
import { etiquetaCompeticion } from '@/lib/competiciones/etiquetaCompeticion'

export type CompeticionDeEquipo = { id: string; etiqueta: string }

/**
 * Equipo de una temporada con lo que necesitan el bloque «Equipos de la
 * temporada» y el listado completo (feature #753): clasificación,
 * entrenadores y sus competiciones (`competiciones.equipo_id`; un equipo
 * puede tener varias, o ninguna).
 */
export type EquipoTemporada = {
  id: string
  nombre: string
  tipoLiga: string | null
  categoria: string | null
  genero: string | null
  entrenadorPrincipalId: string | null
  entrenadorPrincipal: string | null
  entrenadorSecundario: string | null
  competiciones: CompeticionDeEquipo[]
}

export async function obtenerEquiposDeTemporada(client: PoolClient, temporadaId: string): Promise<EquipoTemporada[]> {
  const { rows: equipos } = await client.query<{
    id: string
    nombre: string
    tipo_liga: string | null
    categoria: string | null
    genero: string | null
    entrenador_principal_id: string | null
    entrenador_principal: string | null
    entrenador_secundario: string | null
  }>(
    `select
       eq.id, eq.nombre, eq.tipo_liga, eq.categoria, eq.genero, eq.entrenador_principal_id,
       ppp.nombre as entrenador_principal, psp.nombre as entrenador_secundario
     from equipos eq
     left join usuarios pp on pp.id = eq.entrenador_principal_id
     left join personas ppp on ppp.id = pp.persona_id
     left join usuarios ps on ps.id = eq.entrenador_secundario_id
     left join personas psp on psp.id = ps.persona_id
     where eq.temporada_id = $1
     order by eq.nombre`,
    [temporadaId]
  )

  const { rows: competiciones } = await client.query<{
    id: string
    equipo_id: string
    nombre: string | null
    categoria: string | null
    genero: string | null
    division: string | null
    grupo: string | null
    tipo_competicion: string | null
  }>(
    `select c.id, c.equipo_id, c.nombre, c.categoria, c.genero, c.division, c.grupo, c.tipo_competicion
       from competiciones c
       join equipos eq on eq.id = c.equipo_id
      where eq.temporada_id = $1
      order by c.created_at, c.id`,
    [temporadaId]
  )

  const porEquipo = new Map<string, CompeticionDeEquipo[]>()
  for (const c of competiciones) {
    const lista = porEquipo.get(c.equipo_id) ?? []
    lista.push({ id: c.id, etiqueta: etiquetaCompeticion({ ...c, tipoCompeticion: c.tipo_competicion }) })
    porEquipo.set(c.equipo_id, lista)
  }

  return equipos.map((e) => ({
    id: e.id,
    nombre: e.nombre,
    tipoLiga: e.tipo_liga,
    categoria: e.categoria,
    genero: e.genero,
    entrenadorPrincipalId: e.entrenador_principal_id,
    entrenadorPrincipal: e.entrenador_principal,
    entrenadorSecundario: e.entrenador_secundario,
    competiciones: porEquipo.get(e.id) ?? [],
  }))
}

export function tieneCompeticion(equipo: Pick<EquipoTemporada, 'competiciones'>): boolean {
  return equipo.competiciones.length > 0
}

/** KPIs del bloque: totales, con competición y sin competición. */
export function resumenEquipos(equipos: Pick<EquipoTemporada, 'competiciones'>[]) {
  const conCompeticion = equipos.filter(tieneCompeticion).length
  return { total: equipos.length, conCompeticion, sinCompeticion: equipos.length - conCompeticion }
}

function indice(lista: readonly { valor: string }[], valor: string | null): number {
  return lista.findIndex((item) => item.valor === valor)
}

/**
 * Orden de «Equipos destacados»: categoría de mayor a menor edad (el orden
 * de `CATEGORIAS` va de menor a mayor, así que se invierte; sin categoría,
 * al final), después género (Masculino, Femenino, Mixto) y nombre.
 */
export function ordenarPorCategoria<T extends Pick<EquipoTemporada, 'nombre' | 'categoria' | 'genero'>>(equipos: T[]): T[] {
  return [...equipos].sort((a, b) => {
    const categoria = indice(CATEGORIAS, b.categoria) - indice(CATEGORIAS, a.categoria)
    if (categoria !== 0) return categoria
    const generoA = indice(GENEROS, a.genero)
    const generoB = indice(GENEROS, b.genero)
    const genero = (generoA === -1 ? GENEROS.length : generoA) - (generoB === -1 ? GENEROS.length : generoB)
    if (genero !== 0) return genero
    return a.nombre.localeCompare(b.nombre, 'es')
  })
}

/** «M»/«F»/«Mixto» para el badge de género (mockup); `—` sin género. */
export function etiquetaCortaGenero(genero: string | null): string {
  switch (genero) {
    case 'masculino': return 'M'
    case 'femenino': return 'F'
    case 'mixto': return 'Mixto'
    default: return '—'
  }
}

export type FiltroCompeticion = '' | 'con' | 'sin'

export type FiltrosEquipos = {
  busqueda: string
  tipoLiga: string
  categoria: string
  genero: string
  competicion: FiltroCompeticion
}

/** Valor del parámetro `?competicion=` de la URL, o `''` si no es válido. */
export function filtroCompeticionDe(valor: string | undefined | null): FiltroCompeticion {
  return valor === 'con' || valor === 'sin' ? valor : ''
}

export function filtrarEquipos<T extends Pick<EquipoTemporada, 'nombre' | 'tipoLiga' | 'categoria' | 'genero' | 'competiciones'>>(
  equipos: T[],
  filtros: FiltrosEquipos
): T[] {
  const texto = filtros.busqueda.trim().toLocaleLowerCase('es')
  return equipos.filter(
    (e) =>
      (!texto || e.nombre.toLocaleLowerCase('es').includes(texto)) &&
      (!filtros.tipoLiga || e.tipoLiga === filtros.tipoLiga) &&
      (!filtros.categoria || e.categoria === filtros.categoria) &&
      (!filtros.genero || e.genero === filtros.genero) &&
      (!filtros.competicion || tieneCompeticion(e) === (filtros.competicion === 'con'))
  )
}
