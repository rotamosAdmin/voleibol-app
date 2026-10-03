import type { PoolClient } from 'pg'
import { alertaActiva } from '@/lib/operaciones/configuracionAlertas'

// Marcador fijo al principio de la descripción: mismo criterio que
// detectarAlertasEntrenamientoInsuficiente (no hay columna de "subtipo" de
// alerta). Cambiarlo rompería la idempotencia de las alertas ya creadas.
const MARCADOR = 'Invitación no aceptada'
const AREA_RESPONSABLE = 'Administración'
export const DIAS_SIN_ACEPTAR = 30

/**
 * Alerta "invitación no aceptada" (feature #585, compliance/09): una cuenta
 * creada hace 30 días o más que nunca ha iniciado sesión. No se borra nada:
 * la base legal del tratamiento es la inscripción en el club, no la
 * aceptación de la invitación, así que el admin decide (reenviar, dar de
 * baja o suprimir).
 *
 * Se mira la cuenta (`usuarios.created_at`/`ultimo_login_en`), no el token
 * de invitación: el token caduca a los 7 días y la purga lo borra a los 30
 * de caducar, y la cuenta también puede crearse con contraseña inicial, sin
 * token. Solo cuentas activas de personas de alta: una baja ya es una
 * decisión tomada.
 *
 * Bajo demanda al cargar `/admin/operaciones`, como la de entrenamiento
 * insuficiente. Idempotente: una alerta por persona, abierta o resuelta —
 * resolverla es la decisión del admin y no vuelve a saltar.
 */
export async function detectarAlertasInvitacionNoAceptada(client: PoolClient): Promise<void> {
  if (!(await alertaActiva(client, 'invitacion_no_aceptada'))) return

  await client.query(
    `insert into operaciones (tipo, area_responsable, descripcion, persona_id)
     select 'alerta', $1, $2 || ': ' || p.nombre || ' no ha entrado nunca en la aplicación', p.id
       from usuarios u
       join personas p on p.id = u.persona_id
      where u.activo
        and u.ultimo_login_en is null
        and u.created_at <= now() - make_interval(days => $3)
        and p.fecha_baja is null
        and not exists (
          select 1 from operaciones o
           where o.tipo = 'alerta' and o.persona_id = p.id and o.descripcion like $2 || '%'
        )`,
    [AREA_RESPONSABLE, MARCADOR, DIAS_SIN_ACEPTAR]
  )
}
