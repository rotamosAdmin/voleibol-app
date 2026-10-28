import { conTransaccion } from '@/lib/db/conTransaccion'

type EquipoDeDeportista = {
  id: string
  nombre: string
  tipoLiga: string | null
  categoria: string | null
  genero: string | null
}

export type FichaDeportista = {
  nombre: string
  fechaNacimiento: string | null
  equipos: EquipoDeDeportista[]
}

/**
 * Ficha mínima de un deportista (issue #250): sus datos propios y los equipos en
 * los que tiene alta activa (`equipo_deportistas.fecha_baja is null`, issue
 * #249) — un deportista puede tener alta activa en más de un equipo a la vez
 * (convocatorias puntuales de categoría superior), así que se listan todos.
 * `personaId` viene siempre de la identidad ya resuelta en el servidor
 * (`obtenerIdentidad()`), nunca de un dato ajeno — no hace falta ninguna
 * comprobación de permisos adicional (lectura de los propios datos).
 */
export async function obtenerFichaDeportista(personaId: string, usuarioId: string): Promise<FichaDeportista | null> {
  return conTransaccion(async (client) => {
    const { rows: personaRows } = await client.query<{ nombre: string; fecha_nacimiento: string | null }>(
      'select nombre, fecha_nacimiento from personas_completas where id = $1',
      [personaId]
    )
    if (personaRows.length === 0) return null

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
      [personaId]
    )

    return {
      nombre: personaRows[0].nombre,
      fechaNacimiento: personaRows[0].fecha_nacimiento,
      equipos: equipoRows.map((fila) => ({
        id: fila.id,
        nombre: fila.nombre,
        tipoLiga: fila.tipo_liga,
        categoria: fila.categoria,
        genero: fila.genero,
      })),
    }
  }, usuarioId)
}
