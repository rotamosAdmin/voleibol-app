import { conTransaccion } from '@/lib/db/conTransaccion'

type EquipoDeHijo = {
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
 * Hijos vinculados a la familia de un tutor (issue #251; unidad familiar
 * desde la issue #302) y los equipos en los que cada uno tiene alta activa
 * — mismo criterio que `lib/deportista/obtenerFichaDeportista.ts`. El JOIN
 * resuelve primero la familia del tutor vía `familia_tutores` y de ahí sus
 * hijos vía `familiares_deportista`: es la comprobación explícita que exige la
 * issue (un tutor nunca ve un deportista que no esté vinculado a su familia),
 * además de las políticas de RLS (feature #583).
 * Como los hijos cuelgan de la familia y no del tutor, dos tutores de la
 * misma familia ven siempre los mismos sin depender de que cada uno se haya
 * vinculado por su cuenta. `personaTutorId` viene siempre de la identidad ya
 * resuelta en el servidor (`obtenerIdentidad()`). Si un alta duplicada deja al
 * tutor en dos familias con el mismo hijo (#1076), lo ve una sola vez (`distinct`).
 */
export async function obtenerHijosFamilia(personaTutorId: string, usuarioId: string): Promise<HijoFamilia[]> {
  return conTransaccion(async (client) => {
    const { rows: hijosRows } = await client.query<{
      id: string
      nombre: string
      fecha_nacimiento: string | null
    }>(
      `select distinct p.id, p.nombre, p.fecha_nacimiento
         from familia_tutores ft
         join familiares_deportista fj on fj.familia_id = ft.familia_id
         join personas_completas p on p.id = fj.persona_deportista_id
        where ft.persona_id = $1
        order by p.nombre`,
      [personaTutorId]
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
           from equipo_deportistas ej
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
  }, usuarioId)
}
