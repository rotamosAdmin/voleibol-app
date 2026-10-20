import type { PoolClient } from 'pg'
import { fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { zonaClubDe } from '@/lib/club'
import { lunesDeLaSemana } from '@/lib/calendario/obtenerSemanaEntrenamientos'
import { alertaActiva } from '@/lib/operaciones/configuracionAlertas'

// Marcador fijo al principio de la descripción — es lo único que distingue
// esta alerta de cualquier otra fila `operaciones.tipo = 'alerta'` que pueda
// existir en el futuro, ya que no hay columna propia para el "subtipo" de
// alerta (docs/DATABASE.md: alerta reutiliza operaciones tal cual, sin tabla
// propia como incidencia). Cambiarlo rompería la idempotencia de las
// alertas ya creadas con el texto anterior.
const MARCADOR = 'Entrenamiento insuficiente esta semana'
const AREA_RESPONSABLE = 'Dirección Técnica'

/**
 * Alerta autogenerada del análisis #290 (Fase 4, issue #336): detecta, por
 * equipo, si ha entrenado menos veces de las planificadas en lo que va de
 * semana. Se ejecuta bajo demanda al cargar `/admin/operaciones`
 * (`app/admin/operaciones/page.tsx`) dentro de la misma transacción admin —
 * no hay `schedule` (cron) hasta desplegar a Vercel (#571), así que
 * "bajo demanda" es la única opción viable hoy, tal y como preveía la propia
 * issue.
 *
 * Ventana: de lunes a AYER (no incluye hoy) — así un lunes por la mañana, o
 * cualquier día antes de que le toque entrenar, nunca genera una alerta
 * sobre una sesión que todavía no tenía que haber ocurrido.
 *
 * "Esperado" cuenta las plazas de `horarios_planificados` vigentes cuyo
 * `dia_semana` cae en la ventana, deduplicando pares fusionados (issue
 * #259/#261: dos filas, un único entrenamiento) con el mismo criterio que
 * `obtenerSemanaEntrenamientos.tsx`. "Real" cuenta los `eventos` de tipo
 * 'entrenamiento' no cancelados de esa ventana (recurrentes materializados o
 * puntuales, da igual el origen). Si real < esperado y esperado > 0, se
 * genera la alerta — idempotente: no duplica si ya existe una para ese
 * equipo esta semana (abierta o resuelta).
 *
 * `hoy` es parámetro (no se calcula dentro) por el mismo motivo que
 * `obtenerSemanaEntrenamientos` recibe `inicioSemana`: quien llama decide
 * qué es "hoy", y los tests pueden fijar una fecha concreta sin depender de
 * qué día real sea al ejecutarse.
 *
 * Desactivable desde la bandeja (feature #570, `configuracion_alertas`):
 * desactivada no genera nada nuevo; las ya generadas no se tocan.
 */
export async function detectarAlertasEntrenamientoInsuficiente(
  client: PoolClient,
  hoyDado?: string
): Promise<void> {
  if (!(await alertaActiva(client, 'entrenamiento_insuficiente'))) return
  const hoy = hoyDado ?? fechaHoyEnZonaClub(await zonaClubDe(client)).fechaISO

  const lunes = lunesDeLaSemana(hoy)
  const ayer = sumarDias(hoy, -1)

  // Antes de lunes no hay nada que comprobar todavía (ventana vacía).
  if (ayer < lunes) return

  const { rows: equipos } = await client.query<{ id: string }>('select id from equipos')

  for (const equipo of equipos) {
    const { rows: horarios } = await client.query<{ id: string; dia_semana: number; fusionado_con_id: string | null }>(
      `select id, dia_semana, fusionado_con_id
         from horarios_planificados
        where equipo_id = $1
          and vigente_desde <= $2
          and (vigente_hasta is null or vigente_hasta >= $3)`,
      [equipo.id, ayer, lunes]
    )

    let esperado = 0
    for (let fecha = lunes; fecha <= ayer; fecha = sumarDias(fecha, 1)) {
      const diaSemanaNum = new Date(`${fecha}T12:00:00`).getDay()
      for (const h of horarios) {
        if (h.dia_semana !== diaSemanaNum) continue
        if (h.fusionado_con_id && h.id > h.fusionado_con_id) continue // ya contado por su pareja

        const { rows: cancelada } = await client.query(
          'select 1 from horarios_ocurrencias_canceladas where horario_planificado_id = $1 and fecha = $2',
          [h.id, fecha]
        )
        if (cancelada.length === 0) esperado++
      }
    }

    if (esperado === 0) continue

    const { rows: reales } = await client.query<{ n: string }>(
      `select count(*) as n
         from eventos
        where equipo_id = $1
          and tipo = 'entrenamiento'
          and estado <> 'cancelado'
          and fecha_hora >= $2::date and fecha_hora < $3::date`,
      [equipo.id, lunes, hoy]
    )
    const real = Number(reales[0].n)

    if (real >= esperado) continue

    const { rows: yaExiste } = await client.query(
      `select 1 from operaciones
        where equipo_id = $1
          and tipo = 'alerta'
          and fecha_hora >= $2::date
          and descripcion like $3`,
      [equipo.id, lunes, `${MARCADOR}%`]
    )
    if (yaExiste.length > 0) continue

    // SAVEPOINT porque el equipo puede haberse borrado entre el `select id
    // from equipos` inicial y este insert (el barrido es equipo a equipo,
    // con varias idas y vueltas a la BD por cada uno): si ya no existe, no
    // hay nada que alertar sobre él. Sin savepoint, un 23503 aquí dejaría
    // la transacción abortada para el resto del barrido (Postgres no
    // permite seguir ejecutando tras un error salvo con ROLLBACK TO
    // SAVEPOINT), abortando así también los equipos aún no procesados.
    await client.query('savepoint antes_de_alerta')
    try {
      await client.query(
        `insert into operaciones (tipo, area_responsable, descripcion, equipo_id)
         values ('alerta', $1, $2, $3)`,
        [AREA_RESPONSABLE, `${MARCADOR}: ${real} de ${esperado} sesiones`, equipo.id]
      )
    } catch (error) {
      if ((error as { constraint?: string }).constraint !== 'operaciones_equipo_id_fkey') throw error
      await client.query('rollback to savepoint antes_de_alerta')
    }
  }
}
