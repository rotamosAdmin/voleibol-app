import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import PageHeader from '@/components/ui/PageHeader'
import FormularioJugador from './FormularioJugador'
import FilaJugador from './FilaJugador'

export default async function PaginaJugadores() {
  const usuarioId = await obtenerUsuarioActual()

  const { jugadores, error } = usuarioId
    ? await conTransaccion(async (client) => {
        const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
        if (!adminRows[0]?.es_admin) return { jugadores: [] as any[], error: { message: 'Solo un administrador puede ver esto' } }

        const { rows } = await client.query(
          `select u.id, p.nombre, u.email, u.activo
             from usuarios u
             join personas p on p.id = u.persona_id
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'jugador'
            order by p.nombre`
        )
        return { jugadores: rows, error: null as { message: string } | null }
      }, usuarioId)
    : { jugadores: [] as any[], error: null as { message: string } | null }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        titulo="Jugadores"
        subtitulo="Da de alta a un jugador para que entre con su propia cuenta y consulte su ficha y equipos."
      />

      <FormularioJugador />

      <div className="divide-y divide-line rounded-lg border border-line bg-surface">
        {error && (
          <p className="p-4 text-sm font-body text-danger">
            No se han podido cargar los jugadores: {error.message}
          </p>
        )}

        {!error && jugadores?.length === 0 && (
          <p className="p-4 text-sm font-body text-text-secondary">
            Todavía no hay jugadores invitados. Invita al primero arriba.
          </p>
        )}

        {jugadores?.map((jugador) => (
          <FilaJugador key={jugador.id} jugador={jugador} />
        ))}
      </div>
    </div>
  )
}
