import { conTransaccion } from '@/lib/db/conTransaccion'

export type EquipoDeHijo = {
  id: string
  nombre: string
  tipoLiga: string | null
  categoria: string | null
  genero: string | null
}

export type HijoFamilia = {
  id: string
  nombre: string
  fechaNacimiento: string | null
  equipos: EquipoDeHijo[]
}

/**
 * Hijos vinculados a una cuenta familiar (issue #251) y los equipos en los
 * que cada uno tiene alta activa — mismo criterio que
 * `lib/jugador/obtenerFichaJugador.ts`. El JOIN contra `familiares_jugador`
 * es la comprobación explícita que exige la issue: una familia nunca ve un
 * jugador que no esté vinculado a ella, sin depender de RLS (decorativo
 * sobre `lib/db/`, ver docs/DATABASE.md). `personaFamiliaId` viene siempre
 * de la identidad ya resuelta en el servidor (`obtenerIdentidad()`).
 */
export async function obtenerHijosFamilia(personaFamiliaId: string): Promise<HijoFamilia[]> {
  return conTransaccion(async (client) => {
    const { rows: hijosRows } = await client.query<{
      id: string
      nombre: string
      fecha_nacimiento: string | null
    }>(
      `select p.id, p.nombre, p.fecha_nacimiento
         from familiares_jugador fj
         join personas p on p.id = fj.persona_jugador_id
        where fj.persona_familia_id = $1
        order by p.nombre`,
      [personaFamiliaId]
    )

    const hijos: HijoFamilia[] = []
    for (const hijo of hijosRows) {
      const { rows: equipoRows } = await client.query<{
        id: string
        nombre: string
        tipo_liga: string | null
        categoria: string | null
        genero: string | null
      }>(
        `select eq.id, eq.nombre, eq.tipo_liga, eq.categoria, eq.genero
           from equipo_jugadores ej
           join equipos eq on eq.id = ej.equipo_id
          where ej.persona_id = $1 and ej.fecha_baja is null
          order by eq.nombre`,
        [hijo.id]
      )

      hijos.push({
        id: hijo.id,
        nombre: hijo.nombre,
        fechaNacimiento: hijo.fecha_nacimiento,
        equipos: equipoRows.map((fila) => ({
          id: fila.id,
          nombre: fila.nombre,
          tipoLiga: fila.tipo_liga,
          categoria: fila.categoria,
          genero: fila.genero,
        })),
      })
    }

    return hijos
  })
}
