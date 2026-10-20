import type { PoolClient } from 'pg'
import { alertaActiva } from '@/lib/operaciones/configuracionAlertas'
import type { ResultadoDTO } from './proveedores/CompetitionProvider'
import { setsParaGanar, type SetsPorPartido } from './reglasCompeticion'

// Marcador fijo al principio de la descripción: mismo criterio que
// detectarAlertasInvitacionNoAceptada (no hay columna de "subtipo" de
// alerta). Cambiarlo rompería la idempotencia de las alertas ya creadas.
const MARCADOR = 'Partido informado como terminado, pero con situación de acta irregular'
const AREA_RESPONSABLE = 'Administración'

/**
 * Feature #769: el organizador da el partido como `finalizado` pero ningún
 * equipo ha ganado los sets necesarios (visto en FMVB: `finalizado` con
 * 0-0). Solo si el proveedor da el marcador en sets: CSVAdapter y
 * ManualAdapter solo distinguen "jugado o no" y nunca entran aquí.
 *
 * Feature #764: los sets necesarios salen de `competiciones.sets_por_partido`
 * (3 a 5 sets, 2 a 3 sets); sin número fijo (amistosos) no se valida.
 */
export function esActaIrregular(resultado: ResultadoDTO, setsPorPartido: SetsPorPartido): boolean {
  const necesarios = setsParaGanar(setsPorPartido)
  if (necesarios === null) return false
  if (resultado.estado !== 'finalizado') return false
  if (resultado.setsFavor == null || resultado.setsContra == null) return false
  return Math.max(resultado.setsFavor, resultado.setsContra) < necesarios
}

/**
 * Un resultado con acta irregular se guarda como un partido que la
 * federación todavía no ha cerrado (`confirmado`, sin marcador): sigue
 * ofreciendo "Actualizar resultado" y la siguiente sincronización lo
 * finaliza en cuanto el organizador corrija el acta.
 */
export function corregirActaIrregular(resultado: ResultadoDTO, setsPorPartido: SetsPorPartido): ResultadoDTO {
  return esActaIrregular(resultado, setsPorPartido) ? { externalId: resultado.externalId, estado: 'confirmado' } : resultado
}

/**
 * Alerta en Operaciones por cada partido de la competición con acta
 * irregular, para avisar a la federación y volver a cargar el resultado.
 * Idempotente: una alerta por partido, abierta o resuelta — resolverla es
 * la decisión del admin y no vuelve a saltar.
 */
export async function crearAlertasActaIrregular(
  client: PoolClient,
  competicionId: string,
  externalIds: string[]
): Promise<void> {
  if (!(await alertaActiva(client, 'acta_irregular'))) return

  await client.query(
    `insert into operaciones (tipo, area_responsable, descripcion, equipo_id, partido_id)
     select 'alerta', $1,
            $2 || ': '
              || case when p.es_local then eq.nombre || ' - ' || p.rival else p.rival || ' - ' || eq.nombre end || ', '
              || to_char(e.fecha_hora at time zone zona_horaria_club(), 'DD/MM/YYYY HH24:MI'),
            e.equipo_id, p.id
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
      where p.competicion_id = $3
        and p.external_id = any($4::text[])
        and not exists (
          select 1 from operaciones o
           where o.tipo = 'alerta' and o.partido_id = p.id and o.descripcion like $2 || '%'
        )`,
    [AREA_RESPONSABLE, MARCADOR, competicionId, externalIds]
  )
}
