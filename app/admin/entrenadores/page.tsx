import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import FormularioEntrenador from './FormularioEntrenador'
import FilaEntrenador from './FilaEntrenador'

export default async function PaginaEntrenadores() {
  const supabase = await crearClienteSupabaseServidor()
  const { data: { user } } = await supabase.auth.getUser()

  const { entrenadores, error } = user
    ? await conTransaccion(async (client) => {
        const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
        if (!adminRows[0]?.es_admin) return { entrenadores: [] as any[], error: { message: 'Solo un administrador puede ver esto' } }

        const { rows } = await client.query(
          `select id, nombre, email, activo from perfiles where rol = 'entrenador' order by nombre`
        )
        return { entrenadores: rows, error: null as { message: string } | null }
      }, user.id)
    : { entrenadores: [] as any[], error: null as { message: string } | null }

  return (
    <div>
      <h2 className="font-display uppercase tracking-wide font-semibold text-[var(--tinta)] mb-4">Entrenadores</h2>

      <FormularioEntrenador />

      <div className="mt-6 bg-white border border-[#DCEAD1] rounded-xl divide-y">
        {error && (
          <p className="p-4 text-sm text-[var(--rojo)]">
            No se han podido cargar los entrenadores: {error.message}
          </p>
        )}

        {!error && entrenadores?.length === 0 && (
          <p className="p-4 text-sm text-gray-500">
            Todavía no hay entrenadores invitados. Invita al primero arriba.
          </p>
        )}

        {entrenadores?.map((entrenador) => (
          <FilaEntrenador key={entrenador.id} entrenador={entrenador} />
        ))}
      </div>
    </div>
  )
}
