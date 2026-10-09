import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { nombreAgregadoFamilia } from '@/lib/familia/nombreFamilia'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import FichaFamilia, { type DatosFichaFamilia } from './FichaFamilia'

export default async function PaginaFichaFamilia({ params }: { params: Promise<{ id: string }> }) {
  const identidad = await exigirPermiso('gestionarPersonas')
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarPersonas'))) return null

    const { rows: familiaRows } = await client.query<{ id: string; activo: boolean; observaciones: string | null }>(
      'select id, activo, observaciones from familias where id = $1',
      [id]
    )
    const familia = familiaRows[0]
    if (!familia) return null

    const { rows: tutoresRows } = await client.query<{
      persona_id: string
      usuario_id: string
      nombre: string
      primer_apellido: string
      telefono: string | null
      email: string | null
      username: string | null
      es_contacto_principal: boolean
      activo: boolean
      ultimo_login_en: string | null
      es_deportista: boolean
      fecha_baja: string | null
    }>(
      `select p.id as persona_id, u.id as usuario_id, p.nombre, p.primer_apellido, p.telefono, u.email, u.username,
              ft.es_contacto_principal, u.activo, u.ultimo_login_en, p.fecha_baja,
              exists (
                select 1 from persona_roles pr where pr.persona_id = p.id and pr.rol = 'deportista'
              ) as es_deportista
         from familia_tutores ft
         join personas p on p.id = ft.persona_id
         join usuarios u on u.persona_id = p.id
        where ft.familia_id = $1
        order by ft.es_contacto_principal desc, p.nombre`,
      [id]
    )

    const { rows: hijosRows } = await client.query<{ persona_id: string; nombre: string }>(
      `select p2.id as persona_id, p2.nombre
         from familiares_deportista fj
         join personas p2 on p2.id = fj.persona_deportista_id
        where fj.familia_id = $1
        order by p2.nombre`,
      [id]
    )

    // Personas con usuario propio que todavía no son tutoras de esta familia,
    // para vincular como segundo/sucesivo tutor sin invitar a alguien
    // duplicado (issue #304). Excluye al admin (issue #387): su email no
    // puede quedar expuesto en este selector ni vincularse como tutor.
    const { rows: personasVinculables } = await client.query<{
      id: string
      nombre: string
      email: string | null
      username: string | null
    }>(
      `select p.id, p.nombre, u.email, u.username
         from personas p
         join usuarios u on u.persona_id = p.id
        where not exists (
          select 1 from familia_tutores ft where ft.familia_id = $1 and ft.persona_id = p.id
        )
          and not exists (
            select 1 from persona_roles pr where pr.persona_id = p.id and pr.rol = 'admin'
          )
        order by p.nombre`,
      [id]
    )

    // Equipos del club, para fichar como deportista a un tutor que todavía no
    // tiene ese rol (issue #304) — mismo insert en equipo_deportistas que
    // `añadirDeportistaAEquipo` de la ficha de equipo.
    const { rows: equiposRows } = await client.query<{ id: string; nombre: string; temporada_nombre: string }>(
      `select e.id, e.nombre, t.nombre as temporada_nombre
         from equipos e
         join temporadas t on t.id = e.temporada_id
        order by t.nombre desc, e.nombre`
    )

    // Feature #646: la llave de cada tutor envía el enlace o genera una
    // contraseña temporal.
    const conEmail = await personasConEmailDeRecuperacion(client, tutoresRows.map((t) => t.persona_id))

    return {
      familia: {
        id: familia.id,
        nombre: nombreAgregadoFamilia(tutoresRows.map((t) => t.primer_apellido)),
        activo: familia.activo,
        observaciones: familia.observaciones,
      },
      tutores: tutoresRows.map((t) => ({
        personaId: t.persona_id,
        usuarioId: t.usuario_id,
        nombre: t.nombre,
        telefono: t.telefono,
        email: t.email,
        username: t.username,
        esContactoPrincipal: t.es_contacto_principal,
        activo: t.activo,
        ultimoLoginEn: t.ultimo_login_en,
        esDeportista: t.es_deportista,
        fechaBaja: t.fecha_baja,
        tieneEmailRecuperacion: conEmail.has(t.persona_id),
      })),
      hijos: hijosRows.map((h) => ({ id: h.persona_id, nombre: h.nombre })),
      personasVinculables,
      equiposDisponibles: equiposRows.map((e) => ({ id: e.id, nombre: e.nombre, temporadaNombre: e.temporada_nombre })),
    } satisfies DatosFichaFamilia
  }, usuarioId)

  if (!datos) notFound()

  return <FichaFamilia datos={datos} puedeSuprimir={puede(identidad, 'suprimirPersonas')} />
}
