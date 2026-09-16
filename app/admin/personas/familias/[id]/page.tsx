import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { nombreAgregadoFamilia } from '@/lib/familia/nombreFamilia'
import FichaFamilia, { type DatosFichaFamilia } from './FichaFamilia'

export default async function PaginaFichaFamilia({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const datos = await conTransaccion(async (client) => {
    const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
    if (!adminRows[0]?.es_admin) return null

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
      telefono: string | null
      email: string
      es_contacto_principal: boolean
      activo: boolean
      ultimo_login_en: string | null
    }>(
      `select p.id as persona_id, u.id as usuario_id, p.nombre, p.telefono, u.email,
              ft.es_contacto_principal, u.activo, u.ultimo_login_en
         from familia_tutores ft
         join personas p on p.id = ft.persona_id
         join usuarios u on u.persona_id = p.id
        where ft.familia_id = $1
        order by ft.es_contacto_principal desc, p.nombre`,
      [id]
    )

    const { rows: hijosRows } = await client.query<{ usuario_id: string | null; nombre: string }>(
      `select u2.id as usuario_id, p2.nombre
         from familiares_jugador fj
         join personas p2 on p2.id = fj.persona_jugador_id
         left join usuarios u2 on u2.persona_id = p2.id
        where fj.familia_id = $1
        order by p2.nombre`,
      [id]
    )

    return {
      familia: {
        id: familia.id,
        nombre: nombreAgregadoFamilia(tutoresRows.map((t) => t.nombre)),
        activo: familia.activo,
        observaciones: familia.observaciones,
      },
      tutores: tutoresRows.map((t) => ({
        personaId: t.persona_id,
        usuarioId: t.usuario_id,
        nombre: t.nombre,
        telefono: t.telefono,
        email: t.email,
        esContactoPrincipal: t.es_contacto_principal,
        activo: t.activo,
        ultimoLoginEn: t.ultimo_login_en,
      })),
      hijos: hijosRows.map((h) => ({ id: h.usuario_id, nombre: h.nombre })),
    } satisfies DatosFichaFamilia
  }, usuarioId)

  if (!datos) notFound()

  return <FichaFamilia datos={datos} />
}
