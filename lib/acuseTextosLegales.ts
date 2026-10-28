import type { PoolClient } from 'pg'
import { fechaHoyEnZonaClub } from './zonaHoraria'
import { zonaClubDe } from './club'
import { EDAD_MINIMA_CUENTA_PROPIA } from './fechaNacimiento'

/** Hijo menor de 14 en cuyo nombre acusa el tutor. */
export type HijoCubierto = { id: string; nombre: string }

export type AcusePendiente = {
  textoLegalId: string
  /** El propio usuario todavía no ha acusado la versión vigente. */
  propio: boolean
  /** Hijos menores de 14 por los que todavía falta el acuse del tutor. */
  hijos: HijoCubierto[]
}

/**
 * Qué falta por acusar de la política de privacidad vigente (feature #578,
 * épica #572), o `null` si nada — tampoco bloquea nada un club sin política
 * publicada. Cubre el usuario y, si es tutor, cada hijo menor de 14 de su
 * familia (`familia_tutores` → `familiares_deportista`, mismo JOIN que
 * `obtenerHijosFamilia`): una versión nueva del texto, o un hijo recién
 * vinculado, vuelven a dejar el acuse pendiente sin más lógica.
 *
 * Un hijo sin `fecha_nacimiento` cuenta como menor de 14 (decisión de la
 * #578): una fila de acuse de más no hace daño, una que falte deja al menor
 * sin cubrir. Desde la #622 la fecha es opcional, pero sin ella el admin
 * puede declarar que ya ha cumplido 14 (`mayor_de_14_sin_fecha`): entonces
 * ya no hace falta acuse en su nombre.
 *
 * La usan proxy.ts (bloquea la app), la pantalla /acuse-privacidad y
 * registrarAcuse() dentro de la misma transacción que inserta.
 */
export async function consultarAcusePendiente(client: PoolClient, usuarioId: string): Promise<AcusePendiente | null> {
  const zona = await zonaClubDe(client)
  const { rows } = await client.query<{ texto_legal_id: string; persona_id: string | null; nombre: string | null }>(
    `with vigente as (
       select id from textos_legales
        where club_id = club_unico_id() and tipo = 'privacidad' and vigente_desde <= now()
        order by vigente_desde desc, version desc
        limit 1
     ),
     cubiertos as (
       select null::uuid as persona_id, null::text as nombre
       union
       select p.id, p.nombre
         from usuarios u
         join familia_tutores ft on ft.persona_id = u.persona_id
         join familiares_deportista fd on fd.familia_id = ft.familia_id
         join personas_completas p on p.id = fd.persona_deportista_id
        where u.id = $1
          and p.id <> u.persona_id
          and ((p.fecha_nacimiento is null and not p.mayor_de_14_sin_fecha)
               or p.fecha_nacimiento > ($2::date - make_interval(years => $3))::date)
     )
     select v.id as texto_legal_id, c.persona_id, c.nombre
       from vigente v
      cross join cubiertos c
      where not exists (
        select 1 from aceptaciones_textos_legales a
         where a.usuario_id = $1
           and a.texto_legal_id = v.id
           and a.tipo = 'acuse_informacion'
           and a.en_nombre_de_persona_id is not distinct from c.persona_id
      )
      order by c.persona_id is not null, c.nombre`,
    [usuarioId, fechaHoyEnZonaClub(zona).fechaISO, EDAD_MINIMA_CUENTA_PROPIA],
  )

  if (rows.length === 0) return null

  return {
    textoLegalId: rows[0].texto_legal_id,
    propio: rows.some((fila) => fila.persona_id === null),
    hijos: rows.flatMap((fila) => (fila.persona_id ? [{ id: fila.persona_id, nombre: fila.nombre ?? '' }] : [])),
  }
}

export type ResultadoAcuse = { ok: true } | { ok: false; error: string }

export const ERROR_TEXTO_CAMBIADO =
  'La información de privacidad se ha actualizado mientras la leías. Revisa la versión nueva antes de continuar.'

/**
 * Registra el acuse de la versión `textoLegalId` — la que se le mostró —
 * para todo lo que siga pendiente (el usuario y/o sus hijos menores de 14),
 * una fila por persona. Las personas cubiertas las calcula el servidor,
 * nunca llegan del cliente. Si entretanto se publicó otra versión, no
 * registra nada (no puede acusar un texto que no ha visto). Idempotente:
 * sin nada pendiente, no hace nada.
 */
export async function registrarAcuse(
  client: PoolClient,
  datos: { usuarioId: string; textoLegalId: string; ip: string | null; userAgent: string | null },
): Promise<ResultadoAcuse> {
  const pendiente = await consultarAcusePendiente(client, datos.usuarioId)
  if (!pendiente) return { ok: true }
  if (pendiente.textoLegalId !== datos.textoLegalId) return { ok: false, error: ERROR_TEXTO_CAMBIADO }

  const personas: (string | null)[] = [...(pendiente.propio ? [null] : []), ...pendiente.hijos.map((hijo) => hijo.id)]
  for (const personaId of personas) {
    await client.query(
      `insert into aceptaciones_textos_legales (usuario_id, texto_legal_id, tipo, en_nombre_de_persona_id, ip, user_agent)
       values ($1, $2, 'acuse_informacion', $3, $4, $5)
       on conflict do nothing`,
      [datos.usuarioId, datos.textoLegalId, personaId, datos.ip, datos.userAgent],
    )
  }
  return { ok: true }
}
