import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import PageHeader from '@/components/ui/PageHeader'
import FormularioFamilia from './FormularioFamilia'
import FilaFamilia from './FilaFamilia'

export default async function PaginaFamilias() {
  const usuarioId = await obtenerUsuarioActual()

  const { familias, jugadoresDisponibles, error } = usuarioId
    ? await conTransaccion(async (client) => {
        const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
        if (!adminRows[0]?.es_admin) {
          return { familias: [] as any[], jugadoresDisponibles: [] as any[], error: { message: 'Solo un administrador puede ver esto' } }
        }

        const { rows } = await client.query(
          `select u.id, p.nombre, u.email, u.activo,
                  coalesce(
                    (select json_agg(ph.nombre order by ph.nombre)
                       from familiares_jugador fj
                       join personas ph on ph.id = fj.persona_jugador_id
                      where fj.persona_familia_id = p.id),
                    '[]'
                  ) as hijos
             from usuarios u
             join personas p on p.id = u.persona_id
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'familia'
            order by p.nombre`
        )

        const { rows: disponibles } = await client.query<{ id: string; nombre: string }>(
          `select p.id, p.nombre
             from personas p
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'jugador'
            order by p.nombre`
        )

        return { familias: rows, jugadoresDisponibles: disponibles, error: null as { message: string } | null }
      }, usuarioId)
    : { familias: [] as any[], jugadoresDisponibles: [] as any[], error: null as { message: string } | null }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        titulo="Familias"
        subtitulo="Da de alta a una familia para que entre con su propia cuenta y consulte los equipos de sus hijos."
      />

      <FormularioFamilia jugadoresDisponibles={jugadoresDisponibles} />

      <div className="divide-y divide-line rounded-lg border border-line bg-surface">
        {error && (
          <p className="p-4 text-sm font-body text-danger">
            No se han podido cargar las familias: {error.message}
          </p>
        )}

        {!error && familias?.length === 0 && (
          <p className="p-4 text-sm font-body text-text-secondary">
            Todavía no hay familias invitadas. Invita a la primera arriba.
          </p>
        )}

        {familias?.map((familia) => (
          <FilaFamilia key={familia.id} familia={familia} />
        ))}
      </div>
    </div>
  )
}
