import type { PoolClient } from 'pg'
import { etiquetaCompeticion } from '@/lib/competiciones/etiquetaCompeticion'
import { hayJornadasDisputadas } from '@/lib/competiciones/filaRivalClasificacion'
import { obtenerFilasClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import { obtenerPartidosCompeticion } from '@/lib/competiciones/obtenerPartidosCompeticion'
import { sqlOrdenCompeticiones } from '@/lib/competiciones/reglasCompeticion'
import { cifras, type CifrasEquipo } from '@/lib/partidos/analisisRival'
import { calcularInformacionEquipo, type InformacionEquipo } from './informacionEquipo'

/**
 * Lecturas de la información de un equipo (feature #1066), compartidas por la
 * pestaña Evolución de Admin y las páginas de solo lectura de Entrenador,
 * Deportista y Familia. Solo datos de competición (clasificación y partidos
 * de la competición), nunca de personas.
 */

export type CompeticionEquipo = {
  competicionId: string
  etiqueta: string
  proveedorCode: string
  /** Equipos de la clasificación oficial. */
  totalEquipos: number
  /** Cifras de nuestro equipo en la clasificación oficial; `null` si no aparece o aún no se ha jugado ninguna jornada. */
  cifras: CifrasEquipo | null
  /** A la clasificación oficial le falta sumar algún resultado añadido a mano. */
  faltaResultadoManual: boolean
  /** `null` sin partidos guardados de la competición o sin poder identificar al equipo en ellos. */
  informacion: InformacionEquipo | null
}

export type InformacionDeEquipo = {
  equipoId: string
  nombre: string
  temporadaId: string
  /** Vigentes primero (`sqlOrdenCompeticiones`). */
  competiciones: CompeticionEquipo[]
}

type FilaEquipo = { id: string; nombre: string; temporada_id: string }

/** Temporada de un equipo, para resolver la ruta de Admin desde un partido. `null` si no existe o no se ve. */
export async function obtenerTemporadaDeEquipo(client: PoolClient, equipoId: string): Promise<string | null> {
  const { rows } = await client.query<{ temporada_id: string }>('select temporada_id from equipos where id = $1', [equipoId])
  return rows[0]?.temporada_id ?? null
}

/** `null` si el equipo no existe o no se ve con los permisos de quien pregunta. */
export async function obtenerInformacionEquipo(client: PoolClient, equipoId: string): Promise<InformacionDeEquipo | null> {
  const { rows: equipos } = await client.query<FilaEquipo>('select id, nombre, temporada_id from equipos where id = $1', [equipoId])
  const equipo = equipos[0]
  if (!equipo) return null

  const { rows: competiciones } = await client.query<{
    id: string
    nombre: string | null
    categoria: string | null
    genero: string | null
    division: string | null
    grupo: string | null
    tipo_competicion: string | null
    proveedor_code: string
  }>(
    `select c.id, c.nombre, c.categoria, c.genero, c.division, c.grupo, c.tipo_competicion, pc.code as proveedor_code
       from competiciones c
       join proveedores_competicion pc on pc.id = c.proveedor_id
      where c.equipo_id = $1
      order by ${sqlOrdenCompeticiones('c')}`,
    [equipoId]
  )

  const datos: CompeticionEquipo[] = []
  for (const c of competiciones) {
    const filas = await obtenerFilasClasificacion(client, c.id)
    const propia = filas.find((f) => f.equipoId === equipoId) ?? null
    const partidos = await obtenerPartidosCompeticion(client, c.id)
    datos.push({
      competicionId: c.id,
      etiqueta: etiquetaCompeticion({ ...c, tipoCompeticion: c.tipo_competicion }),
      proveedorCode: c.proveedor_code,
      totalEquipos: filas.length,
      cifras: propia && hayJornadasDisputadas(filas) ? cifras(propia) : null,
      faltaResultadoManual: propia?.faltaResultadoManual ?? false,
      informacion: calcularInformacionEquipo(propia, partidos),
    })
  }

  return { equipoId: equipo.id, nombre: equipo.nombre, temporadaId: equipo.temporada_id, competiciones: datos }
}
